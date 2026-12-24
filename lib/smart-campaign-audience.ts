import {
  type SmartCampaignRuleDraft,
  buildSmartCampaignAudienceRow,
  normalizeTenDigitPhone,
} from "@/lib/ai-campaign-types";
import {
  FONADA_AI_DEFAULT_TOKEN,
  sendFonadaCampaign,
  resolveFonadaAccountIdByWaba,
} from "@/lib/fonada-ai";
import {
  reserveWhatsAppCreditsBatch,
  refundWhatsAppCreditsBatch,
  finalizeWhatsAppCreditMsgId,
  finalizeWhatsAppCreditMsgIdBatch,
  resolveMetaTemplateBillingCategory,
} from "@/lib/whatsapp-credits";

export interface AudienceQueryOptions {
  targetScope?: "matched" | "all_customers";
  ruleId?: string;
  includeSentInCooldown?: boolean;
}

export interface AudienceCandidate {
  id: number;
  name: string;
  phone: string;
  tenDigit: string;
  service_name: string;
  booking_date?: string | null;
}

export interface AudienceCompileResult {
  candidates: AudienceCandidate[];
  effectiveScope: "matched" | "all_customers";
  alreadySentCount: number;
  totalAllCustomersCount: number;
  totalOptedOutSkipped: number;
}

let optOutColumnEnsured = false;

export async function ensureCustomerOptOutColumn(sql: any): Promise<void> {
  if (optOutColumnEnsured) return;
  await sql`ALTER TABLE customers ADD COLUMN IF NOT EXISTS whatsapp_opt_out BOOLEAN DEFAULT false`.catch(() => {});
  optOutColumnEnsured = true;
}

export async function compileSmartCampaignAudience(
  sql: any,
  tenantId: string,
  draft: SmartCampaignRuleDraft,
  options: AudienceQueryOptions = {},
): Promise<AudienceCompileResult> {
  await ensureCustomerOptOutColumn(sql);

  const effectiveScope: "matched" | "all_customers" =
    options.targetScope === "all_customers" || draft.trigger_type === "all_customers"
      ? "all_customers"
      : "matched";

  const days = Number(draft.trigger_days ?? 30);
  const serviceKeywords = Array.isArray(draft.service_names) ? draft.service_names : [];
  const minSpend = Number(draft.min_spend || 0);
  const cooldownDays = Number(draft.cooldown_days ?? 14);

  // Fast reachable total count across all customers (always useful for Broadcast UI)
  const countPromise = sql`
    SELECT
      COUNT(*) FILTER (WHERE COALESCE(whatsapp_opt_out, false) = false)::int AS reachable_count,
      COUNT(*) FILTER (WHERE COALESCE(whatsapp_opt_out, false) = true)::int AS opted_out_count
    FROM customers
    WHERE tenant_id = ${tenantId}
      AND phone_number IS NOT NULL
      AND TRIM(phone_number) != ''
  `.catch(() => [{ reachable_count: 0, opted_out_count: 0 }]);

  let matchingRows: any[] = [];

  if (effectiveScope === "all_customers") {
    matchingRows = await sql`
      SELECT
        c.id,
        c.full_name AS name,
        c.phone_number AS phone,
        MAX(b.booking_date) AS booking_date,
        'Salon Services' AS service_name
      FROM customers c
      LEFT JOIN bookings b ON c.id = b.customer_id AND b.tenant_id = ${tenantId}
      WHERE c.tenant_id = ${tenantId}
        AND c.phone_number IS NOT NULL
        AND TRIM(c.phone_number) != ''
        AND COALESCE(c.whatsapp_opt_out, false) = false
      GROUP BY c.id, c.full_name, c.phone_number
      ORDER BY c.id DESC
    `.catch(() => []);
  } else if (draft.trigger_type === "days_after_service") {
    matchingRows = await sql`
      SELECT
        c.id,
        c.full_name AS name,
        c.phone_number AS phone,
        b.booking_date,
        COALESCE(STRING_AGG(s.name, ', '), 'Salon Service') AS service_name
      FROM bookings b
      JOIN customers c ON b.customer_id = c.id AND c.tenant_id = ${tenantId}
      LEFT JOIN booking_services bs ON b.id = bs.booking_id AND bs.tenant_id = ${tenantId}
      LEFT JOIN services s ON bs.service_id = s.id AND s.tenant_id = ${tenantId}
      WHERE b.tenant_id = ${tenantId}
        AND b.status = 'completed'
        AND DATE(b.booking_date) = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date - (${days}::text || ' days')::interval
        AND c.phone_number IS NOT NULL
        AND TRIM(c.phone_number) != ''
        AND COALESCE(c.whatsapp_opt_out, false) = false
      GROUP BY c.id, c.full_name, c.phone_number, b.booking_date
    `.catch(() => []);

    if (serviceKeywords.length > 0) {
      const lowerKeywords = serviceKeywords.map((k) => k.toLowerCase());
      matchingRows = matchingRows.filter((row) =>
        lowerKeywords.some((k) => String(row.service_name || "").toLowerCase().includes(k))
      );
    }
  } else if (draft.trigger_type === "days_since_last_visit") {
    matchingRows = await sql`
      SELECT
        c.id,
        c.full_name AS name,
        c.phone_number AS phone,
        MAX(b.booking_date) AS booking_date,
        'Previous Visit' AS service_name
      FROM customers c
      LEFT JOIN bookings b ON c.id = b.customer_id AND b.tenant_id = ${tenantId} AND b.status = 'completed'
      WHERE c.tenant_id = ${tenantId}
        AND c.phone_number IS NOT NULL
        AND TRIM(c.phone_number) != ''
        AND COALESCE(c.whatsapp_opt_out, false) = false
      GROUP BY c.id, c.full_name, c.phone_number
      HAVING MAX(b.booking_date) <= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date - (${days}::text || ' days')::interval
         AND MAX(b.booking_date) >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date - ((${days} + 30)::text || ' days')::interval
    `.catch(() => []);
  } else if (draft.trigger_type === "days_before_birthday") {
    matchingRows = await sql`
      SELECT
        id,
        full_name AS name,
        phone_number AS phone,
        (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date AS booking_date,
        'Birthday Special' AS service_name
      FROM customers
      WHERE tenant_id = ${tenantId}
        AND date_of_birth IS NOT NULL
        AND phone_number IS NOT NULL
        AND TRIM(phone_number) != ''
        AND COALESCE(whatsapp_opt_out, false) = false
        AND EXTRACT(MONTH FROM date_of_birth) = EXTRACT(MONTH FROM ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date + (${days}::text || ' days')::interval))
        AND EXTRACT(DAY FROM date_of_birth) = EXTRACT(DAY FROM ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date + (${days}::text || ' days')::interval))
    `.catch(() => []);
  } else if (draft.trigger_type === "high_spender_followup") {
    matchingRows = await sql`
      SELECT
        c.id,
        c.full_name AS name,
        c.phone_number AS phone,
        b.booking_date,
        'VIP Experience (₹' || b.total_amount || ')' AS service_name
      FROM bookings b
      JOIN customers c ON b.customer_id = c.id AND c.tenant_id = ${tenantId}
      WHERE b.tenant_id = ${tenantId}
        AND b.status = 'completed'
        AND b.total_amount >= ${minSpend}
        AND DATE(b.booking_date) = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date - (${days}::text || ' days')::interval
        AND c.phone_number IS NOT NULL
        AND TRIM(c.phone_number) != ''
        AND COALESCE(c.whatsapp_opt_out, false) = false
      GROUP BY c.id, c.full_name, c.phone_number, b.booking_date, b.total_amount
    `.catch(() => []);
  } else if (draft.trigger_type === "membership_expiring") {
    matchingRows = await sql`
      SELECT
        c.id,
        c.full_name AS name,
        c.phone_number AS phone,
        cm.end_date AS booking_date,
        mp.name || ' Membership Expiring' AS service_name
      FROM customer_memberships cm
      JOIN customers c ON cm.customer_id = c.id AND c.tenant_id = ${tenantId}
      JOIN membership_plans mp ON cm.membership_plan_id = mp.id AND mp.tenant_id = ${tenantId}
      WHERE cm.tenant_id = ${tenantId}
        AND cm.status = 'active'
        AND DATE(cm.end_date) = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date + (${days}::text || ' days')::interval
        AND c.phone_number IS NOT NULL
        AND TRIM(c.phone_number) != ''
        AND COALESCE(c.whatsapp_opt_out, false) = false
    `.catch(() => []);
  }

  // Deduplicate by 10-digit normalized phone and discard invalid short phones
  const seenPhones = new Set<string>();
  let deduped: AudienceCandidate[] = [];
  for (const r of matchingRows) {
    const tenDigit = normalizeTenDigitPhone(r.phone);
    if (!tenDigit || seenPhones.has(tenDigit)) continue;
    seenPhones.add(tenDigit);
    deduped.push({
      id: Number(r.id),
      name: String(r.name || "Valued Client"),
      phone: String(r.phone),
      tenDigit,
      service_name: String(r.service_name || "Salon Service"),
      booking_date: r.booking_date
        ? r.booking_date instanceof Date
          ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(r.booking_date)
          : String(r.booking_date).split("T")[0]
        : null,
    });
  }

  // Exclude active upcoming bookings only in targeted/matched mode
  if (effectiveScope === "matched" && draft.exclude_active_bookings && deduped.length > 0) {
    const customerIds = deduped.map((r) => r.id);
    const upcomingBookings = await sql`
      SELECT DISTINCT customer_id
      FROM bookings
      WHERE tenant_id = ${tenantId}
        AND customer_id = ANY(${customerIds})
        AND status IN ('pending', 'confirmed')
        AND DATE(booking_date) >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
    `.catch(() => []);
    const upcomingSet = new Set(upcomingBookings.map((b: any) => Number(b.customer_id)));
    deduped = deduped.filter((r) => !upcomingSet.has(r.id));
  }

  // Check how many in this scoped audience were already messaged by this rule in the cooldown window
  let alreadySentCount = 0;
  if (cooldownDays > 0 && options.ruleId && deduped.length > 0) {
    const customerIds = deduped.map((r) => r.id);
    const recentLogs = await sql`
      SELECT DISTINCT customer_id
      FROM smart_campaign_logs
      WHERE tenant_id = ${tenantId}
        AND rule_id = ${options.ruleId}::uuid
        AND customer_id = ANY(${customerIds})
        AND status != 'failed'
        AND sent_at > NOW() - (${cooldownDays}::text || ' days')::interval
    `.catch(() => []);
    const recentSet = new Set(recentLogs.map((l: any) => Number(l.customer_id)));
    alreadySentCount = deduped.filter((r) => recentSet.has(r.id)).length;
    if (!options.includeSentInCooldown) {
      deduped = deduped.filter((r) => !recentSet.has(r.id));
    }
  }

  const countRows = await countPromise;
  const totalAllCustomersCount = Number(countRows?.[0]?.reachable_count || 0);
  const totalOptedOutSkipped = Number(countRows?.[0]?.opted_out_count || 0);

  return {
    candidates: deduped,
    effectiveScope,
    alreadySentCount,
    totalAllCustomersCount,
    totalOptedOutSkipped,
  };
}

export interface DispatchSmartCampaignParams {
  sql: any;
  tenantId: string;
  rule: any;
  waConfig: {
    enabled?: boolean;
    userid?: string;
    password?: string;
    wabaNumber?: string;
    wabaId?: string;
    fonadaAccountId?: string;
    salonName?: string;
  };
  businessName: string;
  bookingLink: string;
  tenantKey: string | null;
  fonadaAccountId: string | null;
  options?: {
    targetScope?: "matched" | "all_customers";
    includeSentInCooldown?: boolean;
  };
  interpolateFn: (tpl: string, vars: Record<string, string>) => string;
  legacySender: (
    creds: { userid?: string; password?: string; wabaNumber?: string },
    phone: string,
    text: string,
  ) => Promise<{ safePhone: string; msgId?: string | null }>;
}

export interface DispatchSmartCampaignResult {
  success: boolean;
  sentCount: number;
  message?: string;
  error?: string;
  stoppedDueToCredits?: boolean;
  creditStopMessage?: string;
}

/**
 * Shared chunked dispatcher for Smart Campaigns (supports both Matched and All-Customers broadcasts,
 * Cloud WABA batch campaigns + legacy SendMsgOld fallback, and atomic credit wallet ledgering).
 */
export async function dispatchSmartCampaignRule(
  params: DispatchSmartCampaignParams,
): Promise<DispatchSmartCampaignResult> {
  const {
    sql,
    tenantId,
    rule,
    waConfig,
    businessName,
    bookingLink,
    tenantKey,
    fonadaAccountId,
    options,
    interpolateFn,
    legacySender,
  } = params;

  const hasCloudWaba = Boolean(
    FONADA_AI_DEFAULT_TOKEN && (waConfig.fonadaAccountId || waConfig.wabaId || waConfig.wabaNumber || fonadaAccountId),
  );
  const hasLegacyCreds = Boolean(waConfig.userid && waConfig.password && waConfig.wabaNumber);
  if (!waConfig.enabled || (!hasCloudWaba && !hasLegacyCreds)) {
    return {
      success: false,
      sentCount: 0,
      error: "WhatsApp is not configured or disabled for this tenant in Settings",
    };
  }

  let serviceNames: string[] = [];
  try {
    serviceNames = Array.isArray(rule.service_names)
      ? rule.service_names
      : rule.service_names
      ? JSON.parse(rule.service_names)
      : [];
  } catch {
    serviceNames = [];
  }

  const draft: SmartCampaignRuleDraft = {
    name: rule.name,
    prompt_input: rule.prompt_input || "",
    trigger_type: rule.trigger_type,
    trigger_days: Number(rule.trigger_days ?? 0),
    service_names: serviceNames,
    category_name: rule.category_name,
    min_spend: Number(rule.min_spend || 0),
    message_template: rule.message_template,
    coupon_code: rule.coupon_code,
    send_time: rule.send_time || "10:00",
    cooldown_days: Number(rule.cooldown_days ?? 14),
    exclude_active_bookings: Boolean(rule.exclude_active_bookings),
    is_enabled: true,
  };

  const compiled = await compileSmartCampaignAudience(sql, tenantId, draft, {
    ruleId: String(rule.id),
    targetScope: options?.targetScope,
    includeSentInCooldown: options?.includeSentInCooldown,
  });

  const candidates = compiled.candidates;
  if (candidates.length === 0) {
    const emptyMsg =
      compiled.alreadySentCount > 0
        ? `All ${compiled.alreadySentCount} matching customer(s) were already sent within the ${draft.cooldown_days}-day cooldown.`
        : "No matching customers found for the selected audience.";
    return { success: true, sentCount: 0, message: emptyMsg };
  }

  const resolvedFonadaAccountId = fonadaAccountId || (await resolveFonadaAccountIdByWaba(waConfig as any));
  const targetTemplate = rule.meta_template_name || "we_miss_you";
  const campaignCategory = await resolveMetaTemplateBillingCategory({
    accountId: resolvedFonadaAccountId,
    templateName: targetTemplate,
    explicitCategory: rule.meta_template_category,
    eventType: "smart_campaign",
    isTemplateMessage: true,
  });

  const triggerSourceLabel =
    compiled.effectiveScope === "all_customers"
      ? "smart_campaign:all_customers"
      : `smart_campaign:${rule.trigger_type}`;

  let sentCount = 0;
  let stoppedDueToCredits = false;
  let creditStopMessage = "";
  let lastError = "";

  const BATCH_SIZE = 50;
  for (let offset = 0; offset < candidates.length; offset += BATCH_SIZE) {
    const chunk = candidates.slice(offset, offset + BATCH_SIZE);
    const batchCredit = await reserveWhatsAppCreditsBatch({
      sql,
      tenantId,
      category: campaignCategory,
      recipientPhones: chunk.map((c) => `91${c.tenDigit}`),
      templateName: targetTemplate,
      triggerSource: triggerSourceLabel,
      description: `Smart Campaign (${rule.name}) — ${campaignCategory}`,
    });

    if (!batchCredit.ok || batchCredit.reservedCount <= 0) {
      stoppedDueToCredits = true;
      creditStopMessage = batchCredit.message || "Insufficient WhatsApp credits";
      break;
    }

    const chunkToSend = chunk.slice(0, batchCredit.reservedCount);
    if (batchCredit.reservedCount < chunk.length) {
      stoppedDueToCredits = true;
      creditStopMessage = `Stopped after ${sentCount + chunkToSend.length} recipient(s) due to low wallet balance.`;
    }

    const rendered = chunkToSend.map((cust, idx) => ({
      cust,
      safePhone: `91${cust.tenDigit}`,
      txnId: batchCredit.transactionIds[idx] ?? null,
      msgText: interpolateFn(rule.message_template, {
        customer_name: cust.name,
        business_name: businessName,
        service_name: cust.service_name || "salon service",
        booking_link: bookingLink,
        coupon_code: rule.coupon_code || "SPECIAL",
      }),
      audienceRow: buildSmartCampaignAudienceRow({
        phone: cust.phone,
        messageTemplate: rule.message_template,
        templateName: targetTemplate,
        customerName: cust.name,
        businessName,
        serviceName: cust.service_name,
        couponCode: rule.coupon_code || "SPECIAL",
        bookingLink,
      }),
    }));

    const sentItems: Array<{ cust: AudienceCandidate; safePhone: string; msgText: string; msgId: string | null; msgType: "template" | "text" }> = [];
    let metaBatchSucceeded = false;

    if (resolvedFonadaAccountId) {
      try {
        const campaignRes = await sendFonadaCampaign({
          campaign_name: `${targetTemplate}_${Date.now()}_${offset}`,
          template_name: targetTemplate,
          account_id: resolvedFonadaAccountId,
          check_duplicate: false,
          metadata: {
            tenant_id: tenantId,
            event_type: "smart_campaign",
            rule_id: String(rule.id),
            target_scope: compiled.effectiveScope,
          },
          audience_rows: rendered.map((r) => r.audienceRow),
        });

        if (campaignRes.success) {
          metaBatchSucceeded = true;
          const batchMsgId = campaignRes.campaign_id || `camp_${Date.now()}`;
          await finalizeWhatsAppCreditMsgIdBatch(sql, batchCredit.transactionIds, batchMsgId);
          for (const item of rendered) {
            sentItems.push({
              cust: item.cust,
              safePhone: item.safePhone,
              msgText: item.msgText,
              msgId: batchMsgId,
              msgType: "template",
            });
          }
        } else {
          lastError = campaignRes.error || "Meta dispatch failed";
        }
      } catch (fonadaErr: any) {
        lastError = fonadaErr?.message || "Meta dispatch error";
        console.warn("[Smart Campaigns] Fonada Meta batch error:", fonadaErr);
      }
    }

    if (!metaBatchSucceeded) {
      if (hasLegacyCreds) {
        const failedTxnIds: Array<number | null> = [];
        const SUB_CONCURRENCY = 5;
        for (let i = 0; i < rendered.length; i += SUB_CONCURRENCY) {
          const sub = rendered.slice(i, i + SUB_CONCURRENCY);
          const subResults = await Promise.all(
            sub.map(async (item) => {
              try {
                const sendResult = await legacySender(
                  { userid: waConfig.userid, password: waConfig.password, wabaNumber: waConfig.wabaNumber },
                  item.cust.phone,
                  item.msgText,
                );
                if (item.txnId && sendResult.msgId) {
                  await finalizeWhatsAppCreditMsgId(sql, item.txnId, sendResult.msgId);
                }
                return { ok: true as const, item, safePhone: sendResult.safePhone, msgId: sendResult.msgId || null };
              } catch (oldErr: any) {
                lastError = oldErr?.message || lastError || "Legacy send failed";
                return { ok: false as const, item };
              }
            }),
          );
          for (const r of subResults) {
            if (r.ok) {
              sentItems.push({
                cust: r.item.cust,
                safePhone: r.safePhone,
                msgText: r.item.msgText,
                msgId: r.msgId,
                msgType: "text",
              });
            } else {
              failedTxnIds.push(r.item.txnId);
            }
          }
        }
        if (failedTxnIds.length > 0) {
          await refundWhatsAppCreditsBatch({
            sql,
            tenantId,
            transactionIds: failedTxnIds,
            reason: lastError || "Smart campaign delivery failed",
          });
        }
      } else {
        await refundWhatsAppCreditsBatch({
          sql,
          tenantId,
          transactionIds: batchCredit.transactionIds,
          reason: lastError || "Smart campaign delivery failed",
        });
      }
    }

    if (sentItems.length > 0) {
      const cIds = sentItems.map((s) => s.cust.id);
      const phones = sentItems.map((s) => s.cust.phone);
      const names = sentItems.map((s) => s.cust.name);
      const bodies = sentItems.map((s) => s.msgText);
      const msgIds = sentItems.map((s) => s.msgId || "");
      const waPhones = sentItems.map((s) => s.safePhone);
      const waTypes = sentItems.map((s) => s.msgType);

      await sql`
        INSERT INTO smart_campaign_logs (
          tenant_id, rule_id, customer_id, customer_phone, customer_name,
          message_content, status, msg_id, sent_at
        )
        SELECT ${tenantId}, ${rule.id}::uuid, t.cid, t.phone, t.cname, t.body, '''sent''', NULLIF(t.mid, ''''''), NOW()
        FROM unnest(${cIds}::int[], ${phones}::varchar[], ${names}::varchar[], ${bodies}::text[], ${msgIds}::varchar[]) AS t(cid, phone, cname, body, mid)
      `.catch((dbErr: any) => console.error("[Smart Campaigns] Bulk smart_campaign_logs insert error:", dbErr));

      await sql`
        INSERT INTO whatsapp_messages (
          tenant_id, tenant_key, customer_id, phone_number, message_type,
          message_content, direction, status, msg_id, trigger_type, created_at
        )
        SELECT ${tenantId}, ${tenantKey}, t.cid, t.phone, t.mtype, t.body, '''outbound''', '''sent''', NULLIF(t.mid, ''''''), ${triggerSourceLabel}, NOW()
        FROM unnest(${cIds}::int[], ${waPhones}::varchar[], ${waTypes}::varchar[], ${bodies}::text[], ${msgIds}::varchar[]) AS t(cid, phone, mtype, body, mid)
      `.catch(() => {});

      sentCount += sentItems.length;
    }

    if (stoppedDueToCredits) break;
  }

  if (sentCount > 0) {
    await sql`
      UPDATE smart_campaign_rules
      SET total_sent = total_sent + ${sentCount}, last_run_at = NOW()
      WHERE id = ${rule.id}
    `.catch(() => {});
  }

  if (stoppedDueToCredits && sentCount === 0) {
    return { success: false, sentCount: 0, error: creditStopMessage, stoppedDueToCredits, creditStopMessage };
  }
  if (sentCount === 0 && lastError) {
    return { success: false, sentCount: 0, error: lastError };
  }
  return {
    success: true,
    sentCount,
    stoppedDueToCredits,
    creditStopMessage: stoppedDueToCredits ? creditStopMessage : undefined,
    ...(stoppedDueToCredits ? { message: `Sent ${sentCount} message(s); paused early: ${creditStopMessage}` } : {}),
  };
}
