/**
 * lib/fonada-ai.ts
 * Integration with Fonada AI WhatsApp Campaign Platform
 * Endpoint: https://app.fonada.ai/functions/v1/whatsapp_campaign_creator
 */

export const FONADA_AI_API_URL = "https://app.fonada.ai/functions/v1/whatsapp_campaign_creator"
export const FONADA_AI_TEMPLATES_URL = "https://app.fonada.ai/functions/v1/whatsapp_templates"
export const FONADA_AI_MESSAGE_SENDER_URL = "https://app.fonada.ai/functions/v1/whatsapp_message_sender"
export const FONADA_AI_DEFAULT_TOKEN = process.env.FONADA_AI_API_TOKEN || ""
export const FONADA_AI_HANVA_ACCOUNT_ID = "78c079e7-c500-4678-99c4-1ac8b51d5637"
export const FONADA_AI_HANVA_PHONE = "917965373459"
export const FONADA_AI_HANVA_WABA_ID = "2514260429084344"
export const FONADA_AI_HANVA_PHONE_NUMBER_ID = "1421154344417697"

export interface FonadaAudienceRow {
  Phone: string
  Body_1?: string
  Body_2?: string
  Body_3?: string
  Body_4?: string
  Body_5?: string
  Button_1?: string
  [key: string]: string | undefined
}

export interface FonadaCampaignPayload {
  campaign_name: string
  template_name: string
  account_id?: string
  check_duplicate?: boolean | string
  metadata?: Record<string, any>
  audience_rows: FonadaAudienceRow[]
}

export interface FonadaCampaignResponse {
  success: boolean
  campaign_id?: string
  relaunched?: boolean
  processing?: boolean
  launch_mode?: string
  error?: string
  raw?: any
}

/**
 * Send WhatsApp campaign/message via Fonada AI API
 */
export async function sendFonadaCampaign(
  payload: FonadaCampaignPayload,
  apiToken: string = FONADA_AI_DEFAULT_TOKEN
): Promise<FonadaCampaignResponse> {
  const accountId = payload.account_id || FONADA_AI_HANVA_ACCOUNT_ID
  const checkDuplicate = payload.check_duplicate !== undefined ? payload.check_duplicate : false

  const normalizedRows = (payload.audience_rows || []).map((row) => {
    const rawPhone = String(row.phone || row.Phone || "").replace(/[^0-9]/g, "")
    const tenDigit = rawPhone.slice(-10)
    const fullPhone = `91${tenDigit}`
    const result: Record<string, string> = {
      phone: fullPhone,
      Phone: fullPhone,
    }
    for (const [k, v] of Object.entries(row)) {
      if (k.toLowerCase() === "phone") continue
      if (v !== undefined && v !== null) {
        const val = String(v)
        result[k] = val
        const upper = k.toUpperCase()
        result[upper] = val
      }
    }
    return result
  })

  const requestBody: Record<string, any> = {
    campaign_name: payload.campaign_name || `camp_${Date.now()}`,
    template_name: payload.template_name,
    account_id: accountId,
    check_duplicate: checkDuplicate,
    metadata: {
      account_id: accountId,
      check_duplicate: checkDuplicate,
      ...(payload.metadata || {}),
    },
    audience_rows: normalizedRows,
  }

  try {
    const res = await fetch(FONADA_AI_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
    })

    const text = await res.text()
    let data: any = null
    try {
      data = JSON.parse(text)
    } catch {
      data = { raw: text }
    }

    if (!res.ok || data?.success === false) {
      return {
        success: false,
        error: data?.error || data?.message || text || `HTTP ${res.status}`,
        raw: data,
      }
    }

    return {
      success: true,
      campaign_id: data?.campaign_id,
      relaunched: Boolean(data?.relaunched),
      processing: Boolean(data?.processing),
      launch_mode: data?.launch_mode,
      raw: data,
    }
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Network error communicating with Fonada AI API",
    }
  }
}

/**
 * Specialized helper: Send Customer Login / Verification OTP via approved Meta template `customer_login_otp`
 */
export async function sendFonadaCustomerOtp(params: {
  phone: string
  otp: string
  salonName?: string
  apiToken?: string
  accountId?: string
  checkDuplicate?: boolean | string
}): Promise<FonadaCampaignResponse> {
  const phoneDigits = params.phone.replace(/[^0-9]/g, "")
  const tenDigit = phoneDigits.slice(-10)
  const fullPhone = `91${tenDigit}`
  const uniqueCampaignName = `otp_${tenDigit}_${Date.now()}`
  const checkDuplicate = params.checkDuplicate !== undefined ? params.checkDuplicate : false

  return await sendFonadaCampaign(
    {
      campaign_name: uniqueCampaignName,
      template_name: "customer_login_otp",
      account_id: params.accountId || FONADA_AI_HANVA_ACCOUNT_ID,
      check_duplicate: checkDuplicate,
      metadata: {
        account_id: params.accountId || FONADA_AI_HANVA_ACCOUNT_ID,
        type: "customer_login_otp",
        salon_name: params.salonName || "Hanva Salon",
        check_duplicate: checkDuplicate,
      },
      audience_rows: [
        {
          phone: fullPhone,
          Phone: fullPhone,
          BODY_1: params.otp,
          Body_1: params.otp,
        },
      ],
    },
    params.apiToken || FONADA_AI_DEFAULT_TOKEN
  )
}

/**
 * Fetch list of connected accounts for this API token
 */
export async function listFonadaAccounts(apiToken: string = FONADA_AI_DEFAULT_TOKEN) {
  try {
    const res = await fetch(FONADA_AI_TEMPLATES_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "list_accounts" }),
    })
    return await res.json()
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

const fonadaAccountsCache: {
  accounts: any[]
  fetchedAt: number
} = {
  accounts: [],
  fetchedAt: 0,
}

/**
 * Resolve a Fonada AI account_id by the tenant's configured WABA mobile number.
 * - If wabaNumber is empty or matches Hanva's default (7965373459), returns FONADA_AI_HANVA_ACCOUNT_ID.
 * - Otherwise, queries list_accounts (cached 5m) and matches by last 10 digits.
 * - Returns null if the custom WABA number is not linked in Fonada AI (so caller uses legacy SendMsgOld with the tenant's wabaNumber instead of falling back to Hanva's default number).
 */
export interface WabaLookupInput {
  wabaNumber?: string
  wabaId?: string
  fonadaAccountId?: string
}

async function fetchFonadaAccountsCached(apiToken: string = FONADA_AI_DEFAULT_TOKEN): Promise<any[]> {
  const now = Date.now()
  if (now - fonadaAccountsCache.fetchedAt <= 5 * 60 * 1000 && fonadaAccountsCache.accounts.length > 0) {
    return fonadaAccountsCache.accounts
  }

  const extractList = (res: any): any[] => {
    if (Array.isArray(res)) return res
    if (Array.isArray(res?.accounts)) return res.accounts
    if (Array.isArray(res?.data?.accounts)) return res.data.accounts
    if (Array.isArray(res?.data)) return res.data
    if (Array.isArray(res?.items)) return res.items
    if (Array.isArray(res?.wabas)) return res.wabas
    return []
  }

  let res = await listFonadaAccounts(apiToken)
  let list = extractList(res)

  if (list.length === 0) {
    try {
      const mgrRes = await fetch("https://app.fonada.ai/functions/v1/whatsapp_template_manager", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "list_accounts" }),
      })
      const mgrJson = await mgrRes.json().catch(() => null)
      list = extractList(mgrJson)
      if (list.length === 0) {
        console.warn("[Fonada AI] list_accounts returned no list:", { templatesRes: res, managerRes: mgrJson })
      }
    } catch {}
  }

  if (list.length > 0) {
    fonadaAccountsCache.accounts = list
    fonadaAccountsCache.fetchedAt = now
    console.log(
      "[Fonada AI] Account fields sample:",
      JSON.stringify(Object.keys(list[0] || {})),
      "example:",
      JSON.stringify(list[0])
    )
  }

  return fonadaAccountsCache.accounts
}

export async function getFonadaAccountsList(apiToken: string = FONADA_AI_DEFAULT_TOKEN) {
  const list = await fetchFonadaAccountsCached(apiToken)
  return list.map((acc: any) => ({
    id: String(acc?.id || acc?.account_id || ""),
    waba_id: acc?.waba_id ? String(acc.waba_id) : "",
    phone: String(
      acc?.phone ||
        acc?.phone_number ||
        acc?.display_phone_number ||
        acc?.waba_number ||
        acc?.mobile ||
        acc?.whatsapp_number ||
        acc?.number ||
        ""
    ),
    name: String(acc?.name || acc?.business_name || acc?.verified_name || ""),
    status: String(acc?.status || ""),
  }))
}

/**
 * Resolve a Fonada AI account_id cleanly by:
 * 1. Explicit Messaging/Fonada Account ID (UUID)
 * 2. Explicit Meta WABA ID (matched against list_accounts waba_id)
 * 3. Configured WABA Mobile Number (exact last-10-digit match, or default Hanva account if default/empty)
 */
export async function resolveFonadaAccountIdByWaba(
  input?: string | WabaLookupInput,
  apiToken: string = FONADA_AI_DEFAULT_TOKEN
): Promise<string | null> {
  const opts: WabaLookupInput = typeof input === "string" ? { wabaNumber: input } : input || {}
  const explicitAccountId = String(opts.fonadaAccountId || "").trim()
  const explicitWabaId = String(opts.wabaId || "").replace(/[^0-9]/g, "")
  const digits = String(opts.wabaNumber || "").replace(/[^0-9]/g, "")
  const tenDigit = digits.length >= 10 ? digits.slice(-10) : ""
  const defaultTen = FONADA_AI_HANVA_PHONE.slice(-10)

  // 1. Direct explicit Fonada / Messaging Account ID
  if (explicitAccountId) {
    return explicitAccountId
  }

  try {
    const accounts = await fetchFonadaAccountsCached(apiToken)

    // 2. Match by explicit Meta WABA ID
    if (explicitWabaId) {
      if (explicitWabaId === FONADA_AI_HANVA_WABA_ID) {
        return FONADA_AI_HANVA_ACCOUNT_ID
      }
      for (const acc of accounts) {
        const accWaba = String(acc?.waba_id || acc?.whatsapp_business_account_id || "").replace(/[^0-9]/g, "")
        if (accWaba && accWaba === explicitWabaId) {
          const resolvedId = acc?.id || acc?.account_id
          if (resolvedId) return String(resolvedId)
        }
      }
      console.warn(`[Fonada AI] WABA ID ${explicitWabaId} not found in list_accounts`)
      return null
    }

    // 3. Match by WABA Phone Number
    if (!tenDigit || tenDigit === defaultTen) {
      return FONADA_AI_HANVA_ACCOUNT_ID
    }

    for (const acc of accounts) {
      const candidates = [
        acc?.phone,
        acc?.phone_number,
        acc?.waba_number,
        acc?.display_phone_number,
        acc?.mobile,
        acc?.whatsapp_number,
        acc?.wabaNumber,
        acc?.number,
        acc?.sender_id,
        acc?.phone_no,
      ]
      let matched = false
      for (const c of candidates) {
        const cDigits = String(c || "").replace(/[^0-9]/g, "")
        if (cDigits.length >= 10 && cDigits.slice(-10) === tenDigit) {
          matched = true
          break
        }
      }
      if (!matched && JSON.stringify(acc).replace(/[^0-9]/g, "").includes(tenDigit)) {
        matched = true
      }
      if (matched) {
        const resolvedId = acc?.id || acc?.account_id
        if (resolvedId) return String(resolvedId)
      }
    }
  } catch (err) {
    console.warn("[Fonada AI] resolveFonadaAccountIdByWaba failed:", err)
  }

  return null
}

const fonadaTemplatesCache = new Map<string, { templates: any[]; fetchedAt: number }>()

/**
 * Normalize a checkout payment method string into a crisp customer-facing label for WhatsApp receipts
 */
export function formatReceiptPaymentMethod(rawMethod?: string | null): string {
  const raw = String(rawMethod || "").trim()
  if (!raw) return "Paid"
  const lower = raw.toLowerCase()

  if (lower.startsWith("split")) {
    const parts: string[] = []
    if (/cash/i.test(raw)) parts.push("Cash")
    if (/upi/i.test(raw)) parts.push("UPI")
    if (/card/i.test(raw)) parts.push("Card")
    if (/wallet/i.test(raw)) parts.push("Wallet")
    if (parts.length > 0) return parts.join(" + ")
    return "Split Payment"
  }

  const normalizedMap: Record<string, string> = {
    upi: "UPI",
    cash: "Cash",
    card: "Card",
    wallet: "Wallet",
    online: "Online",
    bank_transfer: "Bank Transfer",
    gift_card: "Gift Card",
    netbanking: "NetBanking",
    membership: "Membership",
    package: "Package",
  }
  if (normalizedMap[lower]) return normalizedMap[lower]

  return raw
    .split(/[\s_]+/)
    .filter(Boolean)
    .map((w) => (w.toUpperCase() === "UPI" ? "UPI" : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(" ")
}

/**
 * Format numeric receipt amount without currency prefix (since template already renders ₹{{6}})
 */
export function formatReceiptAmount(rawAmount?: string | number | null): string {
  if (rawAmount === undefined || rawAmount === null || rawAmount === "") return "0"
  const numericStr = String(rawAmount).replace(/[^0-9.-]/g, "")
  const num = Number.parseFloat(numericStr)
  if (!Number.isFinite(num)) return String(rawAmount).replace(/^[₹\s]+/g, "").trim() || "0"
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(num)
}

/**
 * Inspect Meta URL button placeholder and build exact 1:1 audience row for `new_sale_receipt`
 * Template placeholders:
 *   {{1}} Customer Name
 *   {{2}} Business Name
 *   {{3}} Invoice Number
 *   {{4}} Services / Items
 *   {{5}} Paid via (Payment Method)
 *   {{6}} Total Amount (without ₹)
 *   {{7}} Digital Receipt Link
 *   Button_1: Dynamic URL suffix for View Digital Bill
 */
export function buildNewSaleReceiptAudienceRow(params: {
  phone: string
  customerName?: string | null
  businessName?: string | null
  invoiceNumber?: string | null
  serviceNames?: string | null
  paymentMethod?: string | null
  totalAmount?: string | number | null
  shareToken?: string | null
  invoiceUrl?: string | null
  templateComponents?: any[] | null
}): FonadaAudienceRow & { phone: string } {
  const rawUrlToken = String(params.invoiceUrl || "").match(/\/inv\/([^/?#]+)/i)?.[1] || ""
  const shareToken = String(params.shareToken || rawUrlToken || "").trim()
  const cleanInvoice = String(params.invoiceNumber || "INV").replace(/^#+/, "").trim() || "INV"
  const receiptUrl =
    String(params.invoiceUrl || "").trim() ||
    (shareToken ? `https://biz.hanva.in/inv/${shareToken}` : "https://biz.hanva.in")

  let buttonParam: string | undefined = shareToken || undefined
  if (Array.isArray(params.templateComponents) && params.templateComponents.length > 0) {
    const buttonsComp = params.templateComponents.find((c: any) => String(c?.type || "").toUpperCase() === "BUTTONS")
    const urlBtn = Array.isArray(buttonsComp?.buttons)
      ? buttonsComp.buttons.find((b: any) => String(b?.type || "").toUpperCase() === "URL")
      : null

    if (urlBtn) {
      const btnUrl = String(urlBtn.url || "").trim()
      if (!/\{\{\s*\d+\s*\}\}/.test(btnUrl)) {
        // Static URL button takes no variable
        buttonParam = undefined
      } else if (btnUrl === "{{1}}" || /^\{\{\s*1\s*\}\}$/.test(btnUrl)) {
        buttonParam = receiptUrl
      } else if (/\/inv\/\{\{/i.test(btnUrl)) {
        buttonParam = shareToken || undefined
      } else if (/^https?:\/\/[^/]+\/\{\{/i.test(btnUrl)) {
        // Button base URL ends right at host root (e.g. https://biz.hanva.in/{{1}})
        buttonParam = shareToken ? `inv/${shareToken}` : "inv"
      } else {
        buttonParam = shareToken || undefined
      }
    }
  }

  return {
    phone: params.phone,
    Phone: params.phone,
    BODY_1: String(params.customerName || "Valued Guest").trim() || "Valued Guest",
    BODY_2: String(params.businessName || "Hanva Salon").trim() || "Hanva Salon",
    BODY_3: `#${cleanInvoice}`,
    BODY_4: String(params.serviceNames || "Salon Services").trim() || "Salon Services",
    BODY_5: formatReceiptPaymentMethod(params.paymentMethod),
    BODY_6: formatReceiptAmount(params.totalAmount),
    BODY_7: receiptUrl,
    ...(buttonParam ? { Button_1: buttonParam } : {}),
  }
}

export async function getCachedFonadaTemplates(
  accountId: string = FONADA_AI_HANVA_ACCOUNT_ID,
  apiToken: string = FONADA_AI_DEFAULT_TOKEN
): Promise<any[]> {
  const now = Date.now()
  const cached = fonadaTemplatesCache.get(accountId)
  if (cached && now - cached.fetchedAt <= 5 * 60 * 1000 && cached.templates.length > 0) {
    return cached.templates
  }
  const resp = await listFonadaTemplates(accountId, apiToken)
  const rawList: any[] = Array.isArray(resp)
    ? resp
    : resp?.templates || resp?.raw?.postData?.templates || resp?.raw?.getData?.templates || []
  const scoped = (Array.isArray(rawList) ? rawList : []).filter(
    (t: any) => !t?.account_id || String(t.account_id) === String(accountId)
  )
  if (scoped.length > 0) {
    fonadaTemplatesCache.set(accountId, { templates: scoped, fetchedAt: now })
  }
  return scoped
}

/**
 * Fetch approved templates for a given account
 */
export async function listFonadaTemplates(
  accountId: string = FONADA_AI_HANVA_ACCOUNT_ID,
  apiToken: string = FONADA_AI_DEFAULT_TOKEN
) {
  try {
    const extract = (d: any): any[] =>
      Array.isArray(d)
        ? d
        : d?.data?.templates || d?.success?.templates || d?.templates || (Array.isArray(d?.data) ? d.data : [])

    // 1. Try POST whatsapp_templates first (returns account-scoped list fastest)
    const postRes = await fetch(FONADA_AI_TEMPLATES_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ account_id: accountId }),
      cache: "no-store",
    }).catch(() => null)
    const postData = postRes ? await postRes.json().catch(() => null) : null
    const postList = extract(postData)

    // 2. Fallback to GET with ?account_id= only if POST returned empty
    let getData: any = null
    let getList: any[] = []
    if (postList.length === 0) {
      const getUrl = new URL(FONADA_AI_TEMPLATES_URL)
      getUrl.searchParams.set("account_id", accountId)
      const getRes = await fetch(getUrl.toString(), {
        method: "GET",
        headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
        cache: "no-store",
      }).catch(() => null)
      getData = getRes ? await getRes.json().catch(() => null) : null
      getList = extract(getData)
    }

    // 3. Try template_manager sync
    let syncData: any = null
    let syncList: any[] = []
    if (getList.length === 0 && postList.length === 0) {
      const syncRes = await fetch("https://app.fonada.ai/functions/v1/whatsapp_template_manager", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync", account_id: accountId }),
        cache: "no-store",
      }).catch(() => null)
      syncData = syncRes ? await syncRes.json().catch(() => null) : null
      syncList = extract(syncData)
    }

    const bestList = postList.length > 0 ? postList : syncList.length > 0 ? syncList : getList
    console.log(`[Fonada AI] listFonadaTemplates(${accountId}) counts -> GET:${getList.length} POST:${postList.length} SYNC:${syncList.length}`)
    return {
      success: true,
      templates: bestList,
      raw: { getData, postData, syncData },
    }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

/**
 * Sync templates directly from Meta WhatsApp Business Manager into Fonada
 */
export async function syncFonadaTemplates(
  accountId: string = FONADA_AI_HANVA_ACCOUNT_ID,
  apiToken: string = FONADA_AI_DEFAULT_TOKEN
) {
  try {
    const res = await fetch(FONADA_AI_TEMPLATES_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action: "sync_templates",
        account_id: accountId,
      }),
    })
    return await res.json()
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

export interface FonadaSenderResponse {
  success: boolean
  messageId?: string
  error?: string
  errorCode?: string
  raw?: any
}

/**
 * Normalizes any phone number into standard 91XXXXXXXXXX format for Fonada / Meta WhatsApp
 */
export function normalizeFonadaPhone(phone: string): { fullPhone: string; isValid: boolean } {
  const rawPhone = String(phone || "").replace(/[^0-9]/g, "")
  const tenDigit = rawPhone.slice(-10)
  if (tenDigit.length < 10) {
    return { fullPhone: "", isValid: false }
  }
  return { fullPhone: `91${tenDigit}`, isValid: true }
}

/**
 * Parses response from Fonada WhatsApp message sender API and handles standard Meta/Fonada error codes:
 * - 131047: 24-hour service window closed
 * - 131026: Invalid / undeliverable phone number
 * - 133000 / 130429: Rate limit hit
 */
export function parseFonadaSenderResponse(
  status: number,
  statusText: string,
  data: any
): FonadaSenderResponse {
  let errorCode: string | undefined = undefined
  let errorMessage: string = ""

  if (data?.error && typeof data.error === "object") {
    errorCode = data.error.code?.toString() || data.error.error_subcode?.toString()
    errorMessage = data.error.message || data.error.error_user_msg || JSON.stringify(data.error)
  } else if (typeof data?.error === "string") {
    errorMessage = data.error
    errorCode = data.code?.toString() || data.errorCode?.toString() || data.error_code?.toString()
  } else if (data?.message) {
    errorMessage = typeof data.message === "string" ? data.message : JSON.stringify(data.message)
    errorCode = data.code?.toString() || data.errorCode?.toString()
  } else if (status >= 400) {
    errorMessage = statusText || `HTTP ${status}`
  }

  // Look for error codes like #131047 or code: 131047 in string
  if (!errorCode && errorMessage) {
    const match = errorMessage.match(/#(\d+)/) || errorMessage.match(/code\s*[:=]?\s*(\d+)/i)
    if (match) errorCode = match[1]
  }

  // Provide enhanced actionable diagnostics for standard Meta/Fonada codes
  if (errorCode === "131047") {
    errorMessage = `24-hour customer session window expired (Meta code 131047). A template message must be used to re-engage: ${errorMessage}`
  } else if (errorCode === "131026") {
    errorMessage = `Recipient phone number is not a valid WhatsApp user (Meta code 131026): ${errorMessage}`
  } else if (errorCode === "133000" || errorCode === "130429") {
    errorMessage = `WhatsApp Cloud API rate limit exceeded (Meta code ${errorCode}): ${errorMessage}`
  }

  const isSuccess = status >= 200 && status < 300 && data?.success !== false && !data?.error
  if (!isSuccess) {
    return {
      success: false,
      error: errorMessage || "Failed to dispatch message via Fonada",
      errorCode,
      raw: data,
    }
  }

  const messageId =
    data?.data?.message_id ||
    data?.message_id ||
    data?.data?.id ||
    data?.id ||
    (Array.isArray(data?.messages) && data.messages[0]?.id) ||
    `fonada_${Date.now()}`

  return {
    success: true,
    messageId,
    raw: data,
  }
}

/**
 * Send single 2-way live chat message via modern Fonada AI WhatsApp message sender
 * Works within the 24-hour customer session window
 */
export async function sendFonadaDirectMessage(params: {
  phone: string
  text: string
  accountId?: string
  apiToken?: string
}): Promise<FonadaSenderResponse> {
  const { fullPhone, isValid } = normalizeFonadaPhone(params.phone)
  if (!isValid) {
    return {
      success: false,
      error: `Invalid phone number: ${params.phone}`,
      errorCode: "131026",
    }
  }

  const accountId = params.accountId || FONADA_AI_HANVA_ACCOUNT_ID
  const token = params.apiToken || FONADA_AI_DEFAULT_TOKEN

  try {
    const res = await fetch(FONADA_AI_MESSAGE_SENDER_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        account_id: accountId,
        to: fullPhone,
        message: {
          type: "text",
          text: {
            body: params.text,
          },
        },
      }),
    })

    const text = await res.text()
    let data: any = null
    try {
      data = JSON.parse(text)
    } catch {
      data = { raw: text }
    }

    return parseFonadaSenderResponse(res.status, res.statusText, data)
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Failed to dispatch message via Fonada",
    }
  }
}

/**
 * Send interactive button message via Fonada AI WhatsApp message sender
 * Supports up to 3 quick reply buttons (Meta max 20 chars per button title)
 */
export async function sendFonadaInteractiveMessage(params: {
  phone: string
  bodyText: string
  buttons: { id: string; title: string }[]
  accountId?: string
  apiToken?: string
}): Promise<FonadaSenderResponse> {
  const { fullPhone, isValid } = normalizeFonadaPhone(params.phone)
  if (!isValid) {
    return {
      success: false,
      error: `Invalid phone number: ${params.phone}`,
      errorCode: "131026",
    }
  }

  const accountId = params.accountId || FONADA_AI_HANVA_ACCOUNT_ID
  const token = params.apiToken || FONADA_AI_DEFAULT_TOKEN

  const buttonsPayload = (params.buttons || []).slice(0, 3).map((b) => ({
    type: "reply",
    reply: {
      id: String(b.id),
      title: String(b.title).slice(0, 20),
    },
  }))

  const payload = {
    account_id: accountId,
    to: fullPhone,
    message: {
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: params.bodyText },
        action: {
          buttons: buttonsPayload,
        },
      },
    },
  }

  try {
    const res = await fetch(FONADA_AI_MESSAGE_SENDER_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    })

    const text = await res.text()
    let data: any = null
    try {
      data = JSON.parse(text)
    } catch {
      data = { raw: text }
    }

    return parseFonadaSenderResponse(res.status, res.statusText, data)
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Network error sending interactive message via Fonada",
    }
  }
}

/**
 * Send PDF / Document message via Fonada AI WhatsApp message sender
 */
export async function sendFonadaDocumentMessage(params: {
  phone: string
  documentUrl: string
  filename?: string
  caption?: string
  accountId?: string
  apiToken?: string
}): Promise<FonadaSenderResponse> {
  const { fullPhone, isValid } = normalizeFonadaPhone(params.phone)
  if (!isValid) {
    return {
      success: false,
      error: `Invalid phone number: ${params.phone}`,
      errorCode: "131026",
    }
  }

  const accountId = params.accountId || FONADA_AI_HANVA_ACCOUNT_ID
  const token = params.apiToken || FONADA_AI_DEFAULT_TOKEN

  const payload = {
    account_id: accountId,
    to: fullPhone,
    message: {
      type: "document",
      document: {
        link: params.documentUrl,
        filename: params.filename || "document.pdf",
        caption: params.caption || "",
      },
    },
  }

  try {
    const res = await fetch(FONADA_AI_MESSAGE_SENDER_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    })

    const text = await res.text()
    let data: any = null
    try {
      data = JSON.parse(text)
    } catch {
      data = { raw: text }
    }

    return parseFonadaSenderResponse(res.status, res.statusText, data)
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Network error sending document message via Fonada",
    }
  }
}

/**
 * Send Image message via Fonada AI WhatsApp message sender
 */
export async function sendFonadaImageMessage(params: {
  phone: string
  imageUrl: string
  caption?: string
  accountId?: string
  apiToken?: string
}): Promise<FonadaSenderResponse> {
  const { fullPhone, isValid } = normalizeFonadaPhone(params.phone)
  if (!isValid) {
    return {
      success: false,
      error: `Invalid phone number: ${params.phone}`,
      errorCode: "131026",
    }
  }

  const accountId = params.accountId || FONADA_AI_HANVA_ACCOUNT_ID
  const token = params.apiToken || FONADA_AI_DEFAULT_TOKEN

  const payload = {
    account_id: accountId,
    to: fullPhone,
    message: {
      type: "image",
      image: {
        link: params.imageUrl,
        caption: params.caption || "",
      },
    },
  }

  try {
    const res = await fetch(FONADA_AI_MESSAGE_SENDER_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    })

    const text = await res.text()
    let data: any = null
    try {
      data = JSON.parse(text)
    } catch {
      data = { raw: text }
    }

    return parseFonadaSenderResponse(res.status, res.statusText, data)
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Network error sending image message via Fonada",
    }
  }
}

