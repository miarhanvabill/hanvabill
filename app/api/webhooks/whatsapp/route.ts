import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getAuthenticatedSql, sql as baseSql } from "@/lib/db"; 
import { sendFonadaDirectMessage, resolveFonadaAccountIdByWaba, getFonadaAccountsList } from "@/lib/fonada-ai";
import { getTenantWhatsAppConfig } from "@/lib/whatsapp-automations";
import { getAfterHoursSettings } from "@/app/actions/whatsapp-templates";
import {
  reserveWhatsAppCredit,
  refundWhatsAppCredit,
  finalizeWhatsAppCreditMsgId,
  refundWhatsAppCreditByMsgId,
} from "@/lib/whatsapp-credits";

// Normalize msgType from provider (uppercase) to DB-valid values
function normalizeMessageType(msgType?: string): string {
  if (!msgType) return 'text';
  switch (msgType.toUpperCase()) {
    case 'TEXT':        return 'text';
    case 'IMAGE':       return 'image';
    case 'DOCUMENT':    return 'document';
    case 'TEMPLATE':    return 'template';
    case 'VIDEO':       return 'document';
    case 'AUDIO':       return 'document';
    case 'BUTTON':      return 'interactive';
    case 'INTERACTIVE': return 'interactive';
    default:            return 'text';
  }
}

/**
 * Checks whether the current time in Indian Standard Time (IST = UTC+5:30)
 * falls outside normal salon hours (10:00 AM - 8:30 PM).
 * After-hours: before 9:30 AM (< 570 mins) or after 8:30 PM (>= 1230 mins).
 */
function parseTimeMinutes(hhmm: string | undefined, fallbackMinutes: number): number {
  const match = String(hhmm || "").match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return fallbackMinutes;
  const h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  if (h < 0 || h > 23 || m < 0 || m > 59) return fallbackMinutes;
  return h * 60 + m;
}

function isAfterHoursIST(startTime = "20:30", endTime = "09:30", now = new Date()): boolean {
  const startMins = parseTimeMinutes(startTime, 20 * 60 + 30);
  const endMins = parseTimeMinutes(endTime, 9 * 60 + 30);
  let totalMinutes = 0;
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "numeric",
      hour12: false,
    });
    const parts = formatter.formatToParts(now);
    const hour = parseInt(parts.find((p) => p.type === "hour")?.value || "0", 10) % 24;
    const minute = parseInt(parts.find((p) => p.type === "minute")?.value || "0", 10);
    totalMinutes = hour * 60 + minute;
  } catch {
    const istDate = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
    totalMinutes = istDate.getUTCHours() * 60 + istDate.getUTCMinutes();
  }
  if (startMins === endMins) return false;
  // Overnight quiet window (e.g., 20:30 to 09:30)
  if (startMins > endMins) {
    return totalMinutes >= startMins || totalMinutes < endMins;
  }
  // Same-day window (e.g., 13:00 to 14:00)
  return totalMinutes >= startMins && totalMinutes < endMins;
}

interface ButtonDetails {
  isButton: boolean;
  buttonId?: string;
  buttonTitle?: string;
}

/**
 * Extracts button identifier and title from Meta or Fonada interactive payloads
 */
function extractButtonDetails(data: any): ButtonDetails {
  if (!data || typeof data !== "object") return { isButton: false };

  // 1. Meta interactive reply: data.interactive.button_reply
  const interactiveReply = data.interactive?.button_reply || data.interactive_response?.button_reply;
  if (interactiveReply) {
    return {
      isButton: true,
      buttonId: interactiveReply.id ? String(interactiveReply.id) : undefined,
      buttonTitle: interactiveReply.title ? String(interactiveReply.title) : undefined,
    };
  }

  // 2. Direct button_reply object
  if (data.button_reply) {
    return {
      isButton: true,
      buttonId: data.button_reply.id ? String(data.button_reply.id) : undefined,
      buttonTitle: data.button_reply.title ? String(data.button_reply.title) : undefined,
    };
  }

  // 3. Quick reply button (Meta template or quick reply: data.button)
  if (data.button && typeof data.button === "object") {
    return {
      isButton: true,
      buttonId: (data.button.payload || data.button.id) ? String(data.button.payload || data.button.id) : undefined,
      buttonTitle: (data.button.text || data.button.title) ? String(data.button.text || data.button.title) : undefined,
    };
  }

  // 4. Interactive list reply: data.interactive.list_reply
  const listReply = data.interactive?.list_reply || data.list_reply;
  if (listReply) {
    return {
      isButton: true,
      buttonId: listReply.id ? String(listReply.id) : undefined,
      buttonTitle: listReply.title ? String(listReply.title) : undefined,
    };
  }

  // 5. Explicit interactive or button type
  const rawType = String(data.type || data.msgType || "").toLowerCase();
  if (rawType === "interactive" || rawType === "button") {
    const id = data.buttonId || data.button_id || data.id;
    const title = data.buttonTitle || data.button_title || data.title || data.text;
    if (id || title) {
      return {
        isButton: true,
        buttonId: id ? String(id) : undefined,
        buttonTitle: title ? String(title) : undefined,
      };
    }
    return { isButton: true };
  }

  return { isButton: false };
}

// Verification handler for Meta Cloud API & Fonada health check
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const mode = url.searchParams.get("hub.mode");
    const challenge = url.searchParams.get("hub.challenge");

    // Meta webhook verification handshake.
    // If WHATSAPP_VERIFY_TOKEN is set, the token Meta sends must match it.
    const expectedVerifyToken = process.env.WHATSAPP_VERIFY_TOKEN
    if (
      mode === "subscribe" &&
      challenge &&
      expectedVerifyToken &&
      url.searchParams.get("hub.verify_token") !== expectedVerifyToken
    ) {
      return NextResponse.json({ error: "Verification token mismatch" }, { status: 403 });
    }
    if (mode === "subscribe" && challenge) {
      console.log("[WhatsApp Webhook] Meta challenge verification accepted");
      return new Response(challenge, {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }

    // Health check ping
    return NextResponse.json({
      status: "ok",
      service: "Hanva WhatsApp Webhook",
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// Inbound message and delivery report (DLR) processor
export async function POST(req: Request) {
  try {
    const url = new URL(req.url);

    const rawBody = await req.text().catch(() => "");

    // Optional shared/HMAC secret. Supports:
    // - ?secret=... or x-webhook-secret header
    // - Fonada X-Webhook-Signature: hex(HMAC-SHA256(key=secret, message=rawBody))
    const configuredSecrets = [process.env.WHATSAPP_WEBHOOK_SECRET, process.env.FONADA_WEBHOOK_SIGNING_SECRET]
      .filter((v): v is string => Boolean(v && v.trim()))
      .map((v) => v.trim());

    if (configuredSecrets.length > 0) {
      const providedSecret = (url.searchParams.get("secret") || req.headers.get("x-webhook-secret") || "").trim();
      const providedSig = (req.headers.get("x-webhook-signature") || "").trim().toLowerCase().replace(/^sha256=/, "");

      const matchesSecret = configuredSecrets.some((sec) => {
        if (providedSecret && providedSecret.length === sec.length) {
          try {
            if (timingSafeEqual(Buffer.from(providedSecret), Buffer.from(sec))) return true;
          } catch {}
        }
        if (providedSig && /^[0-9a-f]{64}$/.test(providedSig)) {
          const expectedHex = createHmac("sha256", sec).update(rawBody, "utf8").digest("hex");
          try {
            if (timingSafeEqual(Buffer.from(providedSig, "hex"), Buffer.from(expectedHex, "hex"))) return true;
          } catch {}
        }
        return false;
      });

      if (!matchesSecret) {
        console.warn("[WhatsApp Webhook] Rejected request: missing/invalid secret or X-Webhook-Signature");
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    let tenantId = url.searchParams.get("tenant_id") || url.searchParams.get("tenant");
    let type = url.searchParams.get("type");

    let payload: any = {};
    const contentType = (req.headers.get("content-type") || "").toLowerCase();
    if (rawBody) {
      if (contentType.includes("application/x-www-form-urlencoded")) {
        payload = Object.fromEntries(new URLSearchParams(rawBody).entries());
      } else {
        try {
          const parsed = JSON.parse(rawBody);
          payload = Array.isArray(parsed) ? (parsed[0] || {}) : parsed;
        } catch {
          if (rawBody.includes("=") && rawBody.includes("&")) {
            payload = Object.fromEntries(new URLSearchParams(rawBody).entries());
          }
        }
      }
    }

    // Always log the full payload for complete visibility in production
    console.log("[WhatsApp Webhook] Received webhook payload:\n", JSON.stringify(payload, null, 2));

    // Extract customer phone & metadata early for multi-tenant routing (covers both MO inbound & DLR webhooks)
    const earlyDataObj = typeof payload.data === "object" && payload.data !== null ? payload.data : {};
    const earlyCustObj = typeof payload.customer_data === "object" && payload.customer_data !== null ? payload.customer_data : {};
    const earlyMetaValue = payload.entry?.[0]?.changes?.[0]?.value || {};
    const earlyStatusPhone = earlyMetaValue?.statuses?.[0]?.recipient_id || earlyMetaValue?.messages?.[0]?.from;
    const earlyHasStatusSignal = Boolean(
      earlyMetaValue?.statuses?.length ||
      earlyDataObj.status ||
      payload.status ||
      earlyDataObj.dlr_status ||
      payload.dlr_status
    );
    const earlyRawPhone = (
      earlyCustObj.phone ||
      earlyCustObj.phone_number ||
      earlyCustObj.mobile ||
      earlyCustObj.wa_id ||
      earlyStatusPhone ||
      earlyDataObj.recipient_id ||
      earlyDataObj.to ||
      earlyDataObj.from ||
      earlyDataObj.phone ||
      earlyDataObj.sender ||
      earlyDataObj.mobile ||
      earlyDataObj.msisdn ||
      payload.recipient_id ||
      payload.to ||
      payload.from ||
      payload.phone ||
      payload.mobile ||
      payload.msisdn
    )?.toString() || "";
    const earlyTenDigit = earlyRawPhone.replace(/[^0-9]/g, "").slice(-10);

    // 0. Prefer explicit tenant_id attached in campaign metadata when query param is absent
    if (!tenantId) {
      const explicitMetaTenantId =
        payload.metadata?.tenant_id ||
        payload.metadata?.tenantId ||
        earlyDataObj.metadata?.tenant_id ||
        earlyDataObj.metadata?.tenantId ||
        payload.campaign?.metadata?.tenant_id ||
        payload.tenant_id ||
        payload.tenantId;
      if (explicitMetaTenantId !== undefined && explicitMetaTenantId !== null && String(explicitMetaTenantId).trim() !== "") {
        tenantId = String(explicitMetaTenantId).trim();
      }
    }

    // 1. Match receiving WABA ID, Fonada account ID, or business display phone directly in store_settings
    if (!tenantId) {
      try {
        const incomingWabaId = String(payload.entry?.[0]?.id || payload.waba_id || earlyDataObj.waba_id || payload.wabaId || earlyDataObj.wabaId || payload.wbai || earlyDataObj.wbai || "").replace(/[^0-9]/g, "");
        const incomingAcctId = String(payload.account_id || earlyDataObj.account_id || payload.metadata?.account_id || "").trim();
        const incomingBizPhone = String(
          earlyMetaValue?.metadata?.display_phone_number ||
          payload.display_phone_number ||
          earlyDataObj.display_phone_number ||
          payload.waba_number ||
          earlyDataObj.waba_number ||
          (earlyHasStatusSignal ? (earlyDataObj.from || payload.from || "") : (payload.to || earlyDataObj.to || ""))
        ).replace(/[^0-9]/g, "").slice(-10);

        if (incomingAcctId) {
          const acctMatch = await baseSql`
            SELECT tenant_id FROM store_settings
            WHERE setting_key = 'whatsapp.fonadaAccountId' AND TRIM(REPLACE(setting_value, '"', '')) = ${incomingAcctId}
            LIMIT 1
          `.catch(() => []);
          if (acctMatch[0]?.tenant_id) tenantId = String(acctMatch[0].tenant_id);
        }
        if (!tenantId && incomingWabaId) {
          const wabaMatch = await baseSql`
            SELECT tenant_id FROM store_settings
            WHERE setting_key = 'whatsapp.wabaId' AND REGEXP_REPLACE(setting_value, '[^0-9]', '', 'g') = ${incomingWabaId}
            LIMIT 1
          `.catch(() => []);
          if (wabaMatch[0]?.tenant_id) tenantId = String(wabaMatch[0].tenant_id);
        }
        let resolvedBizPhone = incomingBizPhone;
        if (!tenantId && resolvedBizPhone.length < 10 && (incomingWabaId || incomingAcctId)) {
          const accounts = await Promise.race([
            getFonadaAccountsList().catch(() => []),
            new Promise<any[]>((resolve) => setTimeout(() => resolve([]), 1500)),
          ]);
          const matchedAcct = accounts.find((acc: any) =>
            (incomingAcctId && acc.id === incomingAcctId) ||
            (incomingWabaId && String(acc.waba_id || "").replace(/[^0-9]/g, "") === incomingWabaId)
          );
          const acctTen = String(matchedAcct?.phone || "").replace(/[^0-9]/g, "").slice(-10);
          if (acctTen.length >= 10) resolvedBizPhone = acctTen;
        }
        if (!tenantId && resolvedBizPhone.length >= 10) {
          const bizPhoneMatch = await baseSql`
            SELECT tenant_id FROM store_settings
            WHERE setting_key = 'whatsapp.wabaNumber' AND RIGHT(REGEXP_REPLACE(setting_value, '[^0-9]', '', 'g'), 10) = ${resolvedBizPhone}
            LIMIT 1
          `.catch(() => []);
          if (bizPhoneMatch[0]?.tenant_id) tenantId = String(bizPhoneMatch[0].tenant_id);
        }
      } catch (wabaErr) {
        console.warn("[WhatsApp Webhook] WABA tenant lookup warning:", wabaErr);
      }
    }

    // 2. Intelligent tenant resolution from recent messages or customer phone if still unresolved
    if (!tenantId && earlyTenDigit) {
      try {
        // A. Match tenant with the most recent chat history for this phone number
        const chatMatch = await baseSql`
          SELECT tenant_id FROM whatsapp_messages 
          WHERE phone_number LIKE ${"%" + earlyTenDigit}
          ORDER BY (direction = 'outbound') DESC, created_at DESC 
          LIMIT 1
        `;
        if (chatMatch.length > 0 && chatMatch[0].tenant_id) {
          tenantId = String(chatMatch[0].tenant_id);
          console.log(`[WhatsApp Webhook] Auto-resolved tenant ${tenantId} from chat history with ${earlyTenDigit}`);
        }
      } catch (err) {
        console.warn("[WhatsApp Webhook] Error resolving tenant from messages:", err);
      }

      if (!tenantId) {
        try {
          // B. Match tenant from customer record
          const custMatch = await baseSql`
            SELECT tenant_id FROM customers 
            WHERE phone_number LIKE ${"%" + earlyTenDigit}
            ORDER BY updated_at DESC 
            LIMIT 1
          `;
          if (custMatch.length > 0 && custMatch[0].tenant_id) {
            tenantId = String(custMatch[0].tenant_id);
            console.log(`[WhatsApp Webhook] Auto-resolved tenant ${tenantId} from customer record with ${earlyTenDigit}`);
          }
        } catch (err) {
          console.warn("[WhatsApp Webhook] Error resolving tenant from customers:", err);
        }
      }
    }

    // Default fallback tenant if no tenant could be resolved
    if (!tenantId) {
      tenantId = "1";
    }

    const { sql, tenantId: internalTenantId, tenantKey } = await getAuthenticatedSql(String(tenantId));

    // Unified Inbound Message Handler
    const processInbound = async ({
      phone,
      msgType,
      content,
      msgId,
      rawMsg,
    }: {
      phone: string;
      msgType?: string;
      content?: string;
      msgId?: string;
      rawMsg?: any;
    }) => {
      try {
        let cleanPhone = phone.replace(/[^0-9]/g, "");
        const tenDigit = cleanPhone.slice(-10);

        // Resolve customer record if existing
        const customer = await sql`
          SELECT id FROM customers 
          WHERE (phone_number = ${phone} OR phone_number = ${"+" + cleanPhone} OR phone_number LIKE ${"%" + tenDigit})
          AND (tenant_id::text = ${String(internalTenantId)} OR tenant_id = ${Number(internalTenantId)} OR ${internalTenantId} = '1')
          LIMIT 1
        `.catch(() => []);

        const customerId = customer.length > 0 ? customer[0].id : null;

        // Parse interactive button clicks
        const btn = extractButtonDetails(rawMsg);
        let finalContent = content || "";
        let finalMsgType = normalizeMessageType(msgType);
        let buttonActionHandled = false;

        if (btn.isButton) {
          finalMsgType = "interactive";
          const displayTitle = btn.buttonTitle || btn.buttonId || "Button Clicked";
          finalContent = `🔘 ${displayTitle}`;

          const buttonId = btn.buttonId || "";
          console.log(`[WhatsApp Webhook] Button clicked by ${phone}: buttonId="${buttonId}", title="${btn.buttonTitle}"`);

          // Automatic action: Confirm booking
          if (buttonId.startsWith("confirm_bkg_")) {
            const bkgIdStr = buttonId.replace("confirm_bkg_", "").trim();
            const bookingId = parseInt(bkgIdStr, 10);
            if (!isNaN(bookingId)) {
              try {
                await sql`
                  UPDATE bookings 
                  SET status = 'confirmed', updated_at = NOW() 
                  WHERE id = ${bookingId} 
                  AND (tenant_id::text = ${String(internalTenantId)} OR tenant_id = ${Number(internalTenantId)} OR ${internalTenantId} = '1')
                `;
                console.log(`[WhatsApp Webhook] Confirmed booking #${bookingId} for tenant ${internalTenantId}`);
                buttonActionHandled = true;
              } catch (err) {
                console.error(`[WhatsApp Webhook] Error confirming booking #${bookingId}:`, err);
              }
            }
          } 
          // Automatic action: Cancel booking
          else if (buttonId.startsWith("cancel_bkg_")) {
            const bkgIdStr = buttonId.replace("cancel_bkg_", "").trim();
            const bookingId = parseInt(bkgIdStr, 10);
            if (!isNaN(bookingId)) {
              try {
                await sql`
                  UPDATE bookings 
                  SET status = 'cancelled', updated_at = NOW() 
                  WHERE id = ${bookingId} 
                  AND (tenant_id::text = ${String(internalTenantId)} OR tenant_id = ${Number(internalTenantId)} OR ${internalTenantId} = '1')
                `;
                console.log(`[WhatsApp Webhook] Cancelled booking #${bookingId} for tenant ${internalTenantId}`);
                buttonActionHandled = true;
              } catch (err) {
                console.error(`[WhatsApp Webhook] Error cancelling booking #${bookingId}:`, err);
              }
            }
          } 
          // Automatic action: Reschedule booking link
          else if (buttonId.startsWith("reschedule_bkg_")) {
            try {
              const tenantRows = await sql`
                SELECT name, slug FROM tenants 
                WHERE id::text = ${String(internalTenantId)} OR tenant_key = ${String(tenantKey)} 
                LIMIT 1
              `.catch(() => []);

              let slug = tenantRows[0]?.slug;
              if (!slug) {
                const miniWeb = await sql`
                  SELECT custom_url_slug FROM mini_website_settings 
                  WHERE tenant_id::text = ${String(internalTenantId)} 
                  LIMIT 1
                `.catch(() => []);
                slug = miniWeb[0]?.custom_url_slug;
              }
              if (!slug) slug = String(internalTenantId);

              const rescheduleText = `You can easily reschedule your appointment by picking a new slot online anytime here:\n🔗 https://biz.hanva.in/book/${slug}`;

              const waCfg = await getTenantWhatsAppConfig(sql, String(internalTenantId)).catch(() => null);
              const tenantAcctId = waCfg ? await resolveFonadaAccountIdByWaba(waCfg).catch(() => null) : null;
              const reschCredit = await reserveWhatsAppCredit({
                sql,
                tenantId: String(internalTenantId),
                category: "NORMAL",
                triggerSource: "webhook_reschedule_link",
                recipientPhone: phone,
                description: "Normal Message (Reschedule Auto-Reply)",
              });
              if (!reschCredit.ok) {
                console.warn(`[WhatsApp Webhook] Skipped reschedule auto-reply for tenant ${internalTenantId}: ${reschCredit.message}`);
                buttonActionHandled = true;
                throw new Error("__SKIP_RESCHEDULE_INSUFFICIENT_CREDITS__");
              }
              const sendRes = await sendFonadaDirectMessage({
                phone,
                text: rescheduleText,
                accountId: tenantAcctId || undefined,
              });
              if (sendRes.success) {
                await finalizeWhatsAppCreditMsgId(sql, reschCredit.transactionId, sendRes.messageId || null);
              } else {
                await refundWhatsAppCredit({
                  sql,
                  tenantId: String(internalTenantId),
                  transactionId: reschCredit.transactionId,
                  reason: sendRes.error || "Reschedule auto-reply failed",
                });
              }

              await sql`
                INSERT INTO whatsapp_messages (
                  tenant_id, tenant_key, customer_id, phone_number, message_type, 
                  message_content, direction, status, msg_id, trigger_type, created_at
                ) VALUES (
                  ${internalTenantId}, ${tenantKey}, ${customerId}, ${phone}, 
                  'text', ${rescheduleText}, 'outbound', 
                  ${sendRes.success ? 'sent' : 'failed'}, 
                  ${sendRes.messageId || null}, 
                  'reschedule_link', NOW()
                )
              `.catch((err) => console.error("[WhatsApp Webhook] Error logging reschedule outbound message:", err));

              buttonActionHandled = true;
              console.log(`[WhatsApp Webhook] Sent reschedule link to ${phone} for slug "${slug}"`);
            } catch (err: any) {
              if (!String(err?.message || "").includes("__SKIP_RESCHEDULE_INSUFFICIENT_CREDITS__")) {
                console.error("[WhatsApp Webhook] Error handling reschedule button:", err);
              }
            }
          }
        }

        // Handle STOP / UNSUBSCRIBE opt-out and START opt-in keywords
        const upperBody = String(finalContent || "").trim().toUpperCase();
        let inboundTrigger: string | null = null;
        if (!btn.isButton && ["STOP", "STOPALL", "UNSUBSCRIBE", "OPT OUT", "OPTOUT", "CANCEL WHATSAPP"].includes(upperBody)) {
          inboundTrigger = "opt_out";
          buttonActionHandled = true;
          await sql`ALTER TABLE customers ADD COLUMN IF NOT EXISTS whatsapp_opt_out BOOLEAN DEFAULT false`.catch(() => {});
          await sql`
            UPDATE customers SET whatsapp_opt_out = true, updated_at = NOW()
            WHERE (phone_number = ${phone} OR phone_number LIKE ${"%" + tenDigit}) AND tenant_id::text = ${String(internalTenantId)}
          `.catch(() => {});
        } else if (!btn.isButton && ["START", "SUBSCRIBE", "OPT IN", "OPTIN"].includes(upperBody)) {
          inboundTrigger = "opt_in";
          await sql`ALTER TABLE customers ADD COLUMN IF NOT EXISTS whatsapp_opt_out BOOLEAN DEFAULT false`.catch(() => {});
          await sql`
            UPDATE customers SET whatsapp_opt_out = false, updated_at = NOW()
            WHERE (phone_number = ${phone} OR phone_number LIKE ${"%" + tenDigit}) AND tenant_id::text = ${String(internalTenantId)}
          `.catch(() => {});
        }

        // Store inbound message so salon staff clearly see what was sent / clicked
        await sql`
          INSERT INTO whatsapp_messages (
            tenant_id, tenant_key, customer_id, phone_number, message_type, 
            message_content, direction, status, msg_id, trigger_type, created_at
          ) VALUES (
            ${internalTenantId}, ${tenantKey}, ${customerId}, ${phone}, 
            ${finalMsgType}, 
            ${finalContent || "Message received"}, 'inbound', 'delivered', ${msgId || null}, ${inboundTrigger}, NOW()
          )
        `;
        console.log(`[WhatsApp Webhook] Saved inbound message from ${phone} for tenant ${internalTenantId}`);

        // Only adopt unowned orphan inbound rows (never reassign another tenant's messages)
        if (internalTenantId !== "1") {
          await sql`
            UPDATE whatsapp_messages 
            SET tenant_id = ${internalTenantId} 
            WHERE phone_number LIKE ${"%" + tenDigit} AND direction = 'inbound' AND tenant_id IS NULL
          `.catch(() => {});
        }

        // After-Hours Salon Auto-Responder (reads tenant settings from /manage/whatsapp-config)
        const afterHoursCfg = await getAfterHoursSettings(String(internalTenantId), sql).catch(() => null);
        if (!buttonActionHandled && afterHoursCfg?.enabled && isAfterHoursIST(afterHoursCfg.startTime, afterHoursCfg.endTime)) {
          try {
            // Anti-spam loop prevention: check if auto-reply was sent to this phone in the last 6 hours
            const recentAutoReply = await sql`
              SELECT 1 FROM whatsapp_messages 
              WHERE tenant_id::text = ${String(internalTenantId)}
                AND phone_number LIKE ${"%" + tenDigit} 
                AND trigger_type = 'after_hours_auto_reply' 
                AND created_at > NOW() - INTERVAL '6 hours' 
              LIMIT 1
            `.catch(() => []);

            if (recentAutoReply.length === 0) {
              const tenantRows = await sql`
                SELECT name, slug FROM tenants 
                WHERE id::text = ${String(internalTenantId)} OR tenant_key = ${String(tenantKey)} 
                LIMIT 1
              `.catch(() => []);

              const waCfg = await getTenantWhatsAppConfig(sql, String(internalTenantId)).catch(() => null);
              const tenantAcctId = waCfg ? await resolveFonadaAccountIdByWaba(waCfg).catch(() => null) : null;
              const salonName = waCfg?.salonName || tenantRows[0]?.name || "Hanva Salon";
              let slug = tenantRows[0]?.slug;
              if (!slug) {
                const miniWeb = await sql`
                  SELECT custom_url_slug FROM mini_website_settings 
                  WHERE tenant_id::text = ${String(internalTenantId)} 
                  LIMIT 1
                `.catch(() => []);
                slug = miniWeb[0]?.custom_url_slug;
              }
              if (!slug) slug = String(internalTenantId);
              const bookingUrl = `https://biz.hanva.in/book/${slug}`;

              const autoReplyText = String(afterHoursCfg.customMessage || "")
                .replace(/\{\s*salon_name\s*\}/gi, salonName)
                .replace(/\{\s*booking_link\s*\}/gi, bookingUrl);

              const ahCredit = await reserveWhatsAppCredit({
                sql,
                tenantId: String(internalTenantId),
                category: "NORMAL",
                triggerSource: "after_hours_auto_reply",
                recipientPhone: phone,
                description: "Normal Message (After-Hours Auto-Reply)",
              });
              if (!ahCredit.ok) {
                console.warn(`[WhatsApp Webhook] Skipped after-hours auto-reply for tenant ${internalTenantId}: ${ahCredit.message}`);
                throw new Error("__SKIP_AFTER_HOURS_INSUFFICIENT_CREDITS__");
              }
              const sendRes = await sendFonadaDirectMessage({
                phone,
                text: autoReplyText,
                accountId: tenantAcctId || undefined,
              });
              if (sendRes.success) {
                await finalizeWhatsAppCreditMsgId(sql, ahCredit.transactionId, sendRes.messageId || null);
              } else {
                await refundWhatsAppCredit({
                  sql,
                  tenantId: String(internalTenantId),
                  transactionId: ahCredit.transactionId,
                  reason: sendRes.error || "After-hours auto-reply failed",
                });
              }

              await sql`
                INSERT INTO whatsapp_messages (
                  tenant_id, tenant_key, customer_id, phone_number, message_type,
                  message_content, direction, status, msg_id, trigger_type, created_at
                ) VALUES (
                  ${internalTenantId}, ${tenantKey}, ${customerId}, ${phone},
                  'text', ${autoReplyText}, 'outbound',
                  ${sendRes.success ? 'sent' : 'failed'},
                  ${sendRes.messageId || null},
                  'after_hours_auto_reply', NOW()
                )
              `.catch((err) => console.error("[WhatsApp Webhook] Error saving after-hours auto-reply:", err));

              console.log(`[WhatsApp Webhook] After-hours auto-reply dispatched to ${phone} for salon "${salonName}"`);
            } else {
              console.log(`[WhatsApp Webhook] After-hours auto-reply throttled for ${phone} (already replied within 6 hours)`);
            }
          } catch (err: any) {
            if (!String(err?.message || "").includes("__SKIP_AFTER_HOURS_INSUFFICIENT_CREDITS__")) {
              console.error("[WhatsApp Webhook] Error in after-hours auto-responder:", err);
            }
          }
        }
      } catch (e) {
        console.error("[WhatsApp Webhook] Error in processInbound:", e);
      }
    };

    // Helper: Update delivery status across whatsapp_messages, whatsapp_automation_logs, and wallet refunds
    const updateDLR = async (
      rawStatus: string,
      opts: { msgId?: string; waid?: string; campaignId?: string; recipientPhone?: string; correlationId?: string; errorReason?: string }
    ) => {
      try {
        const incomingStatus = (rawStatus || "").toLowerCase();
        // Check failure tokens BEFORE "deliver" so "undelivered" / "not_delivered" is marked failed
        let newStatus = "delivered";
        if (
          incomingStatus.includes("fail") ||
          incomingStatus.includes("reject") ||
          incomingStatus.includes("error") ||
          incomingStatus.includes("undeliver") ||
          incomingStatus.includes("not_deliver") ||
          incomingStatus.includes("bounce") ||
          incomingStatus.includes("invalid") ||
          incomingStatus.includes("block")
        ) {
          newStatus = "failed";
        } else if (incomingStatus.includes("seen") || incomingStatus.includes("read")) {
          newStatus = "read";
        } else if (incomingStatus.includes("deliver")) {
          newStatus = "delivered";
        } else if (incomingStatus.includes("sent") || incomingStatus.includes("accept") || incomingStatus.includes("queue")) {
          newStatus = "sent";
        }

        const cleanPhone = (opts.recipientPhone || "").replace(/[^0-9]/g, "");
        const tenDigit = cleanPhone.slice(-10);

        console.log(`[WhatsApp Webhook] Processing DLR update: status=${newStatus}, waid=${opts.waid}, msgId=${opts.msgId}, campaignId=${opts.campaignId}, phone=${tenDigit}`);

        const matchedMsgIds = new Set<string>();
        const matchedTenantIds = new Set<string>([String(internalTenantId)]);
        let directMatchedCount = 0;

        // 1. Match by exact message ID / waid / campaign_id / correlationId using scalar bindings (Neon-safe)
        const exactIds = Array.from(
          new Set([opts.msgId, opts.waid, opts.campaignId].filter(Boolean).map(String))
        );
        const corrPattern = opts.correlationId ? "%" + String(opts.correlationId) : "";
        if (exactIds.length > 0 || corrPattern) {
          const directRows: any[] = await sql`
            UPDATE whatsapp_messages 
            SET status = CASE
              WHEN ${newStatus} = 'sent' AND status IN ('delivered', 'read') THEN status
              WHEN ${newStatus} = 'delivered' AND status = 'read' THEN status
              ELSE ${newStatus}
            END
            WHERE (
              (${exactIds.length > 0} AND msg_id = ANY(${exactIds}))
              OR (${corrPattern !== ""} AND msg_id LIKE ${corrPattern})
            )
            RETURNING id, msg_id, tenant_id
          `.catch((err: any) => {
            console.warn("[WhatsApp Webhook] direct DLR update warning:", err?.message || err);
            return [];
          });
          directMatchedCount = Array.isArray(directRows) ? directRows.length : 0;
          for (const r of directRows || []) {
            if (r?.msg_id) matchedMsgIds.add(String(r.msg_id));
            if (r?.tenant_id) matchedTenantIds.add(String(r.tenant_id));
          }

          if (exactIds.length > 0) {
            await sql`
              UPDATE whatsapp_automation_logs
              SET status = CASE
                WHEN ${newStatus} = 'sent' AND status IN ('delivered', 'read') THEN status
                WHEN ${newStatus} = 'delivered' AND status = 'read' THEN status
                ELSE ${newStatus}
              END,
              error_message = CASE
                WHEN ${newStatus} = 'failed' THEN COALESCE(NULLIF(error_message, ''), ${opts.errorReason || "Gateway reported delivery failure"})
                ELSE error_message
              END
              WHERE msg_id = ANY(${exactIds})
            `.catch(() => {});
          }
        }

        // 2. Fallback to outbound messages for this recipient phone when DLR uses Meta wamid while DB holds campaign_id
        if (tenDigit) {
          if (newStatus === "read") {
            const readRows: any[] = await sql`
              UPDATE whatsapp_messages 
              SET status = 'read'
              WHERE tenant_id::text = ${String(internalTenantId)}
                AND phone_number LIKE ${"%" + tenDigit} 
                AND direction = 'outbound'
                AND status IN ('sent', 'delivered')
              RETURNING id
            `.catch(() => []);
            await sql`
              UPDATE whatsapp_automation_logs
              SET status = 'read'
              WHERE tenant_id::text = ${String(internalTenantId)}
                AND recipient_phone LIKE ${"%" + tenDigit}
                AND status IN ('sent', 'delivered')
                AND created_at > NOW() - INTERVAL '14 days'
            `.catch(() => {});
            console.log(`[WhatsApp Webhook] Marked ${readRows.length} outbound messages as READ for phone ${tenDigit}`);
          } else if (newStatus === "delivered" && directMatchedCount === 0) {
            const dlvRows: any[] = await sql`
              UPDATE whatsapp_messages 
              SET status = 'delivered'
              WHERE tenant_id::text = ${String(internalTenantId)}
                AND phone_number LIKE ${"%" + tenDigit} 
                AND direction = 'outbound'
                AND status = 'sent'
              RETURNING id
            `.catch(() => []);
            await sql`
              UPDATE whatsapp_automation_logs
              SET status = 'delivered'
              WHERE tenant_id::text = ${String(internalTenantId)}
                AND recipient_phone LIKE ${"%" + tenDigit}
                AND status = 'sent'
                AND created_at > NOW() - INTERVAL '14 days'
            `.catch(() => {});
            console.log(`[WhatsApp Webhook] Marked ${dlvRows.length} outbound messages as DELIVERED for phone ${tenDigit}`);
          } else if (newStatus === "failed") {
            if (directMatchedCount === 0) {
              const failedRows: any[] = await sql`
                UPDATE whatsapp_messages 
                SET status = 'failed'
                WHERE id = (
                  SELECT id FROM whatsapp_messages 
                  WHERE tenant_id::text = ${String(internalTenantId)} AND phone_number LIKE ${"%" + tenDigit} AND direction = 'outbound'
                  ORDER BY (status = 'sent') DESC, created_at DESC LIMIT 1
                )
                RETURNING id, msg_id, tenant_id
              `.catch(() => []);
              for (const r of failedRows || []) {
                if (r?.msg_id) matchedMsgIds.add(String(r.msg_id));
                if (r?.tenant_id) matchedTenantIds.add(String(r.tenant_id));
              }
              await sql`
                UPDATE whatsapp_automation_logs
                SET status = 'failed',
                    error_message = COALESCE(NULLIF(error_message, ''), ${opts.errorReason || "Gateway reported delivery failure"})
                WHERE id = (
                  SELECT id FROM whatsapp_automation_logs
                  WHERE tenant_id::text = ${String(internalTenantId)} AND recipient_phone LIKE ${"%" + tenDigit} AND status IN ('sent', 'delivered')
                  ORDER BY (status = 'sent') DESC, created_at DESC LIMIT 1
                )
              `.catch(() => {});
            }
          }
        }

        // 3. Refund reserved WhatsApp credit on failed delivery using exact msg_id or resolved campaign msg_id
        if (newStatus === "failed") {
          const candidateRefundIds = Array.from(
            new Set([opts.msgId, opts.campaignId, opts.waid, ...matchedMsgIds].filter(Boolean).map(String))
          );
          refundLoop: for (const candidateTenant of matchedTenantIds) {
            for (const candidateId of candidateRefundIds) {
              const refunded = await refundWhatsAppCreditByMsgId(
                sql,
                candidateTenant,
                candidateId,
                opts.errorReason || "Gateway reported delivery failure"
              );
              if (refunded) break refundLoop;
            }
          }
        }

        console.log(`[WhatsApp Webhook] DLR processed successfully → ${newStatus}`);
      } catch (e) {
        console.error("[WhatsApp Webhook] Error updating DLR:", e);
      }
    };

    // 1. Fonada Test Webhook Ping
    if (
      payload._test === true ||
      payload.test === true ||
      String(payload.event_type || payload.event || payload.type || "").toLowerCase().includes("test")
    ) {
      console.log("[WhatsApp Webhook] Fonada test webhook ping received and verified successfully!");
      return NextResponse.json({
        success: true,
        test: true,
        message: "Hanva WABA webhook connection active and verified",
      });
    }

    // 2. Meta Cloud API native format
    if (payload.object === "whatsapp_business_account" && Array.isArray(payload.entry)) {
      for (const entry of payload.entry) {
        for (const change of entry.changes || []) {
          const val = change.value || {};

          // Messages (Inbound)
          if (Array.isArray(val.messages)) {
            for (const msg of val.messages) {
              const phone = msg.from;
              let content = "";
              let msgType = msg.type || "text";

              if (msg.type === "text") {
                content = msg.text?.body || "";
              } else if (msg.type === "image") {
                const imgLink = msg.image?.link || msg.image?.url;
                const imgCaption = msg.image?.caption;
                content = imgLink ? (imgCaption ? `${imgLink}\n${imgCaption}` : imgLink) : (imgCaption ? `📷 ${imgCaption}` : "📷 Photo");
              } else if (msg.type === "document") {
                const docLink = msg.document?.link || msg.document?.url;
                const docFilename = msg.document?.filename || "document.pdf";
                const docCaption = msg.document?.caption || "";
                content = docLink ? `${docLink}\n[${docFilename}] ${docCaption}`.trim() : `📄 ${docFilename}`;
              } else if (msg.type === "interactive") {
                content = msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title || "Button Clicked";
              } else if (msg.type === "button") {
                content = msg.button?.text || msg.button?.payload || "Button Clicked";
              } else {
                content = `[${msg.type}]`;
              }

              if (phone) {
                await processInbound({
                  phone,
                  msgType,
                  content,
                  msgId: msg.id,
                  rawMsg: msg,
                });
              }
            }
          }

          // Statuses (DLR)
          if (Array.isArray(val.statuses)) {
            for (const st of val.statuses) {
              if (st.id || st.recipient_id) {
                const errObj = Array.isArray(st.errors) ? st.errors[0] : null;
                const errorReason = errObj?.error_data?.details || errObj?.message || errObj?.title || undefined;
                await updateDLR(st.status, {
                  msgId: st.id,
                  campaignId: st.campaign_id || val.campaign_id,
                  recipientPhone: st.recipient_id,
                  errorReason,
                });
              }
            }
          }
        }
      }
      return NextResponse.json({ success: true });
    }

    // 3. Fonada AI Modern Payload Wrapper (event_type, data, customer_data)
    const eventType = String(payload.event_type || payload.event || type || "").toLowerCase();
    const dataObj = typeof payload.data === "object" && payload.data !== null ? payload.data : {};
    const customerObj = typeof payload.customer_data === "object" && payload.customer_data !== null ? payload.customer_data : {};

    // Extract phone from customer_data, data, or top-level payload
    const phone = (
      customerObj.phone ||
      customerObj.phone_number ||
      customerObj.mobile ||
      customerObj.wa_id ||
      dataObj.from ||
      dataObj.phone ||
      dataObj.sender ||
      dataObj.mobile ||
      payload.from ||
      payload.phone ||
      payload.sender ||
      payload.mobile
    )?.toString();

    // Extract message content
    let content =
      dataObj.text?.body ||
      dataObj.text ||
      dataObj.message ||
      dataObj.msg ||
      dataObj.body ||
      dataObj.content ||
      payload.msg ||
      payload.message ||
      payload.text ||
      payload.content ||
      "";

    if (dataObj.msgType === "IMAGE" || dataObj.type === "image") {
      const imgLink =
        dataObj.image?.link ||
        dataObj.image?.url ||
        dataObj.imageUrl ||
        dataObj.image_url ||
        dataObj.media_url ||
        dataObj.mediaUrl ||
        dataObj.link ||
        dataObj.url ||
        dataObj.file_url ||
        payload.imageUrl ||
        payload.url;
      const imgCaption = dataObj.image?.caption || dataObj.caption || "";
      content = imgLink ? (imgCaption ? `${imgLink}\n${imgCaption}` : imgLink) : (imgCaption ? `📷 ${imgCaption}` : "📷 Photo");
    }
    if (dataObj.msgType === "VIDEO" || dataObj.type === "video") content = dataObj.videoUrl || dataObj.url || "🎥 Video";
    if (dataObj.msgType === "DOCUMENT" || dataObj.type === "document") {
      const docLink =
        dataObj.document?.link ||
        dataObj.document?.url ||
        dataObj.documentUrl ||
        dataObj.document_url ||
        dataObj.file_url ||
        dataObj.media_url ||
        dataObj.link ||
        dataObj.url;
      const docFilename = dataObj.document?.filename || dataObj.filename || "document.pdf";
      const docCaption = dataObj.document?.caption || dataObj.caption || "";
      content = docLink ? `${docLink}\n[${docFilename}] ${docCaption}`.trim() : `📄 ${docFilename}`;
    }
    if (dataObj.msgType === "AUDIO" || dataObj.type === "audio") content = dataObj.audioUrl || dataObj.url || "🎵 Audio";

    const msgId = dataObj.id || dataObj.msgId || dataObj.msg_id || dataObj.message_id || payload.msgId || payload.id;
    const msgType = dataObj.msgType || dataObj.type || payload.msgType || payload.type || "text";

    // Non-chat metadata webhooks (template approvals/quality/category & link clicks) must not enter DLR or inbound chat logs
    const isNonChatWebhookEvent =
      eventType === "clicked" ||
      eventType === "link_clicked" ||
      eventType === "template_status" ||
      eventType.includes("template_");

    if (isNonChatWebhookEvent) {
      return NextResponse.json({ success: true, processed: eventType || "event_logged" });
    }

    // Inbound message detection (including interactive buttons)
    const hasButton = Boolean(
      eventType === "button_clicked" ||
      dataObj.interactive ||
      dataObj.button_reply ||
      dataObj.button ||
      payload.interactive ||
      payload.button_reply ||
      payload.button ||
      msgType === "interactive" ||
      msgType === "button"
    );

    // Status / Delivery Report detection MUST take precedence over URL query ?type=mo when explicit status fields are present
    const explicitDlrStatus = String(
      dataObj.status ||
      payload.status ||
      dataObj.dlr_status ||
      payload.dlr_status ||
      dataObj.message_status ||
      payload.message_status ||
      dataObj.delivery_status ||
      payload.delivery_status ||
      ""
    ).trim();
    const isExplicitInboundSignal =
      eventType === "messages" ||
      eventType.includes("inbound") ||
      eventType.includes("receive") ||
      eventType.includes("incoming") ||
      type === "inbound" ||
      payload.direction === "INBOUND" ||
      /^(received|inbound|incoming)$/i.test(explicitDlrStatus);

    const isStatusUpdate =
      !isExplicitInboundSignal &&
      !hasButton &&
      (
        Boolean(explicitDlrStatus) ||
        eventType === "sent" ||
        eventType === "message_sent" ||
        eventType.includes("status") ||
        eventType.includes("dlr") ||
        eventType.includes("deliver") ||
        eventType.includes("read") ||
        eventType.includes("fail") ||
        eventType.includes("reject") ||
        eventType.includes("undeliver") ||
        type === "dlr"
      );

    if (isStatusUpdate) {
      const statusValue = explicitDlrStatus || eventType;
      const waid = dataObj.waid || dataObj.id || payload.waid;
      const dlrMsgId = dataObj.id || dataObj.msgId || dataObj.msg_id || dataObj.message_id || payload.msgId || payload.id;
      const campaignId = dataObj.campaign_id || payload.campaign_id || payload.metadata?.campaign_id || dataObj.metadata?.campaign_id;
      const recipientPhone =
        dataObj.recipient_id ||
        dataObj.to ||
        payload.recipient_id ||
        payload.to ||
        customerObj.phone ||
        customerObj.phone_number ||
        customerObj.mobile ||
        customerObj.wa_id ||
        dataObj.msisdn ||
        payload.msisdn ||
        phone;
      const correlationId = customerObj.correlation_id || payload.correlation_id;
      const errorReason =
        dataObj.error_message ||
        dataObj.error_reason ||
        dataObj.failure_reason ||
        dataObj.error ||
        dataObj.reason ||
        payload.error_message ||
        payload.error ||
        payload.reason;

      await updateDLR(statusValue, {
        msgId: dlrMsgId,
        waid,
        campaignId,
        recipientPhone,
        correlationId,
        errorReason: errorReason ? String(errorReason) : undefined,
      });

      return NextResponse.json({ success: true, processed: "dlr" });
    }

    const isInbound =
      eventType.includes("inbound") ||
      eventType.includes("receive") ||
      eventType.includes("incoming") ||
      eventType.includes("message") ||
      type === "mo" ||
      payload.direction === "INBOUND" ||
      hasButton ||
      (phone && !explicitDlrStatus);

    if (isInbound && phone && (content || hasButton || msgType !== "text")) {
      await processInbound({
        phone,
        msgType,
        content,
        msgId,
        rawMsg: { ...payload, ...dataObj },
      });
      return NextResponse.json({ success: true, processed: "inbound" });
    }

    return NextResponse.json({ success: true, note: "Webhook received" });
  } catch (error) {
    console.error("[WhatsApp Webhook] Fatal Error:", error);
    return NextResponse.json({ success: false, error: "Internal Server Error" }, { status: 500 });
  }
}
