export type StaffSplitSecondMethod = "upi" | "card" | "wallet"
export type StaffPaymentMode = "upi" | "cash" | "card" | "wallet" | "split"

export interface StaffCouponLike {
  code?: string
  discount_type: string
  discount_value: number
  min_order_amount?: number
  max_discount?: number | null
}

/** Round any currency figure cleanly to 2 decimal places. */
export function roundCurrency(value: number): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return 0
  return Math.round(num * 100) / 100
}

/** Resolve the effective maximum manual discount % for a staff member. */
export function resolveEffectiveDiscountPercent(
  canApplyDiscounts: boolean,
  staffMaxPercent: number,
  storeLimitPercent: number,
): number {
  const storeCap = Math.max(0, Math.min(100, Number(storeLimitPercent) || 0))
  if (!canApplyDiscounts) return 0
  const staffCap = Math.max(0, Math.min(100, Number(staffMaxPercent) || 0))
  return staffCap > 0 ? Math.min(staffCap, storeCap) : storeCap
}

/**
 * Validate and resolve the manual/membership discount allowed for a staff bill.
 * Even when ad-hoc staff discounts are turned off, verified active customer membership
 * benefits remain honored up to the membership tier rate.
 */
export function resolveAuthorizedManualDiscount(params: {
  requestedDiscount: number
  subtotal: number
  canApplyDiscounts: boolean
  effectiveMaxDiscountPercent: number
  membershipDiscountPercent?: number
}): {
  allowed: boolean
  maxAllowedDiscount: number
  appliedDiscount: number
  membershipCapRs: number
  errorMessage?: string
} {
  const subtotal = Math.max(0, Number(params.subtotal) || 0)
  const requested = Math.max(0, roundCurrency(params.requestedDiscount || 0))
  const memPct = Math.max(0, Math.min(100, Number(params.membershipDiscountPercent) || 0))
  const membershipCapRs = roundCurrency((subtotal * memPct) / 100)
  const staffCapRs = params.canApplyDiscounts
    ? roundCurrency((subtotal * Math.max(0, Math.min(100, params.effectiveMaxDiscountPercent || 0))) / 100)
    : 0
  const maxAllowedDiscount = Math.max(staffCapRs, membershipCapRs)

  if (!params.canApplyDiscounts) {
    if (membershipCapRs > 0 && requested > 0) {
      return {
        allowed: true,
        maxAllowedDiscount: membershipCapRs,
        appliedDiscount: Math.min(requested, membershipCapRs),
        membershipCapRs,
      }
    }
    return {
      allowed: true,
      maxAllowedDiscount: membershipCapRs,
      appliedDiscount: 0,
      membershipCapRs,
    }
  }

  if (requested > maxAllowedDiscount + 0.01) {
    const effectivePct = Math.max(params.effectiveMaxDiscountPercent || 0, memPct)
    return {
      allowed: false,
      maxAllowedDiscount,
      appliedDiscount: maxAllowedDiscount,
      membershipCapRs,
      errorMessage: `Your discount limit is ${effectivePct}% (max ₹${maxAllowedDiscount.toFixed(0)}).`,
    }
  }

  return {
    allowed: true,
    maxAllowedDiscount,
    appliedDiscount: Math.min(requested, subtotal),
    membershipCapRs,
  }
}

/** Calculate coupon discount & minimum order eligibility identically to checkout POS. */
export function calculateCouponDiscount(
  coupon: StaffCouponLike | null | undefined,
  subtotal: number,
): { eligible: boolean; discount: number; reason?: string } {
  if (!coupon) return { eligible: false, discount: 0 }
  const safeSubtotal = Math.max(0, Number(subtotal) || 0)
  const minOrder = Math.max(0, Number(coupon.min_order_amount) || 0)

  if (safeSubtotal < minOrder) {
    return {
      eligible: false,
      discount: 0,
      reason: `Minimum bill ₹${minOrder.toFixed(0)} required for ${coupon.code || "this coupon"}.`,
    }
  }

  const rawDiscount =
    coupon.discount_type === "percentage"
      ? (safeSubtotal * (Number(coupon.discount_value) || 0)) / 100
      : Number(coupon.discount_value) || 0

  const maxCap = coupon.max_discount != null && Number(coupon.max_discount) > 0
    ? Number(coupon.max_discount)
    : Infinity

  const discount = roundCurrency(Math.min(Math.max(0, rawDiscount), maxCap, safeSubtotal))
  return { eligible: true, discount }
}

/** Calculate max redeemable loyalty points (1 point = ₹1, matching POS). */
export function calculateMaxLoyaltyRedemption(params: {
  availablePoints: number
  amountBeforeLoyalty: number
  isActive: boolean
  maxRedemptionPercent: number
  minimumOrderAmount: number
}): { eligible: boolean; maxPoints: number; reason?: string } {
  const available = Math.max(0, Math.floor(Number(params.availablePoints) || 0))
  const due = Math.max(0, Number(params.amountBeforeLoyalty) || 0)
  const minOrder = Math.max(0, Number(params.minimumOrderAmount) || 0)
  const capPct = Math.max(0, Math.min(100, Number(params.maxRedemptionPercent) || 50))

  if (!params.isActive) {
    return { eligible: false, maxPoints: 0, reason: "Loyalty redemption is disabled." }
  }
  if (available <= 0) {
    return { eligible: false, maxPoints: 0, reason: "Client has 0 loyalty points." }
  }
  if (minOrder > 0 && due < minOrder) {
    return {
      eligible: false,
      maxPoints: 0,
      reason: `Minimum payable ₹${minOrder.toFixed(0)} needed to redeem points.`,
    }
  }

  const maxByPct = Math.max(0, Math.floor(due * (capPct / 100)))
  const maxPoints = Math.min(available, maxByPct, Math.floor(due))
  return {
    eligible: maxPoints > 0,
    maxPoints,
    reason: maxPoints > 0 ? undefined : "Order total too low to redeem points.",
  }
}

/** Calculate GST & final payable totals identically to finalizeCheckout. */
export function calculateStaffBillTotals(params: {
  items: Array<{ price: number; quantity: number }>
  taxRate: number
  taxInclusive: boolean
  couponDiscount?: number
  manualDiscount?: number
  giftCardDiscount?: number
  loyaltyDiscount?: number
}): {
  subtotal: number
  totalDiscount: number
  netSubtotal: number
  gstAmount: number
  amountBeforeRedemptions: number
  total: number
} {
  const subtotal = roundCurrency(
    (params.items || []).reduce(
      (sum, item) => sum + Math.max(0, Number(item.price) || 0) * Math.max(1, Number(item.quantity) || 1),
      0,
    ),
  )

  const couponDisc = Math.max(0, Number(params.couponDiscount) || 0)
  const manualDisc = Math.max(0, Number(params.manualDiscount) || 0)
  const totalDiscount = roundCurrency(Math.min(subtotal, couponDisc > 0 ? couponDisc : manualDisc))
  const netSubtotal = Math.max(0, roundCurrency(subtotal - totalDiscount))

  const rate = Math.max(0, Number(params.taxRate) || 0)
  let gstAmount = 0
  if (params.taxInclusive) {
    const baseAmount = rate > 0 ? netSubtotal / (1 + rate / 100) : netSubtotal
    gstAmount = roundCurrency(netSubtotal - baseAmount)
  } else {
    gstAmount = roundCurrency((netSubtotal * rate) / 100)
  }

  const amountBeforeRedemptions = params.taxInclusive
    ? netSubtotal
    : roundCurrency(netSubtotal + gstAmount)

  const giftCardDisc = Math.max(0, Number(params.giftCardDiscount) || 0)
  const loyaltyDisc = Math.max(0, Number(params.loyaltyDiscount) || 0)
  const total = Math.max(0, roundCurrency(amountBeforeRedemptions - giftCardDisc - loyaltyDisc))

  return {
    subtotal,
    totalDiscount,
    netSubtotal,
    gstAmount,
    amountBeforeRedemptions,
    total,
  }
}

/** Build split payment payload compatible with finalizeCheckout wallet + cash sync. */
export function buildSplitPaymentPayload(params: {
  total: number
  cashAmount: number
  secondMethod: StaffSplitSecondMethod
}): {
  valid: boolean
  error?: string
  cashPortion: number
  secondPortion: number
  paymentMethodLabel: string
  splitSecondMethod: StaffSplitSecondMethod
  paymentSplits: Array<{ method: string; amount: number }>
} {
  const total = Math.max(0, roundCurrency(params.total))
  const cashPortion = roundCurrency(Math.max(0, Number(params.cashAmount) || 0))
  const secondPortion = Math.max(0, roundCurrency(total - cashPortion))

  if (total > 0 && (cashPortion <= 0 || secondPortion <= 0)) {
    return {
      valid: false,
      error: "Split Pay requires both Cash and the second payment mode to be greater than ₹0.",
      cashPortion,
      secondPortion,
      paymentMethodLabel: "split",
      splitSecondMethod: params.secondMethod,
      paymentSplits: [],
    }
  }

  const secondLabel =
    params.secondMethod === "upi" ? "UPI" : params.secondMethod === "card" ? "Card" : "Wallet"
  const fmt = (n: number) => (Number.isInteger(n) ? n.toFixed(0) : n.toFixed(2))

  return {
    valid: true,
    cashPortion,
    secondPortion,
    paymentMethodLabel: `split (Cash: ₹${fmt(cashPortion)}, ${secondLabel}: ₹${fmt(secondPortion)})`,
    splitSecondMethod: params.secondMethod,
    paymentSplits: [
      { method: "cash", amount: cashPortion },
      { method: params.secondMethod, amount: secondPortion },
    ],
  }
}

/** Build a WhatsApp share link for a generated digital bill. */
export function buildStaffWhatsAppReceiptUrl(params: {
  phone?: string
  salonName: string
  customerName: string
  invoiceNumber: string
  total: number
  shareToken?: string
  origin?: string
}): string {
  const digits = String(params.phone || "").replace(/\D/g, "")
  const waPhone = digits.length === 10 ? `91${digits}` : digits
  const cleanOrigin = (params.origin || "")
    .replace(/\/$/, "")
    .replace(/^(https?:\/\/)staff\./i, "$1")
  const receiptUrl =
    params.shareToken && cleanOrigin
      ? `${cleanOrigin}/inv/${params.shareToken}`
      : params.shareToken
      ? `https://biz.hanva.in/inv/${params.shareToken}`
      : ""

  const lines = [
    `Hello *${params.customerName || "Valued Client"}*! ✨`,
    ``,
    `Thank you for visiting *${params.salonName || "our salon"}*. Here is your bill summary:`,
    `🧾 Invoice: *${params.invoiceNumber}*`,
    `💰 Total Paid: *₹${roundCurrency(params.total).toLocaleString("en-IN")}*`,
    ...(receiptUrl ? [`🔗 View Digital Bill: ${receiptUrl}`] : []),
    ``,
    `We look forward to seeing you again! 🌸`,
  ].join("\n")

  const encoded = encodeURIComponent(lines)
  return waPhone ? `https://wa.me/${waPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`
}
