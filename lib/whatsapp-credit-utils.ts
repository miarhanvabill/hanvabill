export type WhatsAppBillingCategory = "NORMAL" | "UTILITY" | "OTP" | "MARKETING"

export type WhatsAppTransactionType = "credit" | "debit" | "refund" | "adjustment"

export interface WhatsAppWalletRates {
  normal_rate: number
  utility_rate: number
  otp_rate: number
  marketing_rate: number
}

export const DEFAULT_WHATSAPP_RATES: WhatsAppWalletRates = {
  normal_rate: 0.1,
  utility_rate: 0.2,
  otp_rate: 0.2,
  marketing_rate: 0.9,
}

export const INITIAL_ACTIVE_TENANT_WHATSAPP_CREDIT = 5000.0

/** Convert rupees to integer paise cleanly to prevent IEEE-754 drift. */
export function toPaise(amount: number): number {
  const num = Number(amount)
  if (!Number.isFinite(num)) return 0
  return Math.round(num * 100)
}

/** Convert integer paise back to rounded rupees (2 decimal places). */
export function fromPaise(paise: number): number {
  const num = Number(paise)
  if (!Number.isFinite(num)) return 0
  return Math.round(num) / 100
}

/** Round rupee amounts strictly to 2 decimal places. */
export function roundCreditCurrency(amount: number): number {
  return fromPaise(toPaise(amount))
}

/** Normalize Meta / internal template categories into one of our 4 billing categories. */
export function normalizeBillingCategory(rawCategory?: string | null): WhatsAppBillingCategory {
  const upper = String(rawCategory || "").trim().toUpperCase()
  if (upper === "MARKETING") return "MARKETING"
  if (upper === "AUTHENTICATION" || upper === "AUTH" || upper === "OTP") return "OTP"
  if (upper === "UTILITY") return "UTILITY"
  if (upper === "NORMAL" || upper === "SERVICE" || upper === "SESSION" || upper === "CHAT") return "NORMAL"
  return "UTILITY"
}

const UTILITY_EVENTS = new Set([
  "booking_created",
  "booking_confirmation",
  "appointment_confirmation",
  "reminder_24h",
  "appointment_reminder_24h",
  "reminder_2h",
  "appointment_reminder_2h",
  "invoice_receipt",
  "new_sale_receipt",
  "invoice",
  "instant_invoice",
  "review_request",
  "review",
])

const MARKETING_EVENTS = new Set([
  "birthday",
  "birthday_greeting",
  "anniversary",
  "anniversary_greeting",
  "anniversary_wishes",
  "we_miss_you",
  "winback",
  "win_back_inactive",
  "loyalty_update",
  "loyalty_alert",
  "loyalty_points_update",
  "referral_reward",
  "referral_credit",
  "referral_reward_earned",
  "smart_campaign",
  "marketing_campaign",
  "broadcast",
])

const OTP_EVENTS = new Set(["customer_login_otp", "otp", "login_otp", "verification_otp"])

const NORMAL_EVENTS = new Set([
  "chat_text",
  "chat_interactive",
  "chat_media",
  "interactive",
  "after_hours_auto_reply",
  "reschedule_link",
  "booking_link",
  "normal",
])

/**
 * Resolve exact billing category (`NORMAL` | `UTILITY` | `OTP` | `MARKETING`) from
 * synced Meta template metadata first, then template name / event type fallback.
 */
export function resolveWhatsAppBillingCategory(params: {
  metaCategory?: string | null
  templateName?: string | null
  eventType?: string | null
  isTemplateMessage?: boolean
}): WhatsAppBillingCategory {
  if (params.metaCategory) {
    const upper = String(params.metaCategory).trim().toUpperCase()
    if (["MARKETING", "UTILITY", "AUTHENTICATION", "OTP", "NORMAL", "SERVICE", "CHAT"].includes(upper)) {
      return normalizeBillingCategory(upper)
    }
  }

  const tpl = String(params.templateName || "").trim().toLowerCase()
  if (tpl) {
    if (OTP_EVENTS.has(tpl) || tpl.includes("otp")) return "OTP"
    if (UTILITY_EVENTS.has(tpl)) return "UTILITY"
    if (MARKETING_EVENTS.has(tpl)) return "MARKETING"
  }

  const evt = String(params.eventType || "").trim().toLowerCase()
  if (evt) {
    if (OTP_EVENTS.has(evt)) return "OTP"
    if (NORMAL_EVENTS.has(evt)) return "NORMAL"
    if (UTILITY_EVENTS.has(evt)) return "UTILITY"
    if (MARKETING_EVENTS.has(evt) || evt.startsWith("smart_campaign")) return "MARKETING"
  }

  return params.isTemplateMessage ? "MARKETING" : "NORMAL"
}

/** Return per-message rupee cost for a billing category. */
export function getRateForCategory(
  category: WhatsAppBillingCategory,
  rates?: Partial<WhatsAppWalletRates> | null,
): number {
  const merged = {
    normal_rate: rates?.normal_rate ?? DEFAULT_WHATSAPP_RATES.normal_rate,
    utility_rate: rates?.utility_rate ?? DEFAULT_WHATSAPP_RATES.utility_rate,
    otp_rate: rates?.otp_rate ?? DEFAULT_WHATSAPP_RATES.otp_rate,
    marketing_rate: rates?.marketing_rate ?? DEFAULT_WHATSAPP_RATES.marketing_rate,
  }

  switch (category) {
    case "MARKETING":
      return roundCreditCurrency(Math.max(0, Number(merged.marketing_rate)))
    case "OTP":
      return roundCreditCurrency(Math.max(0, Number(merged.otp_rate)))
    case "UTILITY":
      return roundCreditCurrency(Math.max(0, Number(merged.utility_rate)))
    case "NORMAL":
    default:
      return roundCreditCurrency(Math.max(0, Number(merged.normal_rate)))
  }
}

/** Calculate how many messages of each category can still be sent with current balance. */
export function computeRemainingCapacity(
  balance: number,
  rates?: Partial<WhatsAppWalletRates> | null,
) {
  const balPaise = Math.max(0, toPaise(balance))
  const normalPaise = Math.max(1, toPaise(getRateForCategory("NORMAL", rates)))
  const utilityPaise = Math.max(1, toPaise(getRateForCategory("UTILITY", rates)))
  const otpPaise = Math.max(1, toPaise(getRateForCategory("OTP", rates)))
  const marketingPaise = Math.max(1, toPaise(getRateForCategory("MARKETING", rates)))

  return {
    normalCount: Math.floor(balPaise / normalPaise),
    utilityCount: Math.floor(balPaise / utilityPaise),
    otpCount: Math.floor(balPaise / otpPaise),
    marketingCount: Math.floor(balPaise / marketingPaise),
  }
}

export function formatCategoryLabel(category: string): string {
  switch (String(category || "").toUpperCase()) {
    case "UTILITY":
      return "Utility Template"
    case "MARKETING":
      return "Marketing / Campaign"
    case "OTP":
    case "AUTHENTICATION":
      return "OTP / Auth"
    case "NORMAL":
      return "Normal Message"
    case "INITIAL_GRANT":
      return "Initial Credit"
    case "DB_TOPUP":
      return "Wallet Recharge"
    case "DB_ADJUSTMENT":
      return "Wallet Adjustment"
    default:
      return String(category || "Message")
  }
}
