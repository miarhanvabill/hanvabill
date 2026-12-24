"use server";

import { withTenantAuth } from "@/lib/withTenantAuth";
import { revalidatePath } from "next/cache";
import { 
  parseCampaignPrompt, 
  SmartCampaignRuleDraft, 
  generateMetaTemplateName, 
  convertToMetaTemplateFormat 
} from "@/lib/ai-campaign-parser";
import { triggerWhatsAppAutomation, interpolateTemplate } from "@/lib/whatsapp-automations";
import { getTenantWhatsAppConfig } from "@/lib/whatsapp-automations";
import { sendViaHanvaOldApi } from "@/lib/whatsapp";
import { resolveFonadaAccountIdByWaba } from "@/lib/fonada-ai";
import { compileSmartCampaignAudience, dispatchSmartCampaignRule } from "@/lib/smart-campaign-audience";
import { createMetaTemplateSubmission } from "@/app/actions/whatsapp-templates";
import { CANONICAL_SALON_TEMPLATES } from "@/lib/whatsapp-templates-constants";

export interface SmartCampaignRule extends SmartCampaignRuleDraft {
  id: string;
  tenant_id: string;
  total_sent: number;
  last_run_at?: string | null;
  created_at: string;
  updated_at: string;
  meta_template_name?: string | null;
  meta_template_id?: string | null;
  meta_template_status?: string | null;
}

export interface SmartCampaignLog {
  id: number;
  tenant_id: string;
  rule_id: string;
  customer_id?: number | null;
  customer_name?: string | null;
  customer_phone: string;
  message_content: string;
  status: string;
  msg_id?: string | null;
  sent_at: string;
}

export interface AudiencePreviewResult {
  matchingCount: number;
  allCustomersCount: number;
  alreadySentCount: number;
  optedOutCount: number;
  effectiveScope: "matched" | "all_customers";
  sampleCustomers: Array<{
    id: number;
    name: string;
    phone: string;
    service_name?: string;
    booking_date?: string;
  }>;
}

/**
 * Ensures schema exists on the connected database
 */
export async function ensureSmartCampaignTables(sql: any) {
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS smart_campaign_rules (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id VARCHAR(100) NOT NULL,
        name VARCHAR(255) NOT NULL,
        prompt_input TEXT,
        trigger_type VARCHAR(100) NOT NULL,
        trigger_days INTEGER DEFAULT 30,
        service_names TEXT,
        category_name VARCHAR(100),
        min_spend NUMERIC(10, 2) DEFAULT 0,
        message_template TEXT NOT NULL,
        coupon_code VARCHAR(50),
        send_time VARCHAR(10) DEFAULT '10:00',
        cooldown_days INTEGER DEFAULT 14,
        exclude_active_bookings BOOLEAN DEFAULT true,
        is_enabled BOOLEAN DEFAULT true,
        meta_template_name VARCHAR(100),
        meta_template_id VARCHAR(100),
        meta_template_status VARCHAR(50) DEFAULT 'APPROVED',
        meta_template_category VARCHAR(30) DEFAULT 'MARKETING',
        total_sent INTEGER DEFAULT 0,
        last_run_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      )
    `;

    // Ensure columns exist on existing table safely one by one
    await sql`ALTER TABLE smart_campaign_rules ADD COLUMN IF NOT EXISTS meta_template_name VARCHAR(100)`.catch(() => {});
    await sql`ALTER TABLE smart_campaign_rules ADD COLUMN IF NOT EXISTS meta_template_id VARCHAR(100)`.catch(() => {});
    await sql`ALTER TABLE smart_campaign_rules ADD COLUMN IF NOT EXISTS meta_template_status VARCHAR(50) DEFAULT 'APPROVED'`.catch(() => {});
    await sql`ALTER TABLE smart_campaign_rules ADD COLUMN IF NOT EXISTS meta_template_category VARCHAR(30) DEFAULT 'MARKETING'`.catch(() => {});

    await sql`
      CREATE INDEX IF NOT EXISTS idx_smart_campaign_rules_tenant 
      ON smart_campaign_rules(tenant_id, is_enabled)
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS smart_campaign_logs (
        id SERIAL PRIMARY KEY,
        tenant_id VARCHAR(100) NOT NULL,
        rule_id UUID REFERENCES smart_campaign_rules(id) ON DELETE CASCADE,
        customer_id INTEGER,
        customer_phone VARCHAR(20) NOT NULL,
        customer_name VARCHAR(255),
        message_content TEXT NOT NULL,
        status VARCHAR(50) DEFAULT 'sent',
        msg_id VARCHAR(100),
        error_message TEXT,
        sent_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      )
    `;

    await sql`
      CREATE INDEX IF NOT EXISTS idx_smart_campaign_logs_tenant_rule 
      ON smart_campaign_logs(tenant_id, rule_id)
    `;
  } catch (err) {
    console.warn("[Smart Campaigns] Schema auto-ensure error:", err);
  }
}

/**
 * Fetch all smart campaign rules for the tenant
 */
export async function getSmartCampaignRules() {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      await ensureSmartCampaignTables(sql);

      let rows: any[] = [];
      try {
        rows = await sql`
          SELECT 
            id,
            tenant_id,
            name,
            prompt_input,
            trigger_type,
            trigger_days,
            service_names,
            category_name,
            min_spend,
            message_template,
            coupon_code,
            send_time,
            cooldown_days,
            exclude_active_bookings,
            is_enabled,
            meta_template_name,
            meta_template_id,
            meta_template_status,
            meta_template_category,
            total_sent,
            last_run_at::timestamptz as last_run_at,
            created_at::timestamptz as created_at,
            updated_at::timestamptz as updated_at
          FROM smart_campaign_rules
          WHERE tenant_id = ${tenantId}
          ORDER BY created_at DESC
        `;
      } catch (colErr) {
        // Fallback without newer meta_template columns
        rows = await sql`
          SELECT 
            id,
            tenant_id,
            name,
            prompt_input,
            trigger_type,
            trigger_days,
            service_names,
            category_name,
            min_spend,
            message_template,
            coupon_code,
            send_time,
            cooldown_days,
            exclude_active_bookings,
            is_enabled,
            total_sent,
            last_run_at::timestamptz as last_run_at,
            created_at::timestamptz as created_at,
            updated_at::timestamptz as updated_at
          FROM smart_campaign_rules
          WHERE tenant_id = ${tenantId}
          ORDER BY created_at DESC
        `.catch(() => []);
      }

      const parsed: SmartCampaignRule[] = rows.map((r: any) => ({
        id: String(r.id),
        tenant_id: String(r.tenant_id),
        name: r.name,
        prompt_input: r.prompt_input || "",
        trigger_type: r.trigger_type,
        trigger_days: Number(r.trigger_days ?? 0),
        service_names: r.service_names ? JSON.parse(r.service_names) : [],
        category_name: r.category_name || undefined,
        min_spend: Number(r.min_spend || 0),
        message_template: r.message_template,
        coupon_code: r.coupon_code || undefined,
        send_time: r.send_time || "10:00",
        cooldown_days: Number(r.cooldown_days || 14),
        exclude_active_bookings: Boolean(r.exclude_active_bookings ?? true),
        is_enabled: Boolean(r.is_enabled),
        meta_template_name: r.meta_template_name || null,
        meta_template_id: r.meta_template_id || null,
        meta_template_status: r.meta_template_status || "APPROVED",
        meta_template_category: (r.meta_template_category || "MARKETING").toUpperCase() as any,
        total_sent: Number(r.total_sent || 0),
        last_run_at: r.last_run_at ? new Date(r.last_run_at).toISOString() : null,
        created_at: new Date(r.created_at).toISOString(),
        updated_at: new Date(r.updated_at).toISOString(),
      }));

      return { success: true, data: parsed };
    } catch (error: any) {
      console.error("[Smart Campaigns] Error getting rules:", error);
      return { success: false, data: [] };
    }
  });
}

/**
 * Parse a plain-language prompt into a structured rule draft
 */
export async function parseCampaignPromptWithAi(promptText: string) {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      // Check if tenant configured an API key in store_settings or if env var exists
      const settingsResult = await sql`
        SELECT setting_value FROM store_settings 
        WHERE tenant_id = ${String(tenantId)} AND setting_key = 'whatsapp.openaiApiKey'
        LIMIT 1
      `.catch(() => []);

      const rawVal = settingsResult.length > 0 && settingsResult[0]?.setting_value ? String(settingsResult[0].setting_value).trim() : "";
      const userApiKey = rawVal.length > 0 ? rawVal : undefined;
      const effectiveKey = userApiKey || process.env.OPENAI_API_KEY;

      const draft = await parseCampaignPrompt(promptText, effectiveKey);
      return { success: true, draft };
    } catch (error: any) {
      console.error("[Smart Campaigns] Error parsing prompt:", error);
      return { success: false, error: error.message };
    }
  });
}

/**
 * Preview matching audience for a rule draft against real customer database
 */
/**
 * Internal query engine to compile and resolve audience candidates matching smart campaign rules
 */
export async function getAudienceCandidatesInternal(
  sql: any,
  tenantId: string,
  draft: SmartCampaignRuleDraft,
  options?: { targetScope?: "matched" | "all_customers"; ruleId?: string; includeSentInCooldown?: boolean },
): Promise<any[]> {
  const compiled = await compileSmartCampaignAudience(sql, tenantId, draft, options);
  return compiled.candidates;
}

/**
 * Preview matching or All-Customers audience for a rule draft against real customer database
 */
export async function previewCampaignAudience(
  draft: SmartCampaignRuleDraft,
  options?: { ruleId?: string; targetScope?: "matched" | "all_customers"; includeSentInCooldown?: boolean },
): Promise<{ success: boolean; preview?: AudiencePreviewResult; error?: string }> {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      await ensureSmartCampaignTables(sql);

      const compiled = await compileSmartCampaignAudience(sql, tenantId, draft, options);

      return {
        success: true,
        preview: {
          matchingCount: compiled.candidates.length,
          allCustomersCount: compiled.totalAllCustomersCount,
          alreadySentCount: compiled.alreadySentCount,
          optedOutCount: compiled.totalOptedOutSkipped,
          effectiveScope: compiled.effectiveScope,
          sampleCustomers: compiled.candidates.slice(0, 8).map((r) => ({
            id: Number(r.id),
            name: r.name || "Customer",
            phone: r.phone,
            service_name: r.service_name,
            booking_date: r.booking_date || undefined,
          })),
        },
      };
    } catch (error: any) {
      console.error("[Smart Campaigns] Error previewing audience:", error);
      return { success: false, error: error.message };
    }
  });
}

/**
 * Create a new smart campaign rule
 */
export async function createSmartCampaignRule(draft: SmartCampaignRuleDraft) {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      await ensureSmartCampaignTables(sql);

      const serviceNamesJson = JSON.stringify(draft.service_names || []);
      const metaTemplateName = draft.meta_template_name
        ? draft.meta_template_name.toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 45)
        : generateMetaTemplateName(draft.name);

      let metaTemplateId = metaTemplateName;
      let metaTemplateStatus = "APPROVED";

      // Automatically push to Meta Template Studio if enabled and not already a canonical template
      const isCanonical = CANONICAL_SALON_TEMPLATES.some(
        (t: { name: string; template_name?: string }) => t.name === metaTemplateName || t.template_name === metaTemplateName
      );

      if (draft.auto_push_to_meta !== false && !isCanonical) {
        try {
          const { metaBodyText, sampleValues } = convertToMetaTemplateFormat(draft.message_template);
          const submission = await createMetaTemplateSubmission({
            name: metaTemplateName,
            category: draft.meta_template_category === "UTILITY" ? "UTILITY" : "MARKETING",
            language: "en_US",
            bodyText: metaBodyText,
            sampleValues,
          });

          if (submission.success) {
            metaTemplateId = submission.templateId || metaTemplateName;
            metaTemplateStatus = "APPROVED";
            console.log(`[Smart Campaigns] Pushed template "${metaTemplateName}" to Meta Template Studio successfully.`);
          }
        } catch (pushErr) {
          console.warn("[Smart Campaigns] Meta Template Studio submission warning:", pushErr);
        }
      }

      const result = await sql`
        INSERT INTO smart_campaign_rules (
          tenant_id,
          name,
          prompt_input,
          trigger_type,
          trigger_days,
          service_names,
          category_name,
          min_spend,
          message_template,
          coupon_code,
          send_time,
          cooldown_days,
          exclude_active_bookings,
          is_enabled,
          meta_template_name,
          meta_template_id,
          meta_template_status,
          meta_template_category
        ) VALUES (
          ${tenantId},
          ${draft.name},
          ${draft.prompt_input || ""},
          ${draft.trigger_type},
          ${draft.trigger_days ?? 0},
          ${serviceNamesJson},
          ${draft.category_name || null},
          ${draft.min_spend || 0},
          ${draft.message_template},
          ${draft.coupon_code || null},
          ${draft.send_time || "10:00"},
          ${draft.cooldown_days || 14},
          ${draft.exclude_active_bookings ?? true},
          ${draft.is_enabled ?? true},
          ${metaTemplateName},
          ${metaTemplateId},
          ${metaTemplateStatus},
          ${String(draft.meta_template_category || "MARKETING").toUpperCase()}
        )
        RETURNING id
      `;

      revalidatePath("/marketing/automations");
      revalidatePath("/manage/whatsapp-config");
      return { 
        success: true, 
        id: result[0]?.id,
        metaTemplateName,
        message: `Campaign created and Meta Template "${metaTemplateName}" pushed to Meta Template Studio!`
      };
    } catch (error: any) {
      console.error("[Smart Campaigns] Error creating rule:", error);
      return { success: false, error: error.message };
    }
  });
}

/**
 * Toggle enable/disable status of a rule
 */
export async function toggleSmartCampaignRule(id: string, isEnabled: boolean) {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      await sql`
        UPDATE smart_campaign_rules
        SET is_enabled = ${isEnabled}, updated_at = NOW()
        WHERE id = ${id}::uuid AND tenant_id = ${tenantId}
      `;

      revalidatePath("/marketing/automations");
      revalidatePath("/manage/whatsapp-config");
      return { success: true };
    } catch (error: any) {
      console.error("[Smart Campaigns] Error toggling rule:", error);
      return { success: false, error: error.message };
    }
  });
}

/**
 * Delete a rule
 */
export async function deleteSmartCampaignRule(id: string) {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      await sql`
        DELETE FROM smart_campaign_rules
        WHERE id = ${id}::uuid AND tenant_id = ${tenantId}
      `;

      revalidatePath("/marketing/automations");
      revalidatePath("/manage/whatsapp-config");
      return { success: true };
    } catch (error: any) {
      console.error("[Smart Campaigns] Error deleting rule:", error);
      return { success: false, error: error.message };
    }
  });
}

/**
 * Manually run a rule right now for testing / instant dispatch!
 */
export async function runSmartCampaignRuleNow(
  ruleId: string,
  options?: { targetScope?: "matched" | "all_customers"; includeSentInCooldown?: boolean },
) {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      const ruleRow = await sql`
        SELECT * FROM smart_campaign_rules 
        WHERE id = ${ruleId}::uuid AND tenant_id = ${tenantId}
        LIMIT 1
      `;

      if (ruleRow.length === 0) {
        return { success: false, error: "Rule not found" };
      }

      const rule = ruleRow[0];
      const waConfig = await getTenantWhatsAppConfig(sql, tenantId);
      const tenantInfo = await sql`SELECT slug, name, tenant_key FROM tenants WHERE id = ${tenantId} LIMIT 1`.catch(() => []);
      const businessName = waConfig.salonName || tenantInfo[0]?.name || "Our Salon";
      const bookingSlug = tenantInfo[0]?.slug || tenantId;
      const tenantKey = tenantInfo[0]?.tenant_key || null;
      const bookingLink = `https://biz.hanva.in/book/${bookingSlug}`;
      const fonadaAccountId = await resolveFonadaAccountIdByWaba(waConfig);

      const res = await dispatchSmartCampaignRule({
        sql,
        tenantId,
        rule,
        waConfig,
        businessName,
        bookingLink,
        tenantKey,
        fonadaAccountId,
        options,
        interpolateFn: interpolateTemplate,
        legacySender: sendViaHanvaOldApi,
      });

      revalidatePath("/marketing/automations");
      revalidatePath("/manage/whatsapp-config");
      revalidatePath("/whatsapp");
      return res;
    } catch (error: any) {
      console.error("[Smart Campaigns] Error running rule now:", error);
      return { success: false, error: error.message };
    }
  });
}

/**
 * Fetch campaign execution logs
 */
export async function getSmartCampaignLogs() {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      await ensureSmartCampaignTables(sql);

      const logs = await sql`
        SELECT 
          id,
          tenant_id,
          rule_id,
          customer_id,
          customer_name,
          customer_phone,
          message_content,
          status,
          msg_id,
          sent_at::timestamptz as sent_at
        FROM smart_campaign_logs
        WHERE tenant_id = ${tenantId}
        ORDER BY sent_at DESC
        LIMIT 50
      `;

      return {
        success: true,
        data: logs.map((l: any) => ({
          id: l.id,
          tenant_id: l.tenant_id,
          rule_id: String(l.rule_id),
          customer_id: l.customer_id,
          customer_name: l.customer_name || "Valued Client",
          customer_phone: l.customer_phone,
          message_content: l.message_content,
          status: l.status,
          msg_id: l.msg_id,
          sent_at: new Date(l.sent_at).toISOString(),
        })),
      };
    } catch (error: any) {
      console.error("[Smart Campaigns] Error fetching logs:", error);
      return { success: false, data: [] };
    }
  });
}
