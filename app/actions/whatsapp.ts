"use server"

import { sendWhatsAppText, sendViaHanvaOldApi } from "@/lib/whatsapp"
import {
  FONADA_AI_DEFAULT_TOKEN,
  sendFonadaCampaign,
  sendFonadaInteractiveMessage,
  sendFonadaImageMessage,
  sendFonadaDocumentMessage,
  resolveFonadaAccountIdByWaba,
  getCachedFonadaTemplates,
  listFonadaTemplates,
} from "@/lib/fonada-ai"
import { getTenantWhatsAppConfig } from "@/lib/whatsapp-automations"
import {
  reserveWhatsAppCredit,
  refundWhatsAppCredit,
  finalizeWhatsAppCreditMsgId,
  resolveMetaTemplateBillingCategory,
  getTenantWhatsAppWallet,
} from "@/lib/whatsapp-credits"
import type { FonadaAudienceRow } from "@/lib/fonada-ai"
import { withTenantAuth } from "@/lib/withTenantAuth"
import { getBusinessSettings } from "@/app/actions/settings"
import { getISTDateParts } from "@/lib/report-dates"
import { revalidatePath } from "next/cache"

export interface WhatsAppMessage {
  id: number
  customer_id?: number
  customer_name?: string
  phone_number: string
  message_type: string
  message_content: string
  direction: "inbound" | "outbound"
  status: "sent" | "delivered" | "read" | "failed"
  trigger_type?: string
  created_at: string
}

export interface WindowStatus {
  isWindowActive: boolean
  hoursRemaining: number
  minutesRemaining: number
  lastInboundAt?: string
}

export interface ChatConversation {
  phoneNumber: string
  customerId?: number
  customerName: string
  avatarInitial: string
  lastMessage: string
  lastMessageTime: string
  unreadCount: number
  lastStatus: string
  direction: "inbound" | "outbound"
}

export interface CustomerChatSidebarInfo {
  id: number
  full_name: string
  phone_number: string
  email?: string
  notes?: string
  whatsapp_opt_out?: boolean
  total_spent: number
  total_bookings: number
  loyalty_points: number
  wallet_balance: number
  windowStatus?: WindowStatus
  upcoming_bookings: {
    id: number
    booking_number: string
    service_name: string
    staff_name: string
    booking_date: string
    booking_time: string
    total_amount: number
    status: string
  }[]
  recent_invoices: {
    id: string
    invoice_number: string
    amount: number
    invoice_date: string
    share_token?: string
    coupon_code?: string
  }[]
}

async function ensureWhatsAppSchema(sql: any, tenantId: string) {
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS whatsapp_messages (
        id SERIAL PRIMARY KEY,
        tenant_id TEXT,
        customer_id INTEGER,
        phone_number VARCHAR(30) NOT NULL,
        message_type VARCHAR(50) DEFAULT 'text',
        message_content TEXT,
        direction VARCHAR(20) DEFAULT 'outbound',
        status VARCHAR(50) DEFAULT 'sent',
        msg_id VARCHAR(100),
        trigger_type VARCHAR(50),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      )
    `
    try {
      await sql`ALTER TABLE whatsapp_messages ADD COLUMN IF NOT EXISTS tenant_id TEXT`
      await sql`ALTER TABLE whatsapp_messages ADD COLUMN IF NOT EXISTS trigger_type VARCHAR(50)`
      await sql`ALTER TABLE whatsapp_messages ADD COLUMN IF NOT EXISTS msg_id VARCHAR(100)`
      await sql`ALTER TABLE whatsapp_messages DROP CONSTRAINT IF EXISTS whatsapp_messages_message_type_check`
    } catch {}
  } catch (e) {
    console.error("ensureWhatsAppSchema error:", e)
  }
}

let whatsappSchemaChecked = false
async function ensureSchemaOnce(sql: any, tenantId: string) {
  if (whatsappSchemaChecked) return
  await ensureWhatsAppSchema(sql, tenantId)
  whatsappSchemaChecked = true
}

export async function getWhatsAppTenantContext(): Promise<{ tenantId: string }> {
  return await withTenantAuth(async ({ tenantId }) => ({ tenantId: String(tenantId) }))
}

export async function markConversationAsRead(phoneNumber: string): Promise<{ success: boolean }> {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      const cleanPhone = String(phoneNumber || "").replace(/\D/g, "").slice(-10)
      if (!cleanPhone) return { success: false }
      await sql`
        UPDATE whatsapp_messages
        SET status = 'read'
        WHERE tenant_id = ${tenantId}
          AND direction = 'inbound'
          AND status != 'read'
          AND phone_number LIKE ${'%' + cleanPhone}
      `.catch(() => {})
      return { success: true }
    } catch {
      return { success: false }
    }
  })
}

export async function getWhatsAppMessages(phoneNumber?: string): Promise<WhatsAppMessage[]> {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      await ensureSchemaOnce(sql, tenantId)

      let messages: any[] = []
      if (phoneNumber) {
        const cleanPhone = phoneNumber.replace(/^\+/, "").replace(/\D/g, "").slice(-10)
        if (!cleanPhone) return []

        // Adopt only truly unowned orphan inbound messages (tenant_id IS NULL), never cross-tenant rows
        await sql`
          UPDATE whatsapp_messages
          SET tenant_id = ${tenantId}
          WHERE phone_number LIKE ${'%' + cleanPhone}
            AND direction = 'inbound'
            AND tenant_id IS NULL
        `.catch(() => {})

        // Mark inbound unread messages in this thread as read + sync earlier outbound read status cleanly within tenant
        await Promise.all([
          sql`
            UPDATE whatsapp_messages
            SET status = 'read'
            WHERE tenant_id = ${tenantId}
              AND phone_number LIKE ${'%' + cleanPhone}
              AND direction = 'inbound'
              AND status != 'read'
          `.catch(() => {}),
          sql`
            UPDATE whatsapp_messages
            SET status = 'read'
            WHERE tenant_id = ${tenantId}
              AND phone_number LIKE ${'%' + cleanPhone}
              AND direction = 'outbound'
              AND status != 'read'
              AND created_at <= (
                SELECT COALESCE(MAX(created_at), TO_TIMESTAMP(0))
                FROM whatsapp_messages
                WHERE tenant_id = ${tenantId}
                  AND phone_number LIKE ${'%' + cleanPhone}
                  AND direction = 'inbound'
              )
          `.catch(() => {}),
        ])

        messages = await sql`
          SELECT * FROM (
            SELECT
              w.*,
              w.created_at::timestamptz as created_at_tz,
              COALESCE(c.full_name, c.name, 'Customer') as customer_name
            FROM whatsapp_messages w
            LEFT JOIN LATERAL (
              SELECT full_name, name FROM customers
              WHERE tenant_id = ${tenantId}
                AND (id = w.customer_id OR phone_number LIKE ${'%' + cleanPhone})
              LIMIT 1
            ) c ON true
            WHERE w.tenant_id = ${tenantId}
              AND w.phone_number LIKE ${'%' + cleanPhone}
            ORDER BY w.created_at DESC, w.id DESC
            LIMIT 250
          ) recent
          ORDER BY created_at ASC, id ASC
        `
      } else {
        messages = await sql`
          SELECT
            w.*,
            w.created_at::timestamptz as created_at_tz,
            COALESCE(c.full_name, c.name, 'Customer') as customer_name
          FROM whatsapp_messages w
          LEFT JOIN LATERAL (
            SELECT full_name, name FROM customers
            WHERE tenant_id = ${tenantId}
              AND (id = w.customer_id OR phone_number = w.phone_number)
            LIMIT 1
          ) c ON true
          WHERE w.tenant_id = ${tenantId}
          ORDER BY w.created_at DESC, w.id DESC
          LIMIT 250
        `
        messages.reverse()
      }

      return messages.map((m: any) => ({
        id: Number(m.id),
        customer_id: m.customer_id ? Number(m.customer_id) : undefined,
        customer_name: m.customer_name || "Customer",
        phone_number: m.phone_number,
        message_type: m.message_type || "text",
        message_content: m.message_content || "",
        direction: m.direction || "outbound",
        status: m.status || "sent",
        trigger_type: m.trigger_type,
        created_at: (m.created_at_tz || m.created_at) ? new Date(m.created_at_tz || m.created_at).toISOString() : new Date().toISOString(),
      }))
    } catch (error) {
      console.error("Error fetching WhatsApp messages:", error)
      return []
    }
  })
}

export async function getChatConversations(searchQuery?: string): Promise<ChatConversation[]> {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      await ensureSchemaOnce(sql, tenantId)

      const rows: any[] = await sql`
        WITH normalized AS (
          SELECT
            w.*,
            w.created_at::timestamptz as created_at_tz,
            COALESCE(NULLIF(RIGHT(REGEXP_REPLACE(COALESCE(w.phone_number, ''), '[^0-9]', '', 'g'), 10), ''), w.phone_number) as phone_key
          FROM whatsapp_messages w
          WHERE w.tenant_id = ${tenantId}
        ),
        latest AS (
          SELECT DISTINCT ON (phone_key)
            phone_key,
            phone_number,
            customer_id,
            message_content,
            created_at,
            created_at_tz,
            status,
            direction
          FROM normalized
          ORDER BY phone_key, created_at_tz DESC, id DESC
        ),
        unread_counts AS (
          SELECT
            phone_key,
            COUNT(*) FILTER (WHERE direction = 'inbound' AND status != 'read')::int as unread_count
          FROM normalized
          GROUP BY phone_key
        )
        SELECT
          l.phone_number,
          l.customer_id,
          l.message_content,
          l.created_at_tz as created_at,
          l.status,
          l.direction,
          COALESCE(u.unread_count, 0) as unread_count,
          c.full_name as customer_name,
          c.name as alt_customer_name
        FROM latest l
        LEFT JOIN unread_counts u ON u.phone_key = l.phone_key
        LEFT JOIN LATERAL (
          SELECT full_name, name FROM customers
          WHERE tenant_id = ${tenantId}
            AND (id = l.customer_id OR RIGHT(REGEXP_REPLACE(COALESCE(phone_number, ''), '[^0-9]', '', 'g'), 10) = l.phone_key)
          LIMIT 1
        ) c ON true
        ORDER BY l.created_at DESC
        LIMIT 120
      `

      let convos: ChatConversation[] = rows.map((r: any) => {
        const name = r.customer_name || r.alt_customer_name || r.phone_number || "Customer"
        return {
          phoneNumber: String(r.phone_number || ""),
          customerId: r.customer_id ? Number(r.customer_id) : undefined,
          customerName: name,
          avatarInitial: name.replace(/[^a-zA-Z]/g, "").charAt(0).toUpperCase() || "C",
          lastMessage: String(r.message_content || ""),
          lastMessageTime: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
          unreadCount: Number(r.unread_count) || 0,
          lastStatus: String(r.status || "sent"),
          direction: (r.direction || "outbound") as "inbound" | "outbound",
        }
      })

      if (searchQuery && searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim()
        convos = convos.filter(
          (c) =>
            c.customerName.toLowerCase().includes(q) ||
            c.phoneNumber.includes(q) ||
            c.lastMessage.toLowerCase().includes(q),
        )
      }

      return convos
    } catch (error) {
      console.error("getChatConversations error:", error)
      return []
    }
  })
}

export async function sendWhatsAppMessage(data: {
  phoneNumber: string
  message: string
  messageType?: string
  customerId?: number
  triggerType?: string
}) {
  return await withTenantAuth(async ({ sql, tenantId, tenantKey }) => {
    try {
      if (!data.phoneNumber || !data.message.trim()) {
        return { success: false, message: "Phone number and message are required" }
      }

      const result = await sendWhatsAppText(tenantId, data.phoneNumber, data.message.trim(), sql, tenantKey)

      if (data.triggerType) {
        try {
          await sql`
            UPDATE whatsapp_messages 
            SET trigger_type = ${data.triggerType}
            WHERE tenant_id = ${tenantId} AND phone_number LIKE ${'%' + data.phoneNumber.slice(-10)}
            ORDER BY created_at DESC 
            LIMIT 1
          `
        } catch {}
      }

      if (!result.success) {
        const err = String(result.error || "").toLowerCase()
        if (err.includes("131047") || err.includes("window")) {
          return {
            success: false,
            message: "The 24-hour customer window has expired. Please send an approved template below to re-open the conversation.",
            errorCode: "131047",
          }
        }
        if ((result as any).errorCode === "INSUFFICIENT_CREDITS" || err.includes("insufficient whatsapp credits")) {
          return {
            success: false,
            message: result.error || "Insufficient WhatsApp credits. Please top up your wallet.",
            errorCode: "INSUFFICIENT_CREDITS",
          }
        }
        if (err.includes("131026")) {
          return {
            success: false,
            message: "This phone number is not available on WhatsApp.",
            errorCode: "131026",
          }
        }
        return {
          success: false,
          message: result.error || "Failed to send message",
        }
      }

      return {
        success: result.success,
        message: result.success ? "WhatsApp message delivered successfully!" : (result.error || "Failed to send message"),
      }
    } catch (error: any) {
      console.error("Error sending WhatsApp message:", error)
      const err = String(error?.message || error || "").toLowerCase()
      if (err.includes("131047") || err.includes("window")) {
        return {
          success: false,
          message: "The 24-hour customer window has expired. Please send an approved template below to re-open the conversation.",
          errorCode: "131047",
        }
      }
      if (err.includes("131026")) {
        return {
          success: false,
          message: "This phone number is not available on WhatsApp.",
          errorCode: "131026",
        }
      }
      return { success: false, message: error.message || "Failed to send message" }
    }
  })
}

export async function testWhatsAppConnection(creds?: {
  userid?: string
  password?: string
  wabaNumber?: string
  wabaId?: string
  fonadaAccountId?: string
}) {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      const waConfig = await getTenantWhatsAppConfig(sql, tenantId)
      const testCreds = {
        userid: creds?.userid || waConfig.userid,
        password: creds?.password || waConfig.password,
        wabaNumber: creds?.wabaNumber ?? waConfig.wabaNumber,
        wabaId: creds?.wabaId ?? waConfig.wabaId,
        fonadaAccountId: creds?.fonadaAccountId ?? waConfig.fonadaAccountId,
      }

      if (!testCreds.wabaNumber && !testCreds.wabaId && !testCreds.fonadaAccountId) {
        return {
          success: false,
          status: "missing_credentials",
          message: "Please enter your WABA Number, Meta WABA ID, or Messaging Account ID.",
        }
      }

      const cleanWaba = String(testCreds.wabaNumber || "").replace(/[^0-9]/g, "")
      if (testCreds.wabaNumber && cleanWaba.length < 10) {
        return {
          success: false,
          status: "invalid_waba",
          message: "Invalid WABA number format. Must include country code (e.g. 919876543210).",
        }
      }

      const resolvedAccountId = await resolveFonadaAccountIdByWaba({
        wabaNumber: cleanWaba,
        wabaId: testCreds.wabaId,
        fonadaAccountId: testCreds.fonadaAccountId,
      })

      const wallet = await getTenantWhatsAppWallet(sql, tenantId).catch(() => null)
      const hasCloudToken = Boolean(FONADA_AI_DEFAULT_TOKEN)
      const hasLegacyCreds = Boolean(testCreds.userid && testCreds.password)

      if (resolvedAccountId) {
        if (!hasCloudToken && !hasLegacyCreds) {
          return {
            success: false,
            status: "missing_gateway_auth",
            message: "Cloud WABA API token (FONADA_AI_API_TOKEN) and legacy gateway credentials are both missing on server.",
          }
        }
        let templateFetchError: string | null = null
        const templates = hasCloudToken
          ? await getCachedFonadaTemplates(resolvedAccountId).catch((e: any) => {
              templateFetchError = e?.message || "Failed to fetch templates"
              return []
            })
          : []
        if (hasCloudToken && templates.length === 0 && !templateFetchError) {
          const rawCheck: any = await listFonadaTemplates(resolvedAccountId).catch(() => null)
          const rawErr =
            rawCheck?.error ||
            rawCheck?.raw?.postData?.error ||
            rawCheck?.raw?.postData?.message ||
            rawCheck?.raw?.getData?.error ||
            rawCheck?.raw?.getData?.message ||
            rawCheck?.raw?.syncData?.error
          if (rawErr && typeof rawErr === "string" && !rawErr.toLowerCase().includes("no template")) {
            templateFetchError = rawErr
          }
        }
        const approvedCount = templates.filter((t: any) => String(t?.status || "").toUpperCase() === "APPROVED").length
        const walletInfo = wallet ? ` Wallet: ₹${wallet.balance.toFixed(2)}.` : ""
        if (!hasCloudToken && hasLegacyCreds) {
          return {
            success: true,
            status: "legacy_ready",
            message: `FONADA_AI_API_TOKEN not set; using Legacy WABA Gateway.${walletInfo}`,
            gateway: "Legacy WABA Gateway",
            wabaNumber: cleanWaba,
            accountId: resolvedAccountId,
            approvedTemplatesCount: approvedCount,
          }
        }
        if (templateFetchError) {
          return {
            success: false,
            status: "cloud_auth_error",
            message: `Cloud WABA check failed (${templateFetchError}).${hasLegacyCreds ? " Legacy fallback is available." : ""}${walletInfo}`,
          }
        }
        return {
          success: true,
          status: "connected",
          message: `Connected to Hanva WABA (${resolvedAccountId.slice(0, 8)}...) — ${approvedCount} approved Meta template(s) synced.${walletInfo}`,
          gateway: "Hanva WABA Cloud API",
          wabaNumber: cleanWaba,
          accountId: resolvedAccountId,
          approvedTemplatesCount: approvedCount,
        }
      }

      if (!testCreds.userid || !testCreds.password) {
        return {
          success: false,
          status: "unlinked_waba",
          message: "WABA number/ID is not linked on the Cloud WABA gateway and fallback credentials are missing.",
        }
      }

      return {
        success: true,
        status: "legacy_ready",
        message: "WABA saved in legacy gateway mode (not linked on Cloud WABA template gateway).",
        gateway: "Legacy WABA Gateway",
        wabaNumber: cleanWaba,
      }
    } catch (error: any) {
      return {
        success: false,
        status: "error",
        message: error.message || "Could not connect to WhatsApp Gateway",
      }
    }
  })
}

async function computeWindowStatus(sql: any, phoneNumber: string, tenantId: string): Promise<WindowStatus> {
  try {
    if (!phoneNumber) {
      return { isWindowActive: false, hoursRemaining: 0, minutesRemaining: 0 }
    }
    const cleanPhone = phoneNumber.replace(/[^0-9]/g, "").slice(-10)
    if (!cleanPhone) {
      return { isWindowActive: false, hoursRemaining: 0, minutesRemaining: 0 }
    }

    const rows = await sql`
      SELECT created_at::timestamptz as created_at
      FROM whatsapp_messages 
      WHERE tenant_id = ${tenantId}
        AND phone_number LIKE ${'%' + cleanPhone} 
        AND direction = 'inbound' 
      ORDER BY created_at DESC 
      LIMIT 1
    `

    if (rows.length > 0 && rows[0].created_at) {
      const rawTime = rows[0].created_at
      const inboundTime = rawTime instanceof Date ? rawTime.getTime() : new Date(rawTime).getTime()
      const elapsedMin = (Date.now() - inboundTime) / 60000

      if (elapsedMin < 24 * 60) {
        const safeElapsed = Math.max(0, elapsedMin)
        const remainingMin = 24 * 60 - safeElapsed
        return {
          isWindowActive: true,
          hoursRemaining: Math.floor(remainingMin / 60),
          minutesRemaining: Math.floor(remainingMin % 60),
          lastInboundAt: new Date(inboundTime).toISOString(),
        }
      } else {
        return {
          isWindowActive: false,
          hoursRemaining: 0,
          minutesRemaining: 0,
          lastInboundAt: new Date(inboundTime).toISOString(),
        }
      }
    }

    return { isWindowActive: false, hoursRemaining: 0, minutesRemaining: 0 }
  } catch (error) {
    console.error("computeWindowStatus error:", error)
    return { isWindowActive: false, hoursRemaining: 0, minutesRemaining: 0 }
  }
}

export async function getWindowStatus(phoneNumber: string): Promise<WindowStatus> {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    return await computeWindowStatus(sql, phoneNumber, tenantId)
  })
}

export async function getCustomerChatSidebarData(phoneNumber: string): Promise<CustomerChatSidebarInfo | null> {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      const cleanPhone = phoneNumber.replace(/^\+/, "").slice(-10)

      // 1. Fetch customer details
      const customerRows = await sql`
        SELECT 
          c.*,
          COUNT(DISTINCT b.id) as total_bookings_count,
          COALESCE(SUM(CASE WHEN b.status IN ('completed', 'confirmed') THEN b.total_amount ELSE 0 END), 0) as total_spent_amount
        FROM customers c
        LEFT JOIN bookings b ON c.id = b.customer_id AND b.tenant_id = ${tenantId}
        WHERE c.tenant_id = ${tenantId} 
        AND c.phone_number LIKE ${'%' + cleanPhone}
        GROUP BY c.id
        LIMIT 1
      `

      let customer: any = customerRows.length > 0 ? customerRows[0] : null
      const windowStatus = await computeWindowStatus(sql, phoneNumber, tenantId)

      if (!customer) {
        // Fallback placeholder profile for display
        return {
          id: 0,
          full_name: "Customer (" + phoneNumber + ")",
          phone_number: phoneNumber,
          whatsapp_opt_out: false,
          total_spent: 0,
          total_bookings: 0,
          loyalty_points: 0,
          wallet_balance: 0,
          windowStatus,
          upcoming_bookings: [],
          recent_invoices: [],
        }
      }

      const customerId = Number(customer.id)

      // 2. Fetch loyalty points if available (respecting expiration and FIFO)
      let loyaltyPoints = 0
      try {
        const { getCustomerLoyalty } = await import("@/app/actions/loyalty")
        const loyaltyInfo = (await getCustomerLoyalty(customerId, tenantId)) as any
        if (loyaltyInfo && loyaltyInfo.current_points != null) {
          loyaltyPoints = Number(loyaltyInfo.current_points)
        }
      } catch (loyaltyErr) {
        console.error("Error fetching loyalty points in WhatsApp sidebar:", loyaltyErr)
      }

      // 3. Fetch upcoming/recent bookings
      let upcomingBookings: any[] = []
      let bookingRows: any[] = []
      try {
        bookingRows = await sql`
          SELECT 
            b.id,
            b.booking_number,
            b.booking_date,
            b.booking_time,
            b.total_amount,
            b.status,
            COALESCE(st.name, 'Stylist') as staff_name,
            COALESCE(
              (
                SELECT s.name 
                FROM booking_services bs 
                JOIN services s ON bs.service_id = s.id 
                WHERE bs.booking_id = b.id 
                LIMIT 1
              ),
              b.notes,
              'Salon Service'
            ) as service_name
          FROM bookings b
          LEFT JOIN staff st ON b.staff_id = st.id
          WHERE (b.customer_id = ${customerId} OR b.customer_id IN (
            SELECT id FROM customers WHERE phone_number LIKE ${'%' + cleanPhone} AND tenant_id = ${tenantId}
          )) AND b.tenant_id = ${tenantId}
          ORDER BY b.booking_date DESC, b.booking_time DESC, b.id DESC
          LIMIT 5
        `
        upcomingBookings = bookingRows.map((b: any) => ({
          id: Number(b.id),
          booking_number: b.booking_number || `BKG-${b.id}`,
          service_name: b.service_name || "Salon Service",
          staff_name: b.staff_name || "Specialist",
          booking_date: b.booking_date ? new Date(b.booking_date).toLocaleDateString("en-IN", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Kolkata" }) : "Upcoming",
          booking_time: b.booking_time || "11:00 AM",
          total_amount: Number(b.total_amount) || 0,
          status: b.status || "confirmed",
        }))
      } catch (bkgErr) {
        console.error("Error fetching bookings in WhatsApp sidebar:", bkgErr)
      }

      // 4. Fetch recent invoices
      let recentInvoices: any[] = []
      try {
        const invoiceRows = await sql`
          SELECT 
            i.id,
            i.invoice_number,
            i.amount,
            i.invoice_date,
            i.share_token,
            i.booking_id
          FROM invoices i
          WHERE (i.customer_id = ${customerId} OR i.booking_id IN (
            SELECT id FROM bookings WHERE customer_id = ${customerId} AND tenant_id = ${tenantId}
          ) OR i.customer_id IN (
            SELECT id FROM customers WHERE phone_number LIKE ${'%' + cleanPhone} AND tenant_id = ${tenantId}
          )) AND i.tenant_id = ${tenantId}
          ORDER BY i.created_at DESC
          LIMIT 5
        `.catch(() => [])

        // If no invoices recorded in invoices table yet, check if customer has completed/confirmed bookings
        if (invoiceRows.length === 0 && bookingRows.length > 0) {
          const eligibleBooking = bookingRows.find((b: any) => b.status === "completed" || b.status === "confirmed") || bookingRows[0]
          if (eligibleBooking) {
            const invNum = eligibleBooking.booking_number || `BK${eligibleBooking.id}`
            const token = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6)

            try {
              const inserted = await sql`
                INSERT INTO invoices (
                  tenant_id, invoice_number, customer_id, booking_id, amount, subtotal,
                  payment_method, invoice_date, due_date, share_token, status, created_at, updated_at
                ) VALUES (
                  ${tenantId}, ${invNum}, ${customerId}, ${eligibleBooking.id},
                  ${Number(eligibleBooking.total_amount) || 0}, ${Number(eligibleBooking.total_amount) || 0},
                  'cash', ${eligibleBooking.booking_date || getISTDateParts().iso},
                  ${eligibleBooking.booking_date || getISTDateParts().iso},
                  ${token}, 'paid', NOW(), NOW()
                )
                ON CONFLICT (invoice_number) DO UPDATE SET share_token = COALESCE(invoices.share_token, EXCLUDED.share_token)
                RETURNING id, invoice_number, amount, invoice_date, share_token
              `.catch(() => [])

              if (inserted && inserted.length > 0) {
                invoiceRows.push(inserted[0])
              }
            } catch (syncErr) {
              console.error("Auto-sync invoice for completed booking error:", syncErr)
            }
          }
        }

        recentInvoices = await Promise.all(
          invoiceRows.map(async (inv: any) => {
            let token = inv.share_token
            if (!token) {
              token = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6)
              await sql`UPDATE invoices SET share_token = ${token} WHERE id = ${inv.id} AND tenant_id = ${tenantId}`.catch(() => {})
            }
            return {
              id: String(inv.id),
              invoice_number: inv.invoice_number || `INV-${inv.id}`,
              amount: Number(inv.amount) || 0,
              invoice_date: inv.invoice_date ? new Date(inv.invoice_date).toLocaleDateString("en-IN", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Kolkata" }) : "Recent",
              share_token: token,
              coupon_code: "",
            }
          })
        )
      } catch (invErr) {
        console.error("Error fetching invoices in WhatsApp sidebar:", invErr)
      }

      return {
        id: customerId,
        full_name: customer.full_name || customer.name || "Customer",
        phone_number: customer.phone_number || customer.phone || phoneNumber,
        email: customer.email || undefined,
        notes: customer.notes || undefined,
        whatsapp_opt_out: Boolean(customer.whatsapp_opt_out),
        total_spent: Number(customer.total_spent_amount || customer.total_spent) || (recentInvoices[0]?.amount || 0),
        total_bookings: Number(customer.total_bookings_count || customer.total_bookings) || (upcomingBookings.length || 0),
        loyalty_points: loyaltyPoints,
        wallet_balance: Math.round(loyaltyPoints * 0.5),
        windowStatus,
        upcoming_bookings: upcomingBookings,
        recent_invoices: recentInvoices,
      }
    } catch (error) {
      console.error("getCustomerChatSidebarData error:", error)
      return null
    }
  })
}

export async function sendInteractiveChatButtons(params: {
  phoneNumber: string
  bodyText: string
  buttons: { id: string; title: string }[]
  customerId?: number
}): Promise<{ success: boolean; message: string; errorCode?: string }> {
  return await withTenantAuth(async ({ sql, tenantId, tenantKey }) => {
    try {
      if (!params.phoneNumber || !params.bodyText?.trim() || !params.buttons?.length) {
        return { success: false, message: "Phone number, body text, and at least one button are required." }
      }

      const cleanDigits = params.phoneNumber.replace(/[^0-9]/g, "")
      const tenDigit = cleanDigits.slice(-10)
      const safePhone = `91${tenDigit}`

      const waConfig = await getTenantWhatsAppConfig(sql, tenantId)
      const fonadaAccountId = await resolveFonadaAccountIdByWaba(waConfig)
      if (!fonadaAccountId) {
        return {
          success: false,
          message: `WABA number ${waConfig.wabaNumber} is not linked on Cloud WABA for interactive button messages.`,
        }
      }

      const btnCredit = await reserveWhatsAppCredit({
        sql,
        tenantId,
        category: "NORMAL",
        triggerSource: "chat_interactive",
        recipientPhone: safePhone,
        description: "Normal Message (Interactive Buttons)",
      })

      if (!btnCredit.ok) {
        return {
          success: false,
          message: btnCredit.message,
          errorCode: "INSUFFICIENT_CREDITS",
        }
      }

      const fonadaRes = await sendFonadaInteractiveMessage({
        phone: safePhone,
        bodyText: params.bodyText.trim(),
        buttons: params.buttons,
        accountId: fonadaAccountId,
      })

      if (fonadaRes.success) {
        await finalizeWhatsAppCreditMsgId(sql, btnCredit.transactionId, fonadaRes.messageId || null)
      } else {
        await refundWhatsAppCredit({
          sql,
          tenantId,
          transactionId: btnCredit.transactionId,
          reason: fonadaRes.error || "Interactive message delivery failed",
        })
      }

      const messageContent =
        params.bodyText.trim() +
        "\n\n" +
        params.buttons.map((b) => "[" + b.title.trim() + "]").join("  ")
      const status = fonadaRes.success ? "sent" : "failed"

      let customerId = params.customerId
      if (!customerId) {
        const cust = await sql`
          SELECT id FROM customers 
          WHERE phone_number LIKE ${'%' + tenDigit} AND tenant_id = ${tenantId} 
          LIMIT 1
        `
        if (cust.length > 0) customerId = cust[0].id
      }

      try {
        await sql`ALTER TABLE whatsapp_messages DROP CONSTRAINT IF EXISTS whatsapp_messages_message_type_check`
      } catch {}

      try {
        await sql`
          INSERT INTO whatsapp_messages (
            tenant_id, tenant_key, customer_id, phone_number, message_type,
            message_content, direction, status, msg_id, trigger_type, created_at
          ) VALUES (
            ${tenantId}, ${tenantKey || null}, ${customerId || null}, ${safePhone}, 'interactive',
            ${messageContent}, 'outbound', ${status}, ${fonadaRes.messageId || null}, 'interactive', NOW()
          )
        `
      } catch (insertErr) {
        // Fallback to message_type 'text' with trigger_type 'interactive' if constraint still active
        await sql`
          INSERT INTO whatsapp_messages (
            tenant_id, tenant_key, customer_id, phone_number, message_type,
            message_content, direction, status, msg_id, trigger_type, created_at
          ) VALUES (
            ${tenantId}, ${tenantKey || null}, ${customerId || null}, ${safePhone}, 'text',
            ${messageContent}, 'outbound', ${status}, ${fonadaRes.messageId || null}, 'interactive', NOW()
          )
        `
      }

      if (!fonadaRes.success) {
        const err = (fonadaRes.error || "").toLowerCase()
        if (err.includes("131047") || err.includes("window")) {
          return {
            success: false,
            message: "The 24-hour customer window has expired. Please send an approved template below to re-open the conversation.",
            errorCode: "131047",
          }
        }
        if (err.includes("131026")) {
          return {
            success: false,
            message: "This phone number is not available on WhatsApp.",
            errorCode: "131026",
          }
        }
        return {
          success: false,
          message: fonadaRes.error || "Failed to send interactive buttons",
        }
      }

      return {
        success: true,
        message: "Interactive buttons sent successfully!",
      }
    } catch (error: any) {
      console.error("sendInteractiveChatButtons error:", error)
      const err = (error.message || "").toLowerCase()
      if (err.includes("131047") || err.includes("window")) {
        return {
          success: false,
          message: "The 24-hour customer window has expired. Please send an approved template below to re-open the conversation.",
          errorCode: "131047",
        }
      }
      return { success: false, message: error.message || "Failed to send interactive buttons" }
    }
  })
}

export async function sendMediaChatAttachment(params: {
  phoneNumber: string
  mediaType: "image" | "document"
  url: string
  filename?: string
  caption?: string
  customerId?: number
}): Promise<{ success: boolean; message: string; errorCode?: string }> {
  return await withTenantAuth(async ({ sql, tenantId, tenantKey }) => {
    try {
      if (!params.phoneNumber || !params.url?.trim()) {
        return { success: false, message: "Phone number and media URL are required." }
      }

      const cleanDigits = params.phoneNumber.replace(/[^0-9]/g, "")
      const tenDigit = cleanDigits.slice(-10)
      const safePhone = `91${tenDigit}`

      const waConfig = await getTenantWhatsAppConfig(sql, tenantId)
      const fonadaAccountId = await resolveFonadaAccountIdByWaba(waConfig)
      if (!fonadaAccountId) {
        return {
          success: false,
          message: `WABA number ${waConfig.wabaNumber} is not linked on Cloud WABA for media messages.`,
        }
      }

      const mediaCredit = await reserveWhatsAppCredit({
        sql,
        tenantId,
        category: "NORMAL",
        triggerSource: `chat_media:${params.mediaType}`,
        recipientPhone: safePhone,
        description: `Normal Message (${params.mediaType === "image" ? "Image" : "Document"} Attachment)`,
      })

      if (!mediaCredit.ok) {
        return {
          success: false,
          message: mediaCredit.message,
          errorCode: "INSUFFICIENT_CREDITS",
        }
      }

      let fonadaRes: { success: boolean; messageId?: string; error?: string }

      if (params.mediaType === "image") {
        fonadaRes = await sendFonadaImageMessage({
          phone: safePhone,
          imageUrl: params.url.trim(),
          caption: params.caption?.trim(),
          accountId: fonadaAccountId,
        })
      } else {
        fonadaRes = await sendFonadaDocumentMessage({
          phone: safePhone,
          documentUrl: params.url.trim(),
          filename: params.filename?.trim() || "document.pdf",
          caption: params.caption?.trim(),
          accountId: fonadaAccountId,
        })
      }

      if (fonadaRes.success) {
        await finalizeWhatsAppCreditMsgId(sql, mediaCredit.transactionId, fonadaRes.messageId || null)
      } else {
        await refundWhatsAppCredit({
          sql,
          tenantId,
          transactionId: mediaCredit.transactionId,
          reason: fonadaRes.error || "Media attachment delivery failed",
        })
      }

      const url = params.url.trim()
      const caption = params.caption?.trim()
      const filename = params.filename?.trim()
      let messageContent = url
      if (params.mediaType === "image") {
        messageContent = caption ? `${url}\n${caption}` : url
      } else {
        messageContent = caption
          ? `${url}\n[${filename || "document.pdf"}] ${caption}`
          : `${url}\n[${filename || "document.pdf"}]`
      }
      const status = fonadaRes.success ? "sent" : "failed"

      let customerId = params.customerId
      if (!customerId) {
        const cust = await sql`
          SELECT id FROM customers 
          WHERE phone_number LIKE ${'%' + tenDigit} AND tenant_id = ${tenantId} 
          LIMIT 1
        `
        if (cust.length > 0) customerId = cust[0].id
      }

      await sql`
        INSERT INTO whatsapp_messages (
          tenant_id, tenant_key, customer_id, phone_number, message_type,
          message_content, direction, status, msg_id, created_at
        ) VALUES (
          ${tenantId}, ${tenantKey || null}, ${customerId || null}, ${safePhone}, ${params.mediaType},
          ${messageContent}, 'outbound', ${status}, ${fonadaRes.messageId || null}, NOW()
        )
      `

      if (!fonadaRes.success) {
        const err = (fonadaRes.error || "").toLowerCase()
        if (err.includes("131047") || err.includes("window")) {
          return {
            success: false,
            message: "The 24-hour customer window has expired. Please send an approved template below to re-open the conversation.",
            errorCode: "131047",
          }
        }
        return {
          success: false,
          message: fonadaRes.error || `Failed to send ${params.mediaType} attachment`,
        }
      }

      return {
        success: true,
        message: `${params.mediaType === "image" ? "Image" : "Document"} sent successfully!`,
      }
    } catch (error: any) {
      console.error("sendMediaChatAttachment error:", error)
      return { success: false, message: error.message || "Failed to send media attachment" }
    }
  })
}

export async function sendReengagementTemplate(params: {
  phoneNumber: string
  templateName: string
  customerId?: number
  customerName?: string
  customVariables?: Record<string, string>
}): Promise<{ success: boolean; message: string; errorCode?: string }> {
  return await withTenantAuth(async ({ sql, tenantId, tenantKey }) => {
    try {
      if (!params.phoneNumber || !params.templateName) {
        return { success: false, message: "Phone number and template name are required." }
      }

      const cleanDigits = params.phoneNumber.replace(/[^0-9]/g, "")
      const tenDigit = cleanDigits.slice(-10)
      const safePhone = `91${tenDigit}`

      // Fetch salon name
      const settingRow = await sql`
        SELECT setting_value FROM store_settings 
        WHERE tenant_id = ${tenantId} AND setting_key = 'profile.salonName' 
        LIMIT 1
      `.catch(() => [])
      const salonName = settingRow[0]?.setting_value || "Hanva Luxury Salon"

      // Fetch customer name if not provided
      let customerName = params.customerName
      let customerId = params.customerId
      if (!customerName || !customerId) {
        const cust = await sql`
          SELECT id, full_name, name FROM customers 
          WHERE phone_number LIKE ${'%' + tenDigit} AND tenant_id = ${tenantId} 
          LIMIT 1
        `
        if (cust.length > 0) {
          customerId = customerId || cust[0].id
          customerName = customerName || cust[0].full_name || cust[0].name
        }
      }
      customerName = customerName || "Valued Guest"

      // Determine template name & variables
      let targetTemplate = params.templateName
      const audienceRow: FonadaAudienceRow = {
        Phone: safePhone,
        phone: safePhone,
      }

      if (params.customVariables && Object.keys(params.customVariables).length > 0) {
        targetTemplate = params.templateName
        for (const [k, v] of Object.entries(params.customVariables)) {
          if (v !== undefined && v !== null && String(v).trim() !== "") {
            audienceRow[k] = String(v)
          }
        }
      } else switch (params.templateName) {
        case "booking_created":
        case "booking_confirmation":
          targetTemplate = "booking_confirmation"
          audienceRow.BODY_1 = customerName
          audienceRow.BODY_2 = salonName
          audienceRow.BODY_3 = "Hair & Beauty Service"
          audienceRow.BODY_4 = "today"
          audienceRow.BODY_5 = "scheduled time"
          audienceRow.BODY_6 = "Hanva Stylist"
          break

        case "reminder_24h":
        case "appointment_reminder_24h":
          targetTemplate = "appointment_reminder_24h"
          audienceRow.BODY_1 = customerName
          audienceRow.BODY_2 = salonName
          audienceRow.BODY_3 = "tomorrow"
          audienceRow.BODY_4 = "scheduled time"
          audienceRow.BODY_5 = "Hair & Beauty Service"
          audienceRow.BODY_6 = "Hanva Stylist"
          break

        case "review_request":
          targetTemplate = "review_request"
          audienceRow.BODY_1 = customerName
          audienceRow.BODY_2 = salonName
          audienceRow.BODY_3 = "https://g.page/r/hanva-salon/review"
          break

        case "we_miss_you":
          targetTemplate = "we_miss_you"
          audienceRow.BODY_1 = customerName
          audienceRow.BODY_2 = salonName
          audienceRow.BODY_3 = "WELCOME20"
          break

        case "invoice_receipt":
          targetTemplate = "invoice_receipt"
          audienceRow.BODY_1 = customerName
          audienceRow.BODY_2 = salonName
          audienceRow.BODY_3 = "0"
          audienceRow.BODY_4 = "https://biz.hanva.in"
          break

        case "new_sale_receipt":
          targetTemplate = "new_sale_receipt"
          audienceRow.BODY_1 = customerName
          audienceRow.BODY_2 = salonName
          audienceRow.BODY_3 = "Latest Invoice"
          audienceRow.BODY_4 = "Salon Service"
          audienceRow.BODY_5 = "POS"
          audienceRow.BODY_6 = "0"
          audienceRow.BODY_7 = "https://biz.hanva.in/view-bill"
          audienceRow.Button_1 = "view-bill"
          break

        default:
          targetTemplate = params.templateName
          audienceRow.BODY_1 = customerName
          audienceRow.BODY_2 = salonName
          break
      }

      const waConfig = await getTenantWhatsAppConfig(sql, tenantId)
      const fonadaAccountId = await resolveFonadaAccountIdByWaba(waConfig)

      const tplCategory = await resolveMetaTemplateBillingCategory({
        accountId: fonadaAccountId,
        templateName: targetTemplate,
        isTemplateMessage: true,
      })

      const tplCredit = await reserveWhatsAppCredit({
        sql,
        tenantId,
        category: tplCategory,
        templateName: targetTemplate,
        triggerSource: "chat_reengagement",
        recipientPhone: safePhone,
        description: `${tplCategory} template: ${targetTemplate}`,
      })

      if (!tplCredit.ok) {
        return {
          success: false,
          message: tplCredit.message,
          errorCode: "INSUFFICIENT_CREDITS",
        }
      }

      let campaignRes: { success: boolean; campaign_id?: string; error?: string } = {
        success: false,
      }

      if (fonadaAccountId) {
        campaignRes = await sendFonadaCampaign({
          campaign_name: `reengage_${targetTemplate}_${tenDigit}_${Date.now()}`,
          template_name: targetTemplate,
          account_id: fonadaAccountId,
          check_duplicate: false,
          metadata: {
            tenant_id: tenantId,
            type: "reengagement_template",
            template_name: targetTemplate,
            customer_id: customerId,
          },
          audience_rows: [audienceRow],
        })
      }

      if (!campaignRes.success && waConfig.userid && waConfig.password && waConfig.wabaNumber) {
        try {
          const fallbackMsg = `Hello ${customerName}! Greetings from ${salonName}. We are here to assist you with your next appointment.`
          const legacyRes = await sendViaHanvaOldApi(waConfig, safePhone, fallbackMsg)
          campaignRes = {
            success: true,
            campaign_id: legacyRes.msgId || `legacy_${Date.now()}`,
          }
        } catch (legacyErr: any) {
          campaignRes = {
            success: false,
            error: campaignRes.error || legacyErr?.message || "Failed to send via WhatsApp gateway",
          }
        }
      }

      const customSummaryParts = params.customVariables
        ? Object.entries(params.customVariables)
            .filter(([, v]) => String(v || "").trim().length > 0)
            .slice(0, 4)
            .map(([, v]) => String(v).trim())
        : []
      const status = campaignRes.success ? "sent" : "failed"
      const contentSummary =
        customSummaryParts.length > 0
          ? `[Template: ${targetTemplate}] ${customSummaryParts.join(" • ")}`.slice(0, 450)
          : `[Template: ${targetTemplate}] Sent to re-open 24-hour conversation window.`

      await sql`
        INSERT INTO whatsapp_messages (
          tenant_id, tenant_key, customer_id, phone_number, message_type,
          message_content, direction, status, trigger_type, msg_id, created_at
        ) VALUES (
          ${tenantId}, ${tenantKey || null}, ${customerId || null}, ${safePhone}, 'template',
          ${contentSummary}, 'outbound', ${status}, ${params.templateName}, ${campaignRes.campaign_id || null}, NOW()
        )
      `

      if (campaignRes.success) {
        await finalizeWhatsAppCreditMsgId(sql, tplCredit.transactionId, campaignRes.campaign_id || null)
      } else {
        await refundWhatsAppCredit({
          sql,
          tenantId,
          transactionId: tplCredit.transactionId,
          reason: campaignRes.error || "Template dispatch failed",
        })
        return {
          success: false,
          message: campaignRes.error || "Failed to dispatch re-engagement template",
        }
      }

      return {
        success: true,
        message: `Template "${targetTemplate}" dispatched successfully! 24h window re-opened upon customer reply.`,
      }
    } catch (error: any) {
      console.error("sendReengagementTemplate error:", error)
      return { success: false, message: error.message || "Failed to dispatch re-engagement template" }
    }
  })
}

export async function sendCustomerQuickAction(data: {
  actionType: "invoice" | "review" | "booking" | "loyalty"
  phoneNumber: string
  customerId?: number
  metadata?: any
}) {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      const { triggerWhatsAppAutomation } = await import("@/lib/whatsapp-automations")
      
      let eventType = ""
      let variables: any = {}

      if (data.actionType === "invoice") {
        let invNumber = data.metadata?.invoiceNumber
        let amount = data.metadata?.amount
        let shareToken = data.metadata?.shareToken
        let paymentMethod = data.metadata?.paymentMethod || ""
        let serviceNames = data.metadata?.serviceNames || ""
        let couponCode = data.metadata?.couponCode || ""

        const extractItemNames = (row: any) => {
          const parseList = (v: any) => {
            if (Array.isArray(v)) return v
            if (typeof v === "string") { try { const p = JSON.parse(v); return Array.isArray(p) ? p : [] } catch { return [] } }
            return []
          }
          return [...parseList(row?.service_details), ...parseList(row?.product_details)]
            .map((it: any) => it?.name || it?.description)
            .filter(Boolean)
            .join(", ")
        }

        if (invNumber && (!paymentMethod || !serviceNames || !shareToken)) {
          const existingRows = await sql`
            SELECT i.invoice_number, i.amount, i.share_token, i.payment_method, i.service_details, i.product_details
            FROM invoices i
            WHERE i.invoice_number = ${invNumber} AND i.tenant_id = ${tenantId}
            LIMIT 1
          `.catch(() => [])
          if (existingRows.length > 0) {
            amount = amount ?? existingRows[0].amount
            shareToken = shareToken || existingRows[0].share_token
            paymentMethod = paymentMethod || existingRows[0].payment_method || ""
            serviceNames = serviceNames || extractItemNames(existingRows[0])
          }
        }

        if (!invNumber) {
          const cleanPhone = data.phoneNumber.replace(/^\+/, "").slice(-10)

          // 1. Try invoices table
          const invRows = await sql`
            SELECT i.id, i.invoice_number, i.amount, i.share_token, i.payment_method, i.service_details, i.product_details
            FROM invoices i
            LEFT JOIN customers c ON i.customer_id = c.id
            WHERE (i.customer_id = ${data.customerId || 0} OR c.phone_number LIKE ${'%' + cleanPhone})
              AND i.tenant_id = ${tenantId}
            ORDER BY i.created_at DESC
            LIMIT 1
          `.catch(() => [])

          if (invRows.length > 0) {
            invNumber = invRows[0].invoice_number
            amount = invRows[0].amount
            shareToken = invRows[0].share_token
            paymentMethod = invRows[0].payment_method || ""
            serviceNames = extractItemNames(invRows[0])
          } else {
            // 2. Try bookings table for customer's completed/confirmed booking
            const bkgRows = await sql`
              SELECT b.id, b.booking_number, b.total_amount, b.booking_date
              FROM bookings b
              LEFT JOIN customers c ON b.customer_id = c.id
              WHERE (b.customer_id = ${data.customerId || 0} OR c.phone_number LIKE ${'%' + cleanPhone})
                AND b.tenant_id = ${tenantId}
                AND b.status IN ('completed', 'confirmed')
              ORDER BY b.booking_date DESC, b.booking_time DESC, b.id DESC
              LIMIT 1
            `.catch(() => [])

            if (bkgRows.length > 0) {
              const b = bkgRows[0]
              invNumber = b.booking_number || `BK${b.id}`
              amount = b.total_amount
              shareToken = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6)

              // Auto-persist in invoices table
              await sql`
                INSERT INTO invoices (
                  tenant_id, invoice_number, customer_id, booking_id, amount, subtotal,
                  payment_method, invoice_date, due_date, share_token, status, created_at, updated_at
                ) VALUES (
                  ${tenantId}, ${invNumber}, ${data.customerId || null}, ${b.id},
                  ${Number(amount) || 0}, ${Number(amount) || 0}, 'cash',
                  ${b.booking_date || getISTDateParts().iso},
                  ${b.booking_date || getISTDateParts().iso},
                  ${shareToken}, 'paid', NOW(), NOW()
                )
                ON CONFLICT (invoice_number) DO UPDATE SET share_token = COALESCE(invoices.share_token, EXCLUDED.share_token)
              `.catch(() => {})
            }
          }
        }

        if (!invNumber) {
          return { success: false, message: "No recent invoice or completed booking found to send." }
        }

        if (!shareToken) {
          shareToken = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6)
          await sql`UPDATE invoices SET share_token = ${shareToken} WHERE invoice_number = ${invNumber} AND tenant_id = ${tenantId}`.catch(() => {})
        }

        eventType = "invoice_receipt"
        variables = {
          booking_number: invNumber,
          invoice_number: invNumber,
          service_names: serviceNames || "Salon Services",
          payment_method: paymentMethod || "Paid",
          share_token: shareToken,
          total_amount: amount,
          invoice_url: `https://biz.hanva.in/inv/${shareToken}`,
          coupon_code: couponCode,
        }
      } else if (data.actionType === "review") {
        eventType = "review_request"
      } else if (data.actionType === "loyalty") {
        eventType = "loyalty_update"
        variables = {
          points: data.metadata?.points ?? 0,
        }
      } else if (data.actionType === "booking") {
        // We don't have a specific eventType for 'send booking link', so we send a direct message
        const settings = await getBusinessSettings()
        const salonName = settings?.profile?.salonName || "Hanva Luxury Salon"
        
        const tenantInfo = await sql`SELECT slug FROM tenants WHERE id = ${tenantId} LIMIT 1`
        const slug = tenantInfo[0]?.slug || tenantId
        const bookUrl = `https://biz.hanva.in/book/${slug}`
        
        const textMessage = `Hi! Ready for your next pampering session at *${salonName}*? 🌟\n\nView our real-time stylist availability and easily reserve your preferred slot here:\n🔗 ${bookUrl}\n\nWe look forward to seeing you! ✨`

        
        return await sendWhatsAppMessage({
          phoneNumber: data.phoneNumber,
          message: textMessage,
          customerId: data.customerId,
          triggerType: "appointment_confirmation",
        })
      }

      if (eventType) {
        const result = await triggerWhatsAppAutomation({
          tenantId: tenantId.toString(),
          eventType,
          recipientPhone: data.phoneNumber,
          customerId: data.customerId,
          referenceId: `quick_action:${data.actionType}:${Date.now()}`,
          variables,
          sql,
        })
        
        return {
          success: result.success,
          message: result.success ? "Message sent" : result.error || "Failed to trigger automation",
        }
      }

      return { success: false, message: "Invalid action type" }
    } catch (error: any) {
      console.error("sendCustomerQuickAction error:", error)
      return { success: false, message: error.message || "Failed to execute quick action" }
    }
  })
}
