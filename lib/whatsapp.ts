import { sql as baseSql } from "@/lib/db";
import { getTenantWhatsAppConfig, DEFAULT_HANVA_WABA_NUMBER } from "@/lib/whatsapp-automations";
import { FONADA_AI_DEFAULT_TOKEN, sendFonadaCampaign, sendFonadaDirectMessage, resolveFonadaAccountIdByWaba, getCachedFonadaTemplates, buildNewSaleReceiptAudienceRow } from "@/lib/fonada-ai";
import {
  reserveWhatsAppCredit,
  refundWhatsAppCredit,
  finalizeWhatsAppCreditMsgId,
  resolveMetaTemplateBillingCategory,
} from "@/lib/whatsapp-credits";

export { DEFAULT_HANVA_WABA_NUMBER };

export interface WhatsAppInvoiceData {
  bookingNumber: string;
  customerName: string;
  amount: number;
  pdfUrl?: string; // If we generate a PDF
  shareToken?: string; // The token for the public invoice view
  serviceNames?: string;
  paymentMethod?: string;
}

export async function sendViaHanvaOldApi(creds: any, phone: string, text: string) {
  const apiUrl = "https://waba.fonada.com/api/SendMsgOld";
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";

  const formData = new FormData();
  formData.append("userid", creds.userid || "");
  formData.append("password", creds.password || "");
  
  let safePhone = String(phone).replace(/[^0-9]/g, '');
  if (safePhone.startsWith('0') && safePhone.length === 11) {
    safePhone = safePhone.slice(1);
  }
  if (safePhone.length === 10) safePhone = `91${safePhone}`;

  const officialHanvaTen = "7965373459";
  const rawConfigWaba = String(creds.wabaNumber || DEFAULT_HANVA_WABA_NUMBER).trim();
  const rawDigits = rawConfigWaba.replace(/[^0-9]/g, '');
  const tenDigits = rawDigits.length >= 10 ? rawDigits.slice(-10) : officialHanvaTen;

  // Always prioritize the tenant's configured WABA mobile number first
  const candidateWabas = [
    `91${tenDigits}`,
    tenDigits,
    `+91${tenDigits}`,
    `0${tenDigits}`,
    rawConfigWaba,
    ...(tenDigits === officialHanvaTen ? [
      `+91 79 6537 3459`,
      `91 79 6537 3459`,
      `079 6537 3459`,
    ] : []),
  ].filter((v, i, a) => Boolean(v) && !v.includes("78543347642") && a.indexOf(v) === i);

  let lastError: any = null;

  for (const testWaba of candidateWabas) {
    const formData = new FormData();
    formData.append("userid", creds.userid || "");
    formData.append("password", creds.password || "");
    formData.append("wabaNumber", testWaba);
    formData.append("mobile", safePhone); 
    formData.append("msg", text);
    formData.append("msgType", "text");
    formData.append("sendMethod", "quick");
    formData.append("output", "json");
    formData.append("check_duplicate", "false");

    try {
      const res = await fetch(apiUrl, { method: "POST", body: formData, signal: AbortSignal.timeout(12000) });
      const rawText = await res.text();
      let data: any = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        data = { status: false, error: rawText?.slice(0, 180) || `HTTP ${res.status}` };
      }

      if (!res.ok || data.status === "error" || data.error || data.status === false) {
        lastError = new Error(data.message || data.error || "Hanva API Error");
        const lowerErr = String(data.error || data.message || "").toLowerCase();
        if (lowerErr.includes("wabanumber") || lowerErr.includes("waba number")) {
          console.warn(`[Fonada API] wabaNumber "${testWaba}" rejected as incorrect. Trying next candidate...`);
          continue;
        }
        throw lastError;
      }



      return { safePhone, msgId: data.msgId || null, wabaNumber: testWaba };
    } catch (err: any) {
      lastError = err;
      if (String(err.message).toLowerCase().includes("wabanumber")) {
        continue;
      }
      throw err;
    }
  }

  throw lastError || new Error("Failed to send message via Fonada");
}

export async function sendWhatsAppInvoice(tenantId: string, phone: string, data: WhatsAppInvoiceData, sqlClient?: any) {
  const sql = sqlClient || baseSql;
  try {
    const config = await getTenantWhatsAppConfig(sql, tenantId);
    
    if (!config?.enabled) {
      console.log(`[WhatsApp Service] Integration disabled for tenant ${tenantId}`);
      return { success: false, reason: "disabled" };
    }

    const { userid, password, wabaNumber } = config;
    const hasCloudWaba = Boolean(FONADA_AI_DEFAULT_TOKEN && (config.fonadaAccountId || config.wabaId || wabaNumber));
    const hasLegacyCreds = Boolean(userid && password && wabaNumber);
    if (!hasCloudWaba && !hasLegacyCreds) {
      console.log(`[WhatsApp Service] Missing credentials for tenant ${tenantId}`);
      return { success: false, reason: "missing_credentials", error: "Missing WhatsApp Cloud API token or gateway credentials" };
    }

    const currency = config.currency || "₹";
    const salonName = config.salonName || "Hanva Salon";
    const invoiceUrl = `https://biz.hanva.in/inv/${data.shareToken || data.bookingNumber}`;
    const textMessage = `Hello *${data.customerName}*! ✨\n\nThank you for visiting *${salonName}*! Your invoice for Booking *#${data.bookingNumber}* amounting to *${currency}${data.amount}* is ready.\n\n🧾 *View & Download Digital Receipt:*\n${invoiceUrl}\n\nWe look forward to seeing you again soon! 🌸`;

    console.log(`[WhatsApp Service] Sending Invoice to ${phone} via Fonada/Meta Template`);
    
    let safePhone = phone.replace(/[^0-9]/g, "");
    const tenDigit = safePhone.slice(-10);
    let msgId: string | null = null;
    let dispatchedViaFonada = false;
    let legacyDelivered = false;
    let sendError: string | null = null;

    const fonadaAccountId = await resolveFonadaAccountIdByWaba(config);
    const invCategory = await resolveMetaTemplateBillingCategory({
      accountId: fonadaAccountId,
      templateName: "new_sale_receipt",
      eventType: "invoice_receipt",
      isTemplateMessage: true,
    });

    const creditRes = await reserveWhatsAppCredit({
      sql,
      tenantId,
      category: invCategory,
      templateName: "new_sale_receipt",
      triggerSource: "invoice_receipt",
      recipientPhone: `91${tenDigit}`,
    });

    if (!creditRes.ok) {
      return { success: false, reason: "insufficient_credits", error: creditRes.message };
    }

    try {
      if (fonadaAccountId) {
        const cachedTemplates = await Promise.race([
          getCachedFonadaTemplates(fonadaAccountId).catch(() => []),
          new Promise<any[]>((resolve) => setTimeout(() => resolve([]), 1500)),
        ]);
        for (const tplName of ["new_sale_receipt", "invoice_receipt"]) {
          const tplMeta = cachedTemplates.find(
            (t: any) => String(t?.template_name || t?.name || "").toLowerCase() === tplName
          );
          const row = tplName === "new_sale_receipt"
            ? buildNewSaleReceiptAudienceRow({
                phone: `91${tenDigit}`,
                customerName: data.customerName || "Valued Guest",
                businessName: salonName,
                invoiceNumber: data.bookingNumber,
                serviceNames: data.serviceNames || "Salon Services",
                paymentMethod: data.paymentMethod,
                totalAmount: data.amount,
                shareToken: data.shareToken,
                invoiceUrl,
                templateComponents: Array.isArray(tplMeta?.components) ? tplMeta.components : null,
              })
            : {
                phone: `91${tenDigit}`,
                Phone: `91${tenDigit}`,
                BODY_1: data.customerName || "Valued Guest",
                BODY_2: salonName,
                BODY_3: String(data.amount || 0),
                BODY_4: invoiceUrl,
              };
          const campaignRes = await sendFonadaCampaign({
            campaign_name: `inv_${tenDigit}_${Date.now()}`,
            template_name: tplName,
            account_id: fonadaAccountId,
            check_duplicate: false,
            metadata: {
              tenant_id: tenantId,
              event_type: "invoice_receipt",
            },
            audience_rows: [row],
          });

          if (campaignRes.success) {
            dispatchedViaFonada = true;
            safePhone = `91${tenDigit}`;
            msgId = campaignRes.campaign_id || `camp_${Date.now()}`;
            console.log(`[WhatsApp Service] Successfully sent invoice template "${tplName}" via Fonada campaign ${msgId} (account: ${fonadaAccountId})`);
            break;
          }
          if (!String(campaignRes.error || "").toLowerCase().includes("no template found")) {
            break;
          }
        }
      } else {
        console.log(`[WhatsApp Service] Custom WABA ${wabaNumber} not in Fonada AI; dispatching invoice via SendMsgOld.`);
      }
    } catch (fonadaErr) {
      console.warn("[WhatsApp Service] Fonada invoice campaign error:", fonadaErr);
    }

    if (!dispatchedViaFonada) {
      if (userid && password) {
        try {
          const res = await sendViaHanvaOldApi(config, phone, textMessage);
          safePhone = res.safePhone;
          msgId = res.msgId;
          legacyDelivered = true;
        } catch (oldErr: any) {
          sendError = oldErr?.message || "Legacy API send failed";
          console.warn("[WhatsApp Service] Legacy API send failed:", sendError);
        }
      } else {
        sendError = sendError || (!FONADA_AI_DEFAULT_TOKEN ? "FONADA_AI_API_TOKEN is missing on server and no legacy gateway credentials exist" : "Failed to dispatch invoice WhatsApp");
      }
    }

    const invoiceDelivered = dispatchedViaFonada || legacyDelivered;
    if (invoiceDelivered) {
      await finalizeWhatsAppCreditMsgId(sql, creditRes.transactionId, msgId);
    } else {
      await refundWhatsAppCredit({
        sql,
        tenantId,
        transactionId: creditRes.transactionId,
        reason: sendError || "Invoice dispatch failed",
      });
    }

    // Save to db
    try {
      const customer = await sql`
        SELECT id FROM customers 
        WHERE (phone_number = ${phone} OR phone_number = ${"+" + phone} OR phone_number LIKE ${'%' + safePhone.slice(-10)})
        AND tenant_id = ${tenantId}
        LIMIT 1
      `;
      
      const customerId = customer.length > 0 ? customer[0].id : null;
      const tenant = await sql`SELECT tenant_key FROM tenants WHERE id = ${tenantId} LIMIT 1`;
      const tenantKey = tenant.length > 0 ? tenant[0].tenant_key : null;
      
      await sql`
        INSERT INTO whatsapp_messages (
          tenant_id, tenant_key, customer_id, phone_number, message_type, 
          message_content, direction, status, msg_id, created_at
        ) VALUES (
          ${tenantId}, ${tenantKey}, ${customerId}, ${safePhone}, 'text', 
          ${textMessage}, 'outbound', ${invoiceDelivered ? 'sent' : 'failed'}, ${msgId}, NOW()
        )
      `;
    } catch (dbErr) {
      console.error("[WhatsApp Service] DB Insert failed:", dbErr);
    }

    if (!invoiceDelivered) {
      return { success: false, error: sendError || "Failed to deliver invoice WhatsApp" };
    }

    return { success: true, messageId: msgId };
  } catch (error: any) {
    console.error("[WhatsApp Service] Failed to send invoice WhatsApp:", error);
    return { success: false, error: error.message };
  }
}

export async function sendWhatsAppText(tenantId: string, customerPhone: string, text: string, sqlClient?: any, tenantKey?: string) {
  const sql = sqlClient || baseSql;
  try {
    const config = await getTenantWhatsAppConfig(sql, tenantId);
    
    const hasCloudWaba = Boolean(FONADA_AI_DEFAULT_TOKEN && (config?.fonadaAccountId || config?.wabaId || config?.wabaNumber));
    const hasLegacyCreds = Boolean(config?.userid && config?.password && config?.wabaNumber);
    if (!config?.enabled || (!hasCloudWaba && !hasLegacyCreds)) {
      throw new Error("WhatsApp Integration is disabled or gateway token/credentials are not configured.");
    }

    let safePhone = String(customerPhone).replace(/[^0-9]/g, "");
    const tenDigit = safePhone.slice(-10);
    safePhone = `91${tenDigit}`;
    let msgId: string | null = null;
    let dispatchedViaFonada = false;

    const normalCredit = await reserveWhatsAppCredit({
      sql,
      tenantId,
      category: "NORMAL",
      triggerSource: "chat_text",
      recipientPhone: safePhone,
      description: "Normal WhatsApp Message",
    });

    if (!normalCredit.ok) {
      return { success: false, error: normalCredit.message, errorCode: "INSUFFICIENT_CREDITS" };
    }

    let sendError: string | null = null;

    // 1. Dispatch via modern Fonada AI WhatsApp message sender (only if tenant's WABA matches a Fonada AI account)
    try {
      const fonadaAccountId = await resolveFonadaAccountIdByWaba(config);
      if (fonadaAccountId) {
        const fonadaRes = await sendFonadaDirectMessage({
          phone: customerPhone,
          text: text,
          accountId: fonadaAccountId,
        });

        if (fonadaRes.success) {
          dispatchedViaFonada = true;
          msgId = fonadaRes.messageId || `fonada_${Date.now()}`;
          console.log(`[WhatsApp Service] Dispatched live chat message via Fonada to ${safePhone} (msgId: ${msgId}, account: ${fonadaAccountId})`);
        } else {
          sendError = fonadaRes.error || null;
          console.warn(`[WhatsApp Service] Fonada direct sender error: ${fonadaRes.error}. Trying legacy fallback...`);
        }
      } else {
        console.log(`[WhatsApp Service] Custom WABA ${config.wabaNumber} not in Fonada AI; dispatching via SendMsgOld.`);
      }
    } catch (fonadaErr: any) {
      sendError = fonadaErr?.message || String(fonadaErr);
      console.warn("[WhatsApp Service] Fonada direct send failed:", fonadaErr);
    }

    // 2. Legacy fallback if needed (only if error is not a hard 24h window expiry or invalid phone)
    const isHardStop = sendError && (sendError.includes("131047") || sendError.includes("131026") || sendError.toLowerCase().includes("window"));
    if (!dispatchedViaFonada && !isHardStop) {
      if (config.userid && config.password) {
        try {
          const legacyRes = await sendViaHanvaOldApi(config, customerPhone, text);
          safePhone = legacyRes.safePhone;
          msgId = legacyRes.msgId;
          dispatchedViaFonada = true;
          sendError = null;
        } catch (oldErr: any) {
          sendError = oldErr?.message || sendError || "Legacy API send failed";
          console.warn("[WhatsApp Service] Legacy API send failed:", oldErr?.message || oldErr);
        }
      } else if (!sendError && !FONADA_AI_DEFAULT_TOKEN) {
        sendError = "Cloud WABA API token (FONADA_AI_API_TOKEN) is missing on server.";
      }
    }

    const messageStatus = dispatchedViaFonada ? 'sent' : 'failed';

    // Save to db
    try {
      const customer = await sql`
        SELECT id FROM customers 
        WHERE (phone_number = ${customerPhone} OR phone_number = ${"+" + customerPhone} OR phone_number LIKE ${'%' + safePhone.slice(-10)})
        AND tenant_id = ${tenantId}
        LIMIT 1
      `;
      
      const customerId = customer.length > 0 ? customer[0].id : null;

      // Use provided tenantKey or fall back to DB lookup
      let resolvedTenantKey = tenantKey;
      if (!resolvedTenantKey) {
        const tenantRow = await sql`SELECT tenant_key FROM tenants WHERE id = ${tenantId} LIMIT 1`;
        resolvedTenantKey = tenantRow.length > 0 ? tenantRow[0].tenant_key : null;
      }
      
      await sql`
        INSERT INTO whatsapp_messages (
          tenant_id, tenant_key, customer_id, phone_number, message_type, 
          message_content, direction, status, msg_id, created_at
        ) VALUES (
          ${tenantId}, ${resolvedTenantKey}, ${customerId}, ${safePhone}, 'text', 
          ${text}, 'outbound', ${messageStatus}, ${msgId}, NOW()
        )
      `;
      console.log(`[WhatsApp] Saved outbound message for tenant ${tenantId} to ${safePhone} (status: ${messageStatus})`);
    } catch (dbErr) {
      console.error("[WhatsApp Service] DB Insert failed:", dbErr);
    }

    if (dispatchedViaFonada) {
      await finalizeWhatsAppCreditMsgId(sql, normalCredit.transactionId, msgId);
    } else {
      await refundWhatsAppCredit({
        sql,
        tenantId,
        transactionId: normalCredit.transactionId,
        reason: sendError || "Failed to deliver message",
      });
      return { success: false, error: sendError || "Failed to deliver message" };
    }

    return { success: true, messageId: msgId };
  } catch (error: any) {
    console.error("WA Text Send Error:", error);
    return { success: false, error: error.message };
  }
}

