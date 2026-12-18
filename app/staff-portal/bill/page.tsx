"use client"

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  getStaffBillingData,
  searchStaffBillingCustomers,
  createStaffBillingCustomer,
  getStaffCustomerPerks,
  lookupStaffGiftCard,
  finalizeStaffSale,
  type StaffBillingCatalogItem,
  type StaffBillingCustomer,
  type StaffCustomerPerks,
  type FinalizeStaffSaleResult,
} from "@/app/actions/staff-billing"
import {
  buildSplitPaymentPayload,
  buildStaffWhatsAppReceiptUrl,
  calculateCouponDiscount,
  calculateMaxLoyaltyRedemption,
  calculateStaffBillTotals,
  roundCurrency,
  type StaffPaymentMode,
  type StaffSplitSecondMethod,
} from "@/lib/staff-billing-utils"
import { isUnknownCustomerName } from "@/lib/customer-validation"
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  Banknote,
  Check,
  CheckCircle2,
  CreditCard,
  Crown,
  ExternalLink,
  Gift,
  Loader2,
  Lock,
  MessageCircle,
  Minus,
  Package,
  Percent,
  Phone,
  Plus,
  Receipt,
  Scissors,
  Search,
  ShieldAlert,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Split,
  Tag,
  Trash2,
  User,
  UserPlus,
  Users,
  Wallet,
  X,
} from "lucide-react"

interface StaffSplitMember {
  id: number
  name: string
  split_percentage: number
}

interface BillCartItem {
  uid: string
  id: number
  name: string
  price: number
  quantity: number
  type: "service" | "product" | "package" | "membership"
  staff_id: number
  staff_name: string
  staff_members: StaffSplitMember[]
  is_quick_add?: boolean
}

interface CouponOption {
  id: number
  code: string
  name: string
  description: string
  discount_type: string
  discount_value: number
  min_order_amount: number
  max_discount?: number | null
}

interface StaffMemberOption {
  id: number
  name: string
  role: string
}

interface RecentBillRow {
  id: number
  invoice_number: string
  amount: number
  payment_method: string
  share_token: string
  customer_name: string
  customer_phone: string
  billing_source: string
  created_at: string
}

function generateIdempotencyKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `sb_${crypto.randomUUID()}`
  }
  return `sb_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

function formatINR(value: number) {
  return `₹${roundCurrency(value).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
}

function formatBillTime(iso: string) {
  try {
    return new Date(iso).toLocaleTimeString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
  } catch {
    return ""
  }
}

export default function StaffBillingPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 flex flex-col items-center justify-center min-h-[55vh] text-slate-500 gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-emerald-600" />
          <p className="text-xs font-semibold">Loading Staff POS...</p>
        </div>
      }
    >
      <StaffBillingContent />
    </Suspense>
  )
}

function StaffBillingContent() {
  const router = useRouter()
  const pathname = usePathname() || ""
  const searchParams = useSearchParams()
  const prefix = pathname.startsWith("/staff-portal") ? "/staff-portal" : ""
  const bookingIdParam = searchParams.get("booking_id")

  // Bootstrap & portal state
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [billingData, setBillingData] = useState<any>(null)
  const [activeView, setActiveView] = useState<"create" | "history">("create")
  const [step, setStep] = useState<"build" | "pay" | "receipt">("build")

  // Toast notification state
  const [toast, setToast] = useState<{ type: "error" | "success"; text: string } | null>(null)
  const toastTimerRef = useRef<any>(null)
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])
  const showToast = useCallback((text: string, type: "error" | "success" = "success") => {
    setToast({ type, text })
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(null), 3500)
  }, [])

  // Booking context guard
  const [activeBookingId, setActiveBookingId] = useState<number | undefined>(undefined)
  const [paidBookingBanner, setPaidBookingBanner] = useState<{
    bookingLabel: string
    invoiceNumber: string
    shareToken: string
    amount: number
  } | null>(null)

  // Client & Perks
  const [selectedCustomer, setSelectedCustomer] = useState<StaffBillingCustomer | null>(null)
  const [customerPerks, setCustomerPerks] = useState<StaffCustomerPerks>({
    walletBalance: 0,
    loyaltyPoints: 0,
    membership: null,
  })
  const [loadingPerks, setLoadingPerks] = useState(false)

  // Client drawer state
  const [clientSheetOpen, setClientSheetOpen] = useState(false)
  const [clientSheetTab, setClientSheetTab] = useState<"search" | "new">("search")
  const [clientQuery, setClientQuery] = useState("")
  const [clientResults, setClientResults] = useState<StaffBillingCustomer[]>([])
  const [searchingClients, setSearchingClients] = useState(false)
  const [newCustName, setNewCustName] = useState("")
  const [newCustPhone, setNewCustPhone] = useState("")
  const [newCustGender, setNewCustGender] = useState<"female" | "male" | "other">("female")
  const [creatingClient, setCreatingClient] = useState(false)

  // Catalog & Cart
  const [catalogTab, setCatalogTab] = useState<"service" | "product" | "package" | "membership">("service")
  const [catalogSearch, setCatalogSearch] = useState("")
  const [cart, setCart] = useState<BillCartItem[]>([])
  const [cartExpanded, setCartExpanded] = useState(true)

  // Custom item modal
  const [customModalOpen, setCustomModalOpen] = useState(false)
  const [customName, setCustomName] = useState("")
  const [customPrice, setCustomPrice] = useState("")
  const [customType, setCustomType] = useState<"service" | "product">("service")

  // Staff split modal
  const [splitTargetUid, setSplitTargetUid] = useState<string | null>(null)
  const [splitDraft, setSplitDraft] = useState<StaffSplitMember[]>([])

  // Discounts, coupons, gift cards, loyalty
  const [applyMembershipDiscount, setApplyMembershipDiscount] = useState(true)
  const [appliedCoupon, setAppliedCoupon] = useState<CouponOption | null>(null)
  const [manualCouponCode, setManualCouponCode] = useState("")
  const [manualDiscountMode, setManualDiscountMode] = useState<"percent" | "amount">("percent")
  const [manualDiscountInput, setManualDiscountInput] = useState("")

  const [giftCardInput, setGiftCardInput] = useState("")
  const [lookingUpGiftCard, setLookingUpGiftCard] = useState(false)
  const [appliedGiftCard, setAppliedGiftCard] = useState<{ code: string; balance: number; amount: number } | null>(null)

  const [redeemLoyalty, setRedeemLoyalty] = useState(false)
  const [loyaltyPointsInput, setLoyaltyPointsInput] = useState(0)
  const [billNote, setBillNote] = useState("")

  // Payment state
  const [paymentMode, setPaymentMode] = useState<StaffPaymentMode>("upi")
  const [splitCashInput, setSplitCashInput] = useState("")
  const [splitSecondMethod, setSplitSecondMethod] = useState<StaffSplitSecondMethod>("upi")
  const [submitting, setSubmitting] = useState(false)
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey())

  // Final receipt snapshot
  const [receipt, setReceipt] = useState<{
    result: FinalizeStaffSaleResult
    customer: StaffBillingCustomer
    paymentLabel: string
    itemsCount: number
  } | null>(null)

  const loadPerksForCustomer = useCallback(async (custId: number) => {
    setLoadingPerks(true)
    try {
      const perks = await getStaffCustomerPerks(custId)
      setCustomerPerks(perks)
      setApplyMembershipDiscount(Boolean(perks.membership?.discount_percentage))
    } catch {
      setCustomerPerks({ walletBalance: 0, loyaltyPoints: 0, membership: null })
    } finally {
      setLoadingPerks(false)
    }
  }, [])

  const bootstrapBilling = useCallback(
    async (bId?: number) => {
      try {
        setLoading(true)
        setLoadError(null)
        const res = await getStaffBillingData(bId)
        setBillingData(res)

        if (res?.authorized && res?.bookingPrefill) {
          const bp = res.bookingPrefill
          if (bp.alreadyPaidInvoice) {
            setPaidBookingBanner({
              bookingLabel: bp.bookingNumber || `#${bp.bookingId}`,
              invoiceNumber: bp.alreadyPaidInvoice.invoice_number,
              shareToken: bp.alreadyPaidInvoice.share_token,
              amount: bp.alreadyPaidInvoice.amount,
            })
            setActiveBookingId(undefined)
          } else {
            setPaidBookingBanner(null)
            setActiveBookingId(bp.bookingId)
          }

          if (bp.customer) {
            setSelectedCustomer(bp.customer)
            loadPerksForCustomer(bp.customer.id)
          }

          if (Array.isArray(bp.items) && bp.items.length > 0 && !bp.alreadyPaidInvoice) {
            const loadedCart: BillCartItem[] = bp.items.map((it: any, idx: number) => {
              const sId = Number(it.staff_id || res.staff?.id || 0)
              const sName = String(it.staff_name || res.staff?.name || "Staff")
              return {
                uid: `bk_${it.id}_${idx}`,
                id: Number(it.id),
                name: String(it.name),
                price: Number(it.price || 0),
                quantity: Math.max(1, Number(it.quantity || 1)),
                type: it.type || "service",
                staff_id: sId,
                staff_name: sName,
                staff_members: [{ id: sId, name: sName, split_percentage: 100 }],
              }
            })
            setCart(loadedCart)
          }
          if (bp.notes) setBillNote(bp.notes)
        }
      } catch (err: any) {
        setLoadError(err?.message || "Failed to load Staff POS")
      } finally {
        setLoading(false)
      }
    },
    [loadPerksForCustomer],
  )

  useEffect(() => {
    const parsedBooking = bookingIdParam ? Number(bookingIdParam) : undefined
    bootstrapBilling(parsedBooking && !Number.isNaN(parsedBooking) ? parsedBooking : undefined)
  }, [bookingIdParam, bootstrapBilling])

  // Customer search debounce when sheet opens
  useEffect(() => {
    if (!clientSheetOpen || clientSheetTab !== "search") return
    let active = true
    const t = setTimeout(async () => {
      setSearchingClients(true)
      try {
        const list = await searchStaffBillingCustomers(clientQuery)
        if (active) setClientResults(list)
      } catch {
        if (active) setClientResults([])
      } finally {
        if (active) setSearchingClients(false)
      }
    }, clientQuery ? 220 : 0)
    return () => {
      active = false
      clearTimeout(t)
    }
  }, [clientSheetOpen, clientSheetTab, clientQuery])

  // Policy & lists from server
  const policy = billingData?.policy || {
    taxRate: 18,
    taxInclusive: true,
    storeDiscountLimit: 100,
    canApplyDiscounts: false,
    effectiveMaxDiscountPercent: 0,
  }
  const loyaltySettings = billingData?.loyaltySettings || {
    is_active: false,
    earn_on_purchase_enabled: false,
    points_per_rupee: 1,
    max_redemption_percent: 50,
    minimum_order_amount: 100,
  }
  const staffProfile = billingData?.staff || { id: 0, name: "Staff", role: "Stylist" }
  const staffList: StaffMemberOption[] = billingData?.staffList || []
  const couponsList: CouponOption[] = billingData?.coupons || []
  const recentBills: RecentBillRow[] = billingData?.recentBills || []

  // Subtotal before discounts
  const cartSubtotal = useMemo(
    () =>
      roundCurrency(
        cart.reduce((sum, it) => sum + Math.max(0, Number(it.price) || 0) * Math.max(1, it.quantity || 1), 0),
      ),
    [cart],
  )
  const totalCartItems = useMemo(() => cart.reduce((sum, it) => sum + Math.max(1, it.quantity || 1), 0), [cart])

  // Discounts math
  const couponEval = useMemo(
    () => calculateCouponDiscount(appliedCoupon, cartSubtotal),
    [appliedCoupon, cartSubtotal],
  )
  const couponDiscount = couponEval.eligible ? couponEval.discount : 0

  const membershipPct =
    !appliedCoupon && applyMembershipDiscount && customerPerks.membership?.discount_percentage
      ? Number(customerPerks.membership.discount_percentage)
      : 0

  const maxStaffManualRs = policy.canApplyDiscounts
    ? roundCurrency((cartSubtotal * Number(policy.effectiveMaxDiscountPercent || 0)) / 100)
    : 0

  const manualTypedRs = useMemo(() => {
    if (!policy.canApplyDiscounts || appliedCoupon) return 0
    const raw = Math.max(0, Number(manualDiscountInput) || 0)
    if (raw <= 0) return 0
    if (manualDiscountMode === "percent") {
      const cappedPct = Math.min(raw, Number(policy.effectiveMaxDiscountPercent || 0))
      return roundCurrency((cartSubtotal * cappedPct) / 100)
    }
    return roundCurrency(Math.min(raw, maxStaffManualRs, cartSubtotal))
  }, [
    policy.canApplyDiscounts,
    policy.effectiveMaxDiscountPercent,
    appliedCoupon,
    manualDiscountInput,
    manualDiscountMode,
    cartSubtotal,
    maxStaffManualRs,
  ])

  const membershipRs = roundCurrency((cartSubtotal * membershipPct) / 100)
  // Manual/membership discount is superseded if a coupon is active (matches checkout POS)
  const effectiveManualDiscount = appliedCoupon ? 0 : Math.max(manualTypedRs, membershipRs)

  // Totals BEFORE redemptions (Gift Card & Loyalty) so caps are computed cleanly
  const preRedemptionTotals = useMemo(
    () =>
      calculateStaffBillTotals({
        items: cart,
        taxRate: Number(policy.taxRate || 0),
        taxInclusive: Boolean(policy.taxInclusive),
        couponDiscount,
        manualDiscount: effectiveManualDiscount,
        giftCardDiscount: 0,
        loyaltyDiscount: 0,
      }),
    [cart, policy.taxRate, policy.taxInclusive, couponDiscount, effectiveManualDiscount],
  )

  const effectiveGiftCardAmount = useMemo(() => {
    if (!appliedGiftCard) return 0
    return roundCurrency(Math.min(appliedGiftCard.balance, preRedemptionTotals.amountBeforeRedemptions))
  }, [appliedGiftCard, preRedemptionTotals.amountBeforeRedemptions])

  const dueAfterGiftCard = Math.max(0, roundCurrency(preRedemptionTotals.amountBeforeRedemptions - effectiveGiftCardAmount))

  const loyaltyEligibility = useMemo(
    () =>
      calculateMaxLoyaltyRedemption({
        availablePoints: customerPerks.loyaltyPoints,
        amountBeforeLoyalty: dueAfterGiftCard,
        isActive: Boolean(loyaltySettings.is_active),
        maxRedemptionPercent: Number(loyaltySettings.max_redemption_percent || 50),
        minimumOrderAmount: Number(loyaltySettings.minimum_order_amount || 100),
      }),
    [customerPerks.loyaltyPoints, dueAfterGiftCard, loyaltySettings],
  )

  const effectiveLoyaltyPoints = useMemo(() => {
    if (!redeemLoyalty || !loyaltyEligibility.eligible) return 0
    const pts = Math.max(0, Math.floor(Number(loyaltyPointsInput) || loyaltyEligibility.maxPoints))
    return Math.min(pts, loyaltyEligibility.maxPoints)
  }, [redeemLoyalty, loyaltyEligibility, loyaltyPointsInput])

  const billTotals = useMemo(
    () =>
      calculateStaffBillTotals({
        items: cart,
        taxRate: Number(policy.taxRate || 0),
        taxInclusive: Boolean(policy.taxInclusive),
        couponDiscount,
        manualDiscount: effectiveManualDiscount,
        giftCardDiscount: effectiveGiftCardAmount,
        loyaltyDiscount: effectiveLoyaltyPoints,
      }),
    [
      cart,
      policy.taxRate,
      policy.taxInclusive,
      couponDiscount,
      effectiveManualDiscount,
      effectiveGiftCardAmount,
      effectiveLoyaltyPoints,
    ],
  )

  const estimatedPointsEarned = useMemo(() => {
    if (!loyaltySettings.is_active || !loyaltySettings.earn_on_purchase_enabled) return 0
    if (billTotals.total < Number(loyaltySettings.minimum_order_amount || 0)) return 0
    return Math.max(0, Math.floor(billTotals.total * Number(loyaltySettings.points_per_rupee || 1)))
  }, [loyaltySettings, billTotals.total])

  // Split pay live calculation
  const splitPayload = useMemo(() => {
    if (paymentMode !== "split") return null
    return buildSplitPaymentPayload({
      total: billTotals.total,
      cashAmount: Number(splitCashInput) || 0,
      secondMethod: splitSecondMethod,
    })
  }, [paymentMode, billTotals.total, splitCashInput, splitSecondMethod])

  const walletInsufficient =
    (paymentMode === "wallet" && customerPerks.walletBalance < billTotals.total) ||
    (paymentMode === "split" &&
      splitSecondMethod === "wallet" &&
      (splitPayload?.secondPortion || 0) > customerPerks.walletBalance)

  // Filtered catalog list
  const activeCatalogItems: StaffBillingCatalogItem[] = useMemo(() => {
    const map: Record<string, StaffBillingCatalogItem[]> = {
      service: billingData?.services || [],
      product: billingData?.products || [],
      package: billingData?.packages || [],
      membership: billingData?.memberships || [],
    }
    const list = map[catalogTab] || []
    const q = catalogSearch.trim().toLowerCase()
    if (!q) return list
    return list.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        String(item.category || "")
          .toLowerCase()
          .includes(q),
    )
  }, [billingData, catalogTab, catalogSearch])

  // Cart manipulation
  const addCatalogItemToCart = (item: StaffBillingCatalogItem) => {
    setCart((prev) => {
      const existingIdx = prev.findIndex(
        (ci) => ci.id === item.id && ci.type === item.type && !ci.is_quick_add && ci.staff_id === Number(staffProfile.id),
      )
      if (existingIdx >= 0) {
        return prev.map((ci, idx) => (idx === existingIdx ? { ...ci, quantity: ci.quantity + 1 } : ci))
      }
      const primaryId = Number(staffProfile.id)
      const primaryName = String(staffProfile.name || "Staff")
      return [
        ...prev,
        {
          uid: `${item.type}_${item.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          id: item.id,
          name: item.name,
          price: Number(item.price || 0),
          quantity: 1,
          type: item.type,
          staff_id: primaryId,
          staff_name: primaryName,
          staff_members: [{ id: primaryId, name: primaryName, split_percentage: 100 }],
        },
      ]
    })
  }

  const updateCartQuantity = (uid: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => (item.uid === uid ? { ...item, quantity: item.quantity + delta } : item))
        .filter((item) => item.quantity > 0),
    )
  }

  const removeCartItem = (uid: string) => {
    setCart((prev) => prev.filter((item) => item.uid !== uid))
  }

  const handleAddCustomItem = (e: React.FormEvent) => {
    e.preventDefault()
    const clean = customName.trim()
    const parsedPrice = Number(customPrice)
    if (!clean) {
      showToast("Enter item name", "error")
      return
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      showToast("Enter a valid price", "error")
      return
    }
    const tempId = -(Math.floor(Math.random() * 1_000_000_000) + 1)
    const primaryId = Number(staffProfile.id)
    const primaryName = String(staffProfile.name || "Staff")
    setCart((prev) => [
      ...prev,
      {
        uid: `custom_${tempId}_${Date.now()}`,
        id: tempId,
        name: clean,
        price: parsedPrice,
        quantity: 1,
        type: customType,
        staff_id: primaryId,
        staff_name: primaryName,
        staff_members: [{ id: primaryId, name: primaryName, split_percentage: 100 }],
        is_quick_add: true,
      },
    ])
    setCustomName("")
    setCustomPrice("")
    setCustomModalOpen(false)
    showToast(`Added "${clean}"`, "success")
  }

  // Co-stylist credit & split editor
  const openSplitModal = (item: BillCartItem) => {
    setSplitTargetUid(item.uid)
    setSplitDraft(item.staff_members.map((m) => ({ ...m })))
  }

  const toggleCoStylist = (member: StaffMemberOption) => {
    setSplitDraft((prev) => {
      const exists = prev.some((m) => m.id === member.id)
      let next: StaffSplitMember[]
      if (exists) {
        if (prev.length === 1) return prev // Keep at least 1 attributed staff
        next = prev.filter((m) => m.id !== member.id)
      } else {
        next = [...prev, { id: member.id, name: member.name, split_percentage: 0 }]
      }
      // Auto-rebalance evenly cleanly
      const even = Math.floor((100 / next.length) * 100) / 100
      return next.map((m, idx) => ({
        ...m,
        split_percentage:
          idx === next.length - 1 ? roundCurrency(100 - even * (next.length - 1)) : even,
      }))
    })
  }

  const saveSplitModal = () => {
    if (!splitTargetUid || splitDraft.length === 0) return
    const totalPct = roundCurrency(splitDraft.reduce((s, m) => s + (Number(m.split_percentage) || 0), 0))
    if (Math.abs(totalPct - 100) > 0.5) {
      showToast("Split percentages must total 100%", "error")
      return
    }
    const primary = splitDraft[0]
    const labelName =
      splitDraft.length === 1
        ? primary.name
        : `${primary.name} +${splitDraft.length - 1}`

    setCart((prev) =>
      prev.map((item) =>
        item.uid === splitTargetUid
          ? {
              ...item,
              staff_id: primary.id,
              staff_name: labelName,
              staff_members: splitDraft.map((m) => ({
                id: m.id,
                name: m.name,
                split_percentage: Number(m.split_percentage),
              })),
            }
          : item,
      ),
    )
    setSplitTargetUid(null)
  }

  // Client create & select
  const resetClientPerksState = () => {
    setRedeemLoyalty(false)
    setLoyaltyPointsInput(0)
    setManualDiscountInput("")
  }

  const handleSelectClient = (cust: StaffBillingCustomer) => {
    resetClientPerksState()
    setSelectedCustomer(cust)
    setClientSheetOpen(false)
    loadPerksForCustomer(cust.id)
  }

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanName = newCustName.trim().toUpperCase()
    const digits = newCustPhone.replace(/\D/g, "")
    if (!cleanName || isUnknownCustomerName(cleanName)) {
      showToast("Enter the client's real name", "error")
      return
    }
    if (digits.length < 10) {
      showToast("Enter a valid 10-digit mobile number", "error")
      return
    }
    try {
      setCreatingClient(true)
      const res = await createStaffBillingCustomer({
        full_name: cleanName,
        phone_number: digits,
        gender: newCustGender,
      })
      if (!res.success || !res.customer) {
        showToast(res.message || "Could not save client", "error")
        return
      }
      resetClientPerksState()
      setSelectedCustomer(res.customer)
      setClientSheetOpen(false)
      setNewCustName("")
      setNewCustPhone("")
      loadPerksForCustomer(res.customer.id)
      showToast(`Selected ${res.customer.full_name}`, "success")
    } catch (err: any) {
      showToast(err?.message || "Failed to add client", "error")
    } finally {
      setCreatingClient(false)
    }
  }

  // Coupon & Gift Card handlers
  const handleApplyCouponCode = () => {
    const clean = manualCouponCode.trim().toUpperCase()
    if (!clean) return
    const match = couponsList.find((c) => c.code.toUpperCase() === clean)
    if (!match) {
      showToast(`Coupon "${clean}" not found or expired`, "error")
      return
    }
    const check = calculateCouponDiscount(match, cartSubtotal)
    if (!check.eligible) {
      showToast(check.reason || "Order does not meet coupon minimum", "error")
      return
    }
    setAppliedCoupon(match)
    setManualCouponCode("")
    showToast(`Applied ${match.code} (-${formatINR(check.discount)})`, "success")
  }

  const handleApplyGiftCard = async () => {
    const code = giftCardInput.trim().toUpperCase()
    if (!code) return
    try {
      setLookingUpGiftCard(true)
      const res = await lookupStaffGiftCard(code)
      if (!res.success || !res.code || !res.balance) {
        showToast(res.message || "Invalid or empty gift card", "error")
        return
      }
      const maxUsable = roundCurrency(Math.min(res.balance, preRedemptionTotals.amountBeforeRedemptions))
      setAppliedGiftCard({ code: res.code, balance: res.balance, amount: maxUsable })
      setGiftCardInput("")
      showToast(`Gift card ${res.code} verified (Bal: ${formatINR(res.balance)})`, "success")
    } catch (err: any) {
      showToast(err?.message || "Gift card lookup failed", "error")
    } finally {
      setLookingUpGiftCard(false)
    }
  }

  const handleProceedToPay = () => {
    if (!selectedCustomer || selectedCustomer.id <= 0) {
      showToast("Please select or add the client first", "error")
      setClientSheetTab("search")
      setClientSheetOpen(true)
      return
    }
    if (cart.length === 0) {
      showToast("Add at least one service or product first", "error")
      return
    }
    // Pre-fill a sensible 50/50 cash split default if switching to split later
    if (!splitCashInput && billTotals.total > 1) {
      setSplitCashInput(String(Math.floor(billTotals.total / 2)))
    }
    setStep("pay")
  }

  const handleSubmitSale = async () => {
    if (!selectedCustomer || selectedCustomer.id <= 0) {
      showToast("Client is required to generate an invoice", "error")
      return
    }
    if (cart.length === 0) {
      showToast("Cart is empty", "error")
      return
    }
    if (walletInsufficient) {
      showToast("Insufficient client wallet balance", "error")
      return
    }
    if (paymentMode === "split" && splitPayload && !splitPayload.valid) {
      showToast(splitPayload.error || "Check your split payment amounts", "error")
      return
    }

    try {
      setSubmitting(true)
      const finalPaymentMethod =
        paymentMode === "split" && splitPayload ? splitPayload.paymentMethodLabel : paymentMode

      const res = await finalizeStaffSale({
        customer_id: selectedCustomer.id,
        booking_id: activeBookingId,
        items: cart.map((c) => ({
          id: c.id,
          name: c.name,
          price: c.price,
          quantity: c.quantity,
          type: c.type,
          staff_id: c.staff_id,
          staff_name: c.staff_name,
          staff_members: c.staff_members,
          ...(c.is_quick_add ? { is_quick_add: true } : {}),
        })),
        payment_method: finalPaymentMethod,
        ...(paymentMode === "split" && splitPayload
          ? {
              split_cash_amount: splitPayload.cashPortion,
              split_second_method: splitPayload.splitSecondMethod,
              payment_splits: splitPayload.paymentSplits,
            }
          : {}),
        ...(appliedCoupon && couponDiscount > 0 ? { coupon_code: appliedCoupon.code } : {}),
        manual_discount: appliedCoupon ? 0 : effectiveManualDiscount,
        apply_membership_discount: !appliedCoupon && applyMembershipDiscount,
        ...(effectiveLoyaltyPoints > 0 ? { redeem_points: effectiveLoyaltyPoints } : {}),
        ...(appliedGiftCard && effectiveGiftCardAmount > 0
          ? { gift_cards: [{ code: appliedGiftCard.code, amount: effectiveGiftCardAmount }] }
          : {}),
        notes: billNote.trim() || undefined,
        idempotency_key: idempotencyKeyRef.current,
      })

      if (!res.success) {
        showToast(res.message || "Could not complete billing", "error")
        return
      }

      setReceipt({
        result: res,
        customer: selectedCustomer,
        paymentLabel:
          paymentMode === "split" && splitPayload
            ? splitPayload.paymentMethodLabel
            : paymentMode.toUpperCase(),
        itemsCount: totalCartItems,
      })
      setStep("receipt")
      showToast("Bill generated & saved!", "success")
      // Refresh recent bills background list silently
      getStaffBillingData().then((fresh) => {
        if (fresh?.authorized) setBillingData(fresh)
      }).catch(() => {})
    } catch (err: any) {
      showToast(err?.message || "Payment error. Please try again.", "error")
    } finally {
      setSubmitting(false)
    }
  }

  const handleResetForNewBill = () => {
    setCart([])
    setSelectedCustomer(null)
    setCustomerPerks({ walletBalance: 0, loyaltyPoints: 0, membership: null })
    setAppliedCoupon(null)
    setManualCouponCode("")
    setManualDiscountInput("")
    setAppliedGiftCard(null)
    setGiftCardInput("")
    setRedeemLoyalty(false)
    setLoyaltyPointsInput(0)
    setBillNote("")
    setPaymentMode("upi")
    setSplitCashInput("")
    setActiveBookingId(undefined)
    setPaidBookingBanner(null)
    setReceipt(null)
    idempotencyKeyRef.current = generateIdempotencyKey()
    setStep("build")
    setActiveView("create")
  }

  if (loading) {
    return (
      <div className="p-6 flex flex-col items-center justify-center min-h-[55vh] text-slate-500 gap-3">
        <Loader2 className="w-7 h-7 animate-spin text-emerald-600" />
        <p className="text-xs font-semibold">Loading Services &amp; POS...</p>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="p-4">
        <div className="bg-red-50 border border-red-200 rounded-2xl p-5 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
          <p className="text-sm font-bold text-red-900">Unable to load Billing</p>
          <p className="text-xs text-red-700">{loadError}</p>
          <button
            type="button"
            onClick={() => bootstrapBilling()}
            className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold"
          >
            Try Again
          </button>
        </div>
      </div>
    )
  }

  if (!billingData?.authorized) {
    return (
      <div className="p-4 space-y-4">
        <div className="bg-white border border-slate-200/80 rounded-3xl p-6 text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6 text-amber-600" />
          </div>
          <h2 className="text-base font-extrabold text-slate-900">Self-Billing Not Enabled</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Your account does not currently have permission to create sales from the Staff Portal.
            Ask your salon manager to enable <strong>Allow Self-Billing</strong> in{" "}
            <strong>Manage Staff</strong>.
          </p>
          <Link
            href={prefix || "/"}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Today
          </Link>
        </div>
      </div>
    )
  }

  const getCartQtyForItem = (id: number, type: string) =>
    cart
      .filter((ci) => ci.id === id && ci.type === type && !ci.is_quick_add)
      .reduce((sum, ci) => sum + ci.quantity, 0)

  return (
    <div className="p-4 space-y-4 pb-28">
      {/* Inline Floating Toast */}
      {toast && (
        <div
          className={`fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl shadow-lg text-xs font-bold flex items-center gap-2 max-w-[90vw] ${
            toast.type === "error"
              ? "bg-red-600 text-white"
              : "bg-slate-900 text-white"
          }`}
        >
          {toast.type === "error" ? (
            <AlertCircle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Top Mode Switcher: New Bill vs My Bills Today */}
      <div className="bg-slate-200/70 p-1 rounded-2xl flex items-center gap-1">
        <button
          type="button"
          onClick={() => setActiveView("create")}
          className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
            activeView === "create"
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Receipt className="w-3.5 h-3.5 text-emerald-600" />
          {step === "receipt" ? "Bill Receipt" : "Create Bill"}
        </button>
        <button
          type="button"
          onClick={() => setActiveView("history")}
          className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
            activeView === "history"
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-500" />
          My Bills Today ({recentBills.length})
        </button>
      </div>

      {/* ================= HISTORY TAB ================= */}
      {activeView === "history" && (
        <div className="space-y-3">
          {recentBills.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200/80 p-8 text-center space-y-2 shadow-sm">
              <Receipt className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-800">No Bills Raised Today Yet</p>
              <p className="text-xs text-slate-500">
                Bills you create or earn commission on today will show up here for instant WhatsApp sharing.
              </p>
              <button
                type="button"
                onClick={() => setActiveView("create")}
                className="mt-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
              >
                Create First Bill
              </button>
            </div>
          ) : (
            recentBills.map((bill) => (
              <div
                key={bill.id}
                className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-extrabold text-slate-900 truncate">
                        {bill.customer_name}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          bill.billing_source === "staff_portal"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {bill.billing_source === "staff_portal" ? "Self-Bill" : "Counter"}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                      {bill.invoice_number} • {formatBillTime(bill.created_at)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-base font-black text-slate-900">{formatINR(bill.amount)}</p>
                    <p className="text-[10px] uppercase font-bold text-slate-500">
                      {bill.payment_method}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  {bill.share_token && (
                    <Link
                      href={`/inv/${bill.share_token}`}
                      target="_blank"
                      className="flex-1 py-2 px-3 rounded-xl bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> View Digital Bill
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const url = buildStaffWhatsAppReceiptUrl({
                        phone: bill.customer_phone,
                        salonName: billingData.salonName,
                        customerName: bill.customer_name,
                        invoiceNumber: bill.invoice_number,
                        total: bill.amount,
                        shareToken: bill.share_token,
                        origin: typeof window !== "undefined" ? window.location.origin : "",
                      })
                      window.open(url, "_blank", "noopener,noreferrer")
                    }}
                    className="flex-1 py-2 px-3 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold flex items-center justify-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ================= CREATE / BILL FLOW ================= */}
      {activeView === "create" && (
        <>
          {/* Already Billed Guard Banner */}
          {paidBookingBanner && step !== "receipt" && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-extrabold text-emerald-950">
                      Booking {paidBookingBanner.bookingLabel} is Already Paid
                    </p>
                    <p className="text-[11px] text-emerald-800">
                      {paidBookingBanner.invoiceNumber} • {formatINR(paidBookingBanner.amount)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPaidBookingBanner(null)}
                  className="text-emerald-700 p-1"
                  aria-label="Dismiss"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex items-center gap-2">
                {paidBookingBanner.shareToken && (
                  <Link
                    href={`/inv/${paidBookingBanner.shareToken}`}
                    target="_blank"
                    className="px-3 py-1.5 rounded-xl bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3 h-3" /> Open Existing Bill
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setPaidBookingBanner(null)}
                  className="px-3 py-1.5 rounded-xl bg-white border border-emerald-200 text-emerald-900 text-[11px] font-bold"
                >
                  Create Separate Add-on Bill
                </button>
              </div>
            </div>
          )}

          {/* ---------- STEP 1: CLIENT & CATALOG ---------- */}
          {step === "build" && (
            <div className="space-y-4">
              {/* Client Card */}
              <div className="bg-white rounded-3xl border border-slate-200/80 p-4 shadow-sm space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                        selectedCustomer
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      <User className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      {selectedCustomer ? (
                        <>
                          <p className="text-sm font-extrabold text-slate-900 truncate">
                            {selectedCustomer.full_name}
                          </p>
                          <p className="text-[11px] text-slate-500 font-medium flex items-center gap-1">
                            <Phone className="w-3 h-3" /> {selectedCustomer.phone_number}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="text-xs font-bold text-slate-900">Select or Add Client</p>
                          <p className="text-[11px] text-slate-500">
                            Required for WhatsApp receipt &amp; loyalty
                          </p>
                        </>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setClientSheetTab("search")
                      setClientSheetOpen(true)
                    }}
                    className={`px-3 py-2 rounded-xl text-xs font-bold shrink-0 ${
                      selectedCustomer
                        ? "bg-slate-100 text-slate-800 hover:bg-slate-200"
                        : "bg-emerald-600 text-white shadow-sm"
                    }`}
                  >
                    {selectedCustomer ? "Change" : "+ Choose Client"}
                  </button>
                </div>

                {/* Live Customer Perks Strip */}
                {selectedCustomer && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                    {loadingPerks ? (
                      <span className="text-[11px] text-slate-400 flex items-center gap-1">
                        <Loader2 className="w-3 h-3 animate-spin" /> Loading wallet &amp; perks...
                      </span>
                    ) : (
                      <>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                          <Wallet className="w-3 h-3" /> Wallet {formatINR(customerPerks.walletBalance)}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
                          <Award className="w-3 h-3" /> {customerPerks.loyaltyPoints} pts
                        </span>
                        {customerPerks.membership && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-purple-50 text-purple-800 border border-purple-200 text-[11px] font-bold">
                            <Crown className="w-3 h-3" /> {customerPerks.membership.plan_name} (
                            {customerPerks.membership.discount_percentage}% off)
                          </span>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Cart Summary Card (when items exist) */}
              {cart.length > 0 && (
                <div className="bg-slate-900 text-white rounded-3xl p-4 shadow-md space-y-3">
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setCartExpanded((v) => !v)}
                      className="text-left"
                    >
                      <p className="text-[11px] text-slate-400 font-semibold uppercase tracking-wider">
                        Current Bill Cart ({totalCartItems} item{totalCartItems > 1 ? "s" : ""})
                      </p>
                      <p className="text-lg font-black text-white">
                        {formatINR(cartSubtotal)}{" "}
                        <span className="text-[11px] font-medium text-emerald-400">
                          {cartExpanded ? "(Tap to collapse)" : "(Tap to edit)"}
                        </span>
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={handleProceedToPay}
                      className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center gap-1"
                    >
                      Pay <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {cartExpanded && (
                    <div className="space-y-2 pt-2 border-t border-slate-800 max-h-64 overflow-y-auto pr-0.5">
                      {cart.map((item) => (
                        <div
                          key={item.uid}
                          className="bg-slate-800/70 rounded-2xl p-2.5 flex items-center justify-between gap-2 border border-slate-700/50"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-white truncate">{item.name}</p>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              <span className="text-[11px] text-emerald-400 font-bold">
                                {formatINR(item.price)}
                              </span>
                              <button
                                type="button"
                                onClick={() => openSplitModal(item)}
                                className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-700 text-slate-200 hover:bg-slate-600"
                              >
                                <Users className="w-2.5 h-2.5" />
                                {item.staff_name}
                                {item.staff_members.length > 1 ? " (Split)" : ""}
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => updateCartQuantity(item.uid, -1)}
                              className="w-7 h-7 rounded-lg bg-slate-700 flex items-center justify-center text-white"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-6 text-center text-xs font-extrabold">{item.quantity}</span>
                            <button
                              type="button"
                              onClick={() => updateCartQuantity(item.uid, 1)}
                              className="w-7 h-7 rounded-lg bg-slate-700 flex items-center justify-center text-white"
                              aria-label="Increase quantity"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeCartItem(item.uid)}
                              className="w-7 h-7 rounded-lg bg-red-950/70 text-red-400 flex items-center justify-center ml-0.5"
                              aria-label="Remove item"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Search & Catalog Switcher */}
              <div className="bg-white rounded-3xl border border-slate-200/80 p-3.5 shadow-sm space-y-3">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={catalogSearch}
                      onChange={(e) => setCatalogSearch(e.target.value)}
                      placeholder="Search service, product, package..."
                      className="w-full pl-9 pr-8 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    {catalogSearch && (
                      <button
                        type="button"
                        onClick={() => setCatalogSearch("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                        aria-label="Clear search"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setCustomModalOpen(true)}
                    className="px-3 py-2.5 rounded-xl bg-slate-900 text-white text-[11px] font-bold flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" /> Custom
                  </button>
                </div>

                {/* Category Tabs */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {[
                    { key: "service" as const, label: "Services", icon: Scissors, count: billingData.services?.length || 0 },
                    { key: "product" as const, label: "Products", icon: ShoppingBag, count: billingData.products?.length || 0 },
                    { key: "package" as const, label: "Packages", icon: Package, count: billingData.packages?.length || 0 },
                    { key: "membership" as const, label: "Memberships", icon: Crown, count: billingData.memberships?.length || 0 },
                  ].map((tab) => {
                    const Icon = tab.icon
                    const active = catalogTab === tab.key
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setCatalogTab(tab.key)}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 shrink-0 transition-colors ${
                          active
                            ? "bg-emerald-600 text-white shadow-sm"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {tab.label} ({tab.count})
                      </button>
                    )
                  })}
                </div>

                {/* Catalog Items List */}
                <div className="space-y-2 max-h-[46vh] overflow-y-auto pr-0.5">
                  {activeCatalogItems.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-500">
                      No matching {catalogTab}s found.
                    </div>
                  ) : (
                    activeCatalogItems.map((item) => {
                      const inCartQty = getCartQtyForItem(item.id, item.type)
                      return (
                        <button
                          key={`${item.type}_${item.id}`}
                          type="button"
                          onClick={() => addCatalogItemToCart(item)}
                          className={`w-full text-left p-3 rounded-2xl border transition-all flex items-center justify-between gap-2 ${
                            inCartQty > 0
                              ? "bg-emerald-50/70 border-emerald-300"
                              : "bg-slate-50/70 border-slate-200/70 hover:bg-slate-100"
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">{item.name}</p>
                            <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                              {item.category || "Salon"}
                              {item.duration_minutes ? ` • ${item.duration_minutes}m` : ""}
                              {item.type === "product" && item.stock_quantity !== undefined
                                ? ` • Stock: ${item.stock_quantity}`
                                : ""}
                              {item.meta_label ? ` • ${item.meta_label}` : ""}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs font-extrabold text-slate-900">
                              {formatINR(item.price)}
                            </span>
                            <span
                              className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs font-extrabold ${
                                inCartQty > 0
                                  ? "bg-emerald-600 text-white"
                                  : "bg-white border border-slate-200 text-slate-700"
                              }`}
                            >
                              {inCartQty > 0 ? inCartQty : <Plus className="w-3.5 h-3.5" />}
                            </span>
                          </div>
                        </button>
                      )
                    })
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ---------- STEP 2: DISCOUNTS, PAYMENT & COLLECT ---------- */}
          {step === "pay" && (
            <div className="space-y-4">
              {/* Top Nav Bar */}
              <div className="flex items-center justify-between bg-white rounded-2xl border border-slate-200/80 px-3.5 py-2.5 shadow-sm">
                <button
                  type="button"
                  onClick={() => setStep("build")}
                  className="text-xs font-bold text-slate-700 flex items-center gap-1"
                >
                  <ArrowLeft className="w-4 h-4" /> Edit Items ({totalCartItems})
                </button>
                <div className="text-right min-w-0">
                  <p className="text-xs font-extrabold text-slate-900 truncate">
                    {selectedCustomer?.full_name}
                  </p>
                  <p className="text-[10px] text-slate-500">{selectedCustomer?.phone_number}</p>
                </div>
              </div>

              {/* Offers, Discounts, Coupon, Loyalty & Gift Card */}
              <div className="bg-white rounded-3xl border border-slate-200/80 p-4 shadow-sm space-y-4">
                <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-emerald-600" /> Discounts &amp; Rewards
                </h3>

                {/* Active Membership Toggle */}
                {customerPerks.membership && customerPerks.membership.discount_percentage > 0 && (
                  <div className="p-3 rounded-2xl bg-purple-50 border border-purple-200 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-extrabold text-purple-950 flex items-center gap-1">
                        <Crown className="w-3.5 h-3.5 text-purple-600" />
                        {customerPerks.membership.plan_name}
                      </p>
                      <p className="text-[11px] text-purple-700">
                        {customerPerks.membership.discount_percentage}% member savings (
                        {formatINR((cartSubtotal * customerPerks.membership.discount_percentage) / 100)})
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(appliedCoupon)}
                      onClick={() => setApplyMembershipDiscount((v) => !v)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-colors ${
                        appliedCoupon
                          ? "bg-slate-200 text-slate-500"
                          : applyMembershipDiscount
                          ? "bg-purple-700 text-white"
                          : "bg-white border border-purple-300 text-purple-800"
                      }`}
                    >
                      {appliedCoupon ? "Overridden" : applyMembershipDiscount ? "Applied" : "Apply"}
                    </button>
                  </div>
                )}

                {/* Coupons */}
                <div className="space-y-2">
                  <label className="text-[11px] font-bold text-slate-700 block">Promo Coupon</label>
                  {appliedCoupon ? (
                    <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-extrabold text-emerald-900 font-mono">
                          {appliedCoupon.code}
                        </p>
                        <p className="text-[11px] text-emerald-700">
                          Saving {formatINR(couponDiscount)} ({appliedCoupon.name})
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAppliedCoupon(null)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-[11px] font-bold text-red-600"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={manualCouponCode}
                          onChange={(e) => setManualCouponCode(e.target.value.toUpperCase())}
                          placeholder="Enter coupon code"
                          className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        <button
                          type="button"
                          onClick={handleApplyCouponCode}
                          disabled={!manualCouponCode.trim()}
                          className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold disabled:opacity-40"
                        >
                          Apply
                        </button>
                      </div>
                      {couponsList.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {couponsList.slice(0, 5).map((c) => {
                            const check = calculateCouponDiscount(c, cartSubtotal)
                            return (
                              <button
                                key={c.id}
                                type="button"
                                disabled={!check.eligible}
                                onClick={() => {
                                  setAppliedCoupon(c)
                                  showToast(`Applied ${c.code} (-${formatINR(check.discount)})`, "success")
                                }}
                                title={check.reason || c.description}
                                className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold ${
                                  check.eligible
                                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                    : "bg-slate-50 border-slate-200 text-slate-400"
                                }`}
                              >
                                {c.code} •{" "}
                                {c.discount_type === "percentage"
                                  ? `${c.discount_value}%`
                                  : `₹${c.discount_value}`}
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Permission-Gated Manual Discount */}
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                      <Percent className="w-3.5 h-3.5 text-slate-500" /> Manual Discount
                    </span>
                    {policy.canApplyDiscounts ? (
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                        Max {policy.effectiveMaxDiscountPercent}% ({formatINR(maxStaffManualRs)})
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5" /> Admin Permission Required
                      </span>
                    )}
                  </div>

                  {policy.canApplyDiscounts && !appliedCoupon && (
                    <div className="space-y-2">
                      <div className="flex gap-2">
                        <div className="flex rounded-xl bg-slate-100 p-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setManualDiscountMode("percent")
                              setManualDiscountInput("")
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold ${
                              manualDiscountMode === "percent" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
                            }`}
                          >
                            %
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setManualDiscountMode("amount")
                              setManualDiscountInput("")
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold ${
                              manualDiscountMode === "amount" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
                            }`}
                          >
                            ₹
                          </button>
                        </div>
                        <input
                          type="number"
                          min="0"
                          max={
                            manualDiscountMode === "percent"
                              ? policy.effectiveMaxDiscountPercent
                              : maxStaffManualRs
                          }
                          value={manualDiscountInput}
                          onChange={(e) => setManualDiscountInput(e.target.value)}
                          placeholder={
                            manualDiscountMode === "percent"
                              ? `0 - ${policy.effectiveMaxDiscountPercent}%`
                              : `0 - ₹${maxStaffManualRs}`
                          }
                          className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[5, 10, 15, 20]
                          .filter((pct) => pct <= Number(policy.effectiveMaxDiscountPercent || 0))
                          .map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => {
                                setManualDiscountMode("percent")
                                setManualDiscountInput(String(pct))
                              }}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[10px] font-bold text-slate-700"
                            >
                              {pct}% Off
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Gift Card Redemption */}
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                    <Gift className="w-3.5 h-3.5 text-pink-600" /> Gift Card
                  </label>
                  {appliedGiftCard ? (
                    <div className="p-2.5 rounded-2xl bg-pink-50 border border-pink-200 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-extrabold text-pink-950 font-mono">
                          {appliedGiftCard.code}
                        </p>
                        <p className="text-[11px] text-pink-800">
                          Applying {formatINR(effectiveGiftCardAmount)} (Avail: {formatINR(appliedGiftCard.balance)})
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAppliedGiftCard(null)}
                        className="text-[11px] font-bold text-red-600 px-2 py-1"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={giftCardInput}
                        onChange={(e) => setGiftCardInput(e.target.value.toUpperCase())}
                        placeholder="Gift card code"
                        className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={handleApplyGiftCard}
                        disabled={!giftCardInput.trim() || lookingUpGiftCard}
                        className="px-3 py-2 rounded-xl bg-pink-600 text-white text-xs font-bold disabled:opacity-40"
                      >
                        {lookingUpGiftCard ? "..." : "Verify"}
                      </button>
                    </div>
                  )}
                </div>

                {/* Loyalty Points Redemption */}
                {loyaltySettings.is_active && (
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                          <Award className="w-3.5 h-3.5 text-amber-500" />
                          Redeem Loyalty Points ({customerPerks.loyaltyPoints} pts)
                        </p>
                        {!loyaltyEligibility.eligible && (
                          <p className="text-[10px] text-slate-500">{loyaltyEligibility.reason}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={!loyaltyEligibility.eligible}
                        onClick={() => {
                          const next = !redeemLoyalty
                          setRedeemLoyalty(next)
                          if (next) setLoyaltyPointsInput(loyaltyEligibility.maxPoints)
                          else setLoyaltyPointsInput(0)
                        }}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-bold disabled:opacity-40 ${
                          redeemLoyalty
                            ? "bg-amber-500 text-white"
                            : "bg-amber-50 text-amber-800 border border-amber-200"
                        }`}
                      >
                        {redeemLoyalty ? `Using ${effectiveLoyaltyPoints} pts` : "Redeem"}
                      </button>
                    </div>
                    {redeemLoyalty && loyaltyEligibility.eligible && (
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          max={loyaltyEligibility.maxPoints}
                          value={loyaltyPointsInput}
                          onChange={(e) =>
                            setLoyaltyPointsInput(
                              Math.min(
                                Math.max(0, Math.floor(Number(e.target.value) || 0)),
                                loyaltyEligibility.maxPoints,
                              ),
                            )
                          }
                          className="w-28 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold"
                        />
                        <span className="text-[11px] text-slate-500">
                          Max: {loyaltyEligibility.maxPoints} pts ({formatINR(loyaltyEligibility.maxPoints)})
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Bill Note */}
                <input
                  type="text"
                  value={billNote}
                  onChange={(e) => setBillNote(e.target.value)}
                  placeholder="Optional note (chair #, formula, remark...)"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* Payment Method Card (All Modes Supported) */}
              <div className="bg-white rounded-3xl border border-slate-200/80 p-4 shadow-sm space-y-3">
                <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
                  Payment Mode
                </h3>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: "upi" as const, label: "UPI / QR", icon: Smartphone },
                    { id: "cash" as const, label: "Cash", icon: Banknote },
                    { id: "card" as const, label: "Card", icon: CreditCard },
                    { id: "wallet" as const, label: "Wallet", icon: Wallet },
                    { id: "split" as const, label: "Split Pay", icon: Split },
                  ].map((mode) => {
                    const Icon = mode.icon
                    const active = paymentMode === mode.id
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setPaymentMode(mode.id)}
                        className={`p-3 rounded-2xl border text-center flex flex-col items-center justify-center gap-1 transition-all ${
                          active
                            ? "bg-slate-900 border-slate-900 text-white shadow-md"
                            : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        <Icon className={`w-4 h-4 ${active ? "text-emerald-400" : "text-slate-600"}`} />
                        <span className="text-[11px] font-bold">{mode.label}</span>
                        {mode.id === "wallet" && (
                          <span
                            className={`text-[9px] font-bold ${
                              active ? "text-emerald-300" : "text-emerald-700"
                            }`}
                          >
                            {formatINR(customerPerks.walletBalance)}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>

                {/* Split Payment Controls */}
                {paymentMode === "split" && (
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex-1">
                        <label className="text-[10px] font-bold text-slate-600 block mb-1">
                          Cash Amount (₹)
                        </label>
                        <input
                          type="number"
                          min="1"
                          max={billTotals.total}
                          value={splitCashInput}
                          onChange={(e) => setSplitCashInput(e.target.value)}
                          placeholder="Cash amount"
                          className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold"
                        />
                      </div>
                      <div className="flex-1">
                        <label className="text-[10px] font-bold text-slate-600 block mb-1">
                          Remaining Method
                        </label>
                        <select
                          value={splitSecondMethod}
                          onChange={(e) => setSplitSecondMethod(e.target.value as StaffSplitSecondMethod)}
                          className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold"
                        >
                          <option value="upi">UPI</option>
                          <option value="card">Card</option>
                          <option value="wallet">Wallet ({formatINR(customerPerks.walletBalance)})</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-200/80">
                      <span className="text-slate-600 font-semibold">
                        Balance by {splitSecondMethod.toUpperCase()}:
                      </span>
                      <span className="font-extrabold text-slate-900">
                        {formatINR(splitPayload?.secondPortion || 0)}
                      </span>
                    </div>
                  </div>
                )}

                {walletInsufficient && (
                  <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-[11px] font-semibold text-red-700 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    Wallet balance ({formatINR(customerPerks.walletBalance)}) is lower than payable amount.
                    Switch to Split Pay or UPI/Cash.
                  </div>
                )}
              </div>

              {/* Final Breakdown & Collect Button */}
              <div className="bg-slate-900 text-white rounded-3xl p-4 shadow-xl space-y-2.5">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>Subtotal</span>
                  <span>{formatINR(billTotals.subtotal)}</span>
                </div>
                {billTotals.totalDiscount > 0 && (
                  <div className="flex justify-between text-xs text-emerald-400 font-semibold">
                    <span>
                      Discount {appliedCoupon ? `(${appliedCoupon.code})` : membershipPct > 0 ? "(Member/Staff)" : ""}
                    </span>
                    <span>-{formatINR(billTotals.totalDiscount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-xs text-slate-400">
                  <span>
                    GST ({policy.taxRate}% {policy.taxInclusive ? "Included" : "Added"})
                  </span>
                  <span>{formatINR(billTotals.gstAmount)}</span>
                </div>
                {effectiveGiftCardAmount > 0 && (
                  <div className="flex justify-between text-xs text-pink-300">
                    <span>Gift Card ({appliedGiftCard?.code})</span>
                    <span>-{formatINR(effectiveGiftCardAmount)}</span>
                  </div>
                )}
                {effectiveLoyaltyPoints > 0 && (
                  <div className="flex justify-between text-xs text-amber-300">
                    <span>Loyalty Redeemed ({effectiveLoyaltyPoints} pts)</span>
                    <span>-{formatINR(effectiveLoyaltyPoints)}</span>
                  </div>
                )}

                <div className="flex justify-between items-baseline pt-2.5 border-t border-slate-800">
                  <span className="text-xs font-bold text-slate-300">Total Payable</span>
                  <span className="text-2xl font-black text-white">{formatINR(billTotals.total)}</span>
                </div>

                {estimatedPointsEarned > 0 && (
                  <p className="text-[11px] text-amber-300 font-semibold flex items-center gap-1">
                    <Sparkles className="w-3 h-3" /> Client earns +{estimatedPointsEarned} loyalty points
                  </p>
                )}

                <button
                  type="button"
                  disabled={submitting || walletInsufficient}
                  onClick={handleSubmitSale}
                  className="w-full mt-2 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> Generating Bill...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" /> Collect {formatINR(billTotals.total)} &amp; Generate Bill
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* ---------- STEP 3: RECEIPT CONFIRMATION ---------- */}
          {step === "receipt" && receipt && (
            <div className="space-y-4">
              <div className="bg-gradient-to-br from-emerald-600 to-teal-700 text-white rounded-3xl p-6 text-center space-y-2 shadow-lg">
                <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-7 h-7 text-white" />
                </div>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-100">
                  Payment Collected
                </p>
                <p className="text-3xl font-black">{formatINR(receipt.result.total)}</p>
                <p className="text-xs font-mono text-emerald-100">
                  {receipt.result.invoiceNumber || `INV #${receipt.result.invoiceId}`} •{" "}
                  {receipt.paymentLabel}
                </p>
              </div>

              <div className="bg-white rounded-3xl border border-slate-200/80 p-4 shadow-sm space-y-3">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">Client</span>
                  <span className="font-bold text-slate-900">
                    {receipt.customer.full_name} ({receipt.customer.phone_number})
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">Items Billed</span>
                  <span className="font-bold text-slate-900">{receipt.itemsCount}</span>
                </div>
                {receipt.result.pointsEarned > 0 && (
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Loyalty Earned</span>
                    <span className="font-bold text-amber-600">+{receipt.result.pointsEarned} pts</span>
                  </div>
                )}
                <p className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 font-medium">
                  Digital GST receipt saved and queued for automated WhatsApp delivery.
                </p>

                <div className="grid grid-cols-1 gap-2 pt-1">
                  {receipt.result.shareToken && (
                    <Link
                      href={`/inv/${receipt.result.shareToken}`}
                      target="_blank"
                      className="w-full py-3 rounded-2xl bg-slate-900 text-white text-xs font-extrabold flex items-center justify-center gap-2"
                    >
                      <ExternalLink className="w-4 h-4" /> View Digital Bill
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const url = buildStaffWhatsAppReceiptUrl({
                        phone: receipt.customer.phone_number,
                        salonName: billingData.salonName,
                        customerName: receipt.customer.full_name,
                        invoiceNumber: receipt.result.invoiceNumber,
                        total: receipt.result.total,
                        shareToken: receipt.result.shareToken,
                        origin: typeof window !== "undefined" ? window.location.origin : "",
                      })
                      window.open(url, "_blank", "noopener,noreferrer")
                    }}
                    className="w-full py-3 rounded-2xl bg-emerald-600 text-white text-xs font-extrabold flex items-center justify-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4" /> Share Receipt on WhatsApp
                  </button>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleResetForNewBill}
                      className="py-2.5 rounded-xl bg-slate-100 text-slate-900 text-xs font-bold"
                    >
                      + Create Another Bill
                    </button>
                    <button
                      type="button"
                      onClick={() => router.push(prefix || "/")}
                      className="py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold"
                    >
                      Back to Today
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ================= STICKY BOTTOM CART CTA (Step 1) ================= */}
      {activeView === "create" && step === "build" && cart.length > 0 && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 w-full max-w-md px-4 z-30">
          <button
            type="button"
            onClick={handleProceedToPay}
            className="w-full py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-xl flex items-center justify-between font-extrabold text-xs"
          >
            <span>
              {totalCartItems} Item{totalCartItems > 1 ? "s" : ""} • {formatINR(cartSubtotal)}
            </span>
            <span className="flex items-center gap-1">
              Continue to Payment <ArrowRight className="w-4 h-4" />
            </span>
          </button>
        </div>
      )}

      {/* ================= CLIENT PICKER / CREATE SHEET ================= */}
      {clientSheetOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl p-4 space-y-3 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">Select Client</h3>
              <button
                type="button"
                onClick={() => setClientSheetOpen(false)}
                className="p-1.5 rounded-xl bg-slate-100 text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-100 p-1 rounded-xl flex gap-1">
              <button
                type="button"
                onClick={() => setClientSheetTab("search")}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1 ${
                  clientSheetTab === "search" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                <Search className="w-3.5 h-3.5" /> Find Client
              </button>
              <button
                type="button"
                onClick={() => setClientSheetTab("new")}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1 ${
                  clientSheetTab === "new" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" /> + New Client
              </button>
            </div>

            {clientSheetTab === "search" ? (
              <>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    autoFocus
                    value={clientQuery}
                    onChange={(e) => setClientQuery(e.target.value)}
                    placeholder="Name or 10-digit mobile..."
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div className="flex-1 overflow-y-auto space-y-2 min-h-[200px] pr-0.5">
                  {searchingClients ? (
                    <div className="py-8 flex items-center justify-center text-xs text-slate-400 gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" /> Searching...
                    </div>
                  ) : clientResults.length === 0 ? (
                    <div className="py-8 text-center space-y-2">
                      <p className="text-xs text-slate-500">No clients matched your search.</p>
                      <button
                        type="button"
                        onClick={() => setClientSheetTab("new")}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                      >
                        + Add New Client
                      </button>
                    </div>
                  ) : (
                    clientResults.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleSelectClient(c)}
                        className="w-full text-left p-3 rounded-2xl border border-slate-200/80 hover:bg-emerald-50 hover:border-emerald-200 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 truncate">{c.full_name}</p>
                          <p className="text-[11px] text-slate-500">{c.phone_number}</p>
                        </div>
                        {Number(c.wallet_balance || 0) > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                            {formatINR(Number(c.wallet_balance))}
                          </span>
                        )}
                      </button>
                    ))
                  )}
                </div>
              </>
            ) : (
              <form onSubmit={handleCreateClient} className="space-y-3 pt-1">
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={newCustName}
                    onChange={(e) => setNewCustName(e.target.value.toUpperCase())}
                    placeholder="CLIENT FULL NAME"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">Mobile Number *</label>
                  <input
                    type="tel"
                    required
                    value={newCustPhone}
                    onChange={(e) => setNewCustPhone(e.target.value)}
                    placeholder="10-digit WhatsApp number"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-1">Gender</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(["female", "male", "other"] as const).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setNewCustGender(g)}
                        className={`py-2 rounded-xl text-xs font-bold capitalize border ${
                          newCustGender === g
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-slate-50 text-slate-700 border-slate-200"
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={creatingClient}
                  className="w-full py-3 rounded-2xl bg-emerald-600 text-white text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  {creatingClient ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  Save &amp; Select Client
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ================= CUSTOM ITEM MODAL ================= */}
      {customModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleAddCustomItem}
            className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">Add Custom Item</h3>
              <button
                type="button"
                onClick={() => setCustomModalOpen(false)}
                className="p-1.5 rounded-xl bg-slate-100 text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(["service", "product"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setCustomType(t)}
                  className={`py-2 rounded-xl text-xs font-bold capitalize border ${
                    customType === t
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-slate-50 text-slate-700 border-slate-200"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <input
              type="text"
              required
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Item / Service name"
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium"
            />
            <input
              type="number"
              required
              min="0"
              step="0.01"
              value={customPrice}
              onChange={(e) => setCustomPrice(e.target.value)}
              placeholder="Price (₹)"
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold"
            />
            <button
              type="submit"
              className="w-full py-3 rounded-2xl bg-emerald-600 text-white text-xs font-extrabold"
            >
              Add to Bill Cart
            </button>
          </form>
        </div>
      )}

      {/* ================= CO-STYLIST COMMISSION SPLIT MODAL ================= */}
      {splitTargetUid && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl p-4 space-y-3 max-h-[82vh] flex flex-col">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Staff Attribution &amp; Split</h3>
                <p className="text-[11px] text-slate-500">Tap team members to share credit (must equal 100%)</p>
              </div>
              <button
                type="button"
                onClick={() => setSplitTargetUid(null)}
                className="p-1.5 rounded-xl bg-slate-100 text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
              {staffList.map((member) => {
                const active = splitDraft.find((m) => m.id === member.id)
                return (
                  <div
                    key={member.id}
                    className={`p-2.5 rounded-2xl border flex items-center justify-between gap-2 ${
                      active ? "bg-emerald-50 border-emerald-300" : "bg-slate-50 border-slate-200"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleCoStylist(member)}
                      className="flex-1 text-left flex items-center gap-2 min-w-0"
                    >
                      <span
                        className={`w-5 h-5 rounded-md flex items-center justify-center text-xs ${
                          active ? "bg-emerald-600 text-white" : "bg-white border border-slate-300"
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{member.name}</p>
                        <p className="text-[10px] text-slate-500 truncate">{member.role}</p>
                      </div>
                    </button>
                    {active && (
                      <div className="flex items-center gap-1 shrink-0">
                        <input
                          type="number"
                          min="1"
                          max="100"
                          value={active.split_percentage}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(100, Number(e.target.value) || 0))
                            setSplitDraft((prev) =>
                              prev.map((m) =>
                                m.id === member.id ? { ...m, split_percentage: val } : m,
                              ),
                            )
                          }}
                          className="w-14 px-2 py-1 rounded-lg bg-white border border-emerald-300 text-xs font-bold text-center"
                        />
                        <span className="text-xs font-bold text-emerald-800">%</span>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            <button
              type="button"
              onClick={saveSplitModal}
              className="w-full py-3 rounded-2xl bg-slate-900 text-white text-xs font-extrabold"
            >
              Save Staff Split
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
