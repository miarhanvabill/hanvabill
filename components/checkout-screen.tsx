"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Slider } from "@/components/ui/slider"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Separator } from "@/components/ui/separator"
import { Badge } from "@/components/ui/badge"
import { CreditCard, Banknote, Smartphone, Percent, Receipt, User, ShoppingCart, Tag, Star, Beaker, Plus, Trash2, CheckCircle2, ChevronDown, ChevronUp, Wallet, Split, Globe, Sparkles } from "lucide-react"

import { CouponSelector } from "@/components/coupon-selector"
import LoyaltyCheckout from "@/components/loyalty-checkout"
import GiftCardRedeemer from "@/components/gift-card-redeemer"

import { calculateTier, type CustomerLoyalty as UiCustomerLoyalty } from "@/lib/loyalty"
import { formatCurrency } from "@/lib/currency"
import { getBusinessSettings } from "@/app/actions/settings"
import { getActiveCustomerMembership } from "@/app/actions/memberships"
import { addToQueue } from "@/lib/offline/idb-queue"
import { CUSTOMER_REQUIRED_MESSAGE, isValidCheckoutCustomer } from "@/lib/customer-validation"
import { getISTDateParts } from "@/lib/report-dates"
import { toast } from "sonner"

export interface ProductConsumptionItem {
  id: string
  inventory_id?: number
  name: string
  sku?: string
  quantity: number
  unit: string
  service_name?: string
  staff_name?: string
  notes?: string
}

interface Customer {
  id: number
  name: string
  email: string
  phone: string
  address?: string
}
interface CartItem {
  id: number
  name: string
  price: number
  quantity: number
  type: "service" | "product" | "package" | "membership"
  staff_id?: number
  staff_name?: string
  staff_members?: Array<{ id: number; name: string; split_percentage: number }>
  is_quick_add?: boolean
}
interface Invoice {
  id: number
  customer: Customer
  items: CartItem[]
  subtotal: number
  discount: number
  gst: number
  total: number
  taxInclusive?: boolean
  taxRate?: number
  couponCode?: string
  couponDiscount?: number
  loyaltyDiscount?: number
  giftCardDiscount?: number
  share_token?: string
  loyaltyPointsAvailable?: number
  loyaltyPointsEarned?: number
  payment_method: string
  notes?: string
  created_at: string
}
interface UICoupon {
  id: number
  code: string
  name: string
  description: string
  discount_type: "percentage" | "fixed"
  discount_value: number
  min_order_amount: number
  max_discount?: number
  valid_from: string
  valid_until: string
  usage_limit?: number
  used_count: number
  is_active: boolean
}
interface CheckoutScreenProps {
  customer: Customer
  cartItems: CartItem[]
  onComplete: (invoice: Invoice) => void
  onBack: () => void
  bookingId?: number | null
  initialNotes?: string
  onChangeCustomer?: () => void
  onResetToWalkIn?: () => void
}

interface LoyaltySettingsUI {
  is_active: boolean
  earn_on_purchase_enabled: boolean
  points_per_rupee: number
  max_redemption_percent: number
  points_validity_days: number
  minimum_order_amount: number
}

function CheckoutScreenComp({ customer, cartItems, onComplete, onBack, bookingId = null, initialNotes = "", onChangeCustomer, onResetToWalkIn }: CheckoutScreenProps) {
  const [paymentMethod, setPaymentMethod] = useState<string>("cash")
  const [discountPercent, setDiscountPercent] = useState<number>(0)
  const [activeMembership, setActiveMembership] = useState<any>(null)
  const [notes, setNotes] = useState<string>(initialNotes || "")
  const [showNotes, setShowNotes] = useState<boolean>(!!initialNotes)
  const [showOffers, setShowOffers] = useState<boolean>(false)
  const [showLoyalty, setShowLoyalty] = useState<boolean>(false)

  useEffect(() => {
    if (initialNotes && !notes) {
      setNotes(initialNotes)
    }
  }, [initialNotes])
  const [isProcessing, setIsProcessing] = useState(false)
  const [appliedCoupon, setAppliedCoupon] = useState<UICoupon | null>(null)
  
  // Customer Source State
  const [isWalkInSource, setIsWalkInSource] = useState<boolean>(true)
  const [customerSource, setCustomerSource] = useState<string>("Online")

  // Customer Monetary Wallet State
  const [customerWallet, setCustomerWallet] = useState<{ balance: number } | null>(null)
  const [loadingWallet, setLoadingWallet] = useState<boolean>(false)

  // Referral Code State (First-Time Visit)
  const [referralInput, setReferralInput] = useState<string>("")
  const [appliedReferral, setAppliedReferral] = useState<{
    code: string
    referrer_name: string
    discount_amount: number
    discount_type: string
  } | null>(null)
  const [validatingReferral, setValidatingReferral] = useState<boolean>(false)
  const [referralError, setReferralError] = useState<string>("")

  const [customerLoyalty, setCustomerLoyalty] = useState<UiCustomerLoyalty | null>(null)
  const [loyaltySettings, setLoyaltySettings] = useState<LoyaltySettingsUI | null>(null)
  const [expiringSoon, setExpiringSoon] = useState<{ days: number; points: number } | null>(null)

  const [redeemEnabled, setRedeemEnabled] = useState(false)
  const [loyaltyRedeemPoints, setLoyaltyRedeemPoints] = useState<number>(0)

  const [giftCards, setGiftCards] = useState<{ code: string; amount: number }[]>([])
  const giftCardDiscount = useMemo(() => giftCards.reduce((s, g) => s + (g.amount || 0), 0), [giftCards])

  const [taxRate, setTaxRate] = useState<number>(18)
  const [taxInclusive, setTaxInclusive] = useState<boolean>(true)
  const [discountLimit, setDiscountLimit] = useState<number>(100)

  // Split payment state
  const [splitCashAmount, setSplitCashAmount] = useState<number>(0)
  const [splitSecondMethod, setSplitSecondMethod] = useState<string>("upi")

  // Salon Product Consumption / Auto-Deduction State
  const [isConsumptionOpen, setIsConsumptionOpen] = useState(false)
  const [productConsumptions, setProductConsumptions] = useState<ProductConsumptionItem[]>([])
  const [inventoryList, setInventoryList] = useState<any[]>([])

  useEffect(() => {
    fetch("/api/inventory")
      .then((r) => r.json())
      .then((res) => {
        if (res?.success && Array.isArray(res.data)) {
          setAvailableInventoryList(res.data)
        }
      })
      .catch(() => {})
  }, [])

  const setAvailableInventoryList = (data: any[]) => {
    setInventoryList(data)
  }

  const handleAddConsumptionRow = () => {
    const newId = `cons-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const defaultService = cartItems.find((i) => i.type === "service")?.name || ""
    const defaultStaff = cartItems[0]?.staff_name || ""
    setProductConsumptions((prev) => [
      ...prev,
      {
        id: newId,
        name: "",
        quantity: 30,
        unit: "ml",
        service_name: defaultService,
        staff_name: defaultStaff,
      },
    ])
    setIsConsumptionOpen(true)
  }

  const handleUpdateConsumptionRow = (id: string, patch: Partial<ProductConsumptionItem>) => {
    setProductConsumptions((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item
        const updated = { ...item, ...patch }
        if (patch.inventory_id !== undefined) {
          const matched = inventoryList.find((inv) => Number(inv.id) === Number(patch.inventory_id))
          if (matched) {
            updated.name = matched.name || matched.item_name
            updated.sku = matched.sku || matched.barcode
            if (matched.volume_unit) updated.unit = matched.volume_unit
            else if (matched.unit && ["ml", "gm", "pcs", "tubes", "sachets"].includes(matched.unit)) {
              updated.unit = matched.unit
            }
          }
        }
        return updated
      })
    )
  }

  const handleRemoveConsumptionRow = (id: string) => {
    setProductConsumptions((prev) => prev.filter((item) => item.id !== id))
  }

  useEffect(() => {
    getBusinessSettings().then(settings => {
      if (settings?.business?.taxRate !== undefined) {
        setTaxRate(Number(settings.business.taxRate))
      }
      if (settings?.payments?.taxInclusive !== undefined) {
        setTaxInclusive(Boolean(settings.payments.taxInclusive))
      }
      if (settings?.payments?.discountLimit !== undefined) {
        setDiscountLimit(Number(settings.payments.discountLimit))
      }
    }).catch(console.error)
  }, [])

  // idempotency key persisted for a single submission
  const idempotencyKeyRef = useRef<string | null>(null)

  const refreshLoyalty = useCallback(async () => {
    try {
      console.log("[v0] Fetching loyalty data for customer:", customer.id)
      const res = await fetch(`/api/loyalty/customer?id=${encodeURIComponent(String(customer.id))}`, {
        cache: "no-store",
        headers: {
          "Cache-Control": "no-cache, no-store, must-revalidate",
          Pragma: "no-cache",
        },
      })
      const json = await res.json()

      console.log("[v0] Raw loyalty API response:", json)

      const settings = json?.settings as Partial<LoyaltySettingsUI> | undefined
      const soon = json?.expiringSoon as { days: number; points: number } | undefined
      const data = json?.data

      if (settings) {
        setLoyaltySettings({
          is_active: settings.is_active !== false,
          earn_on_purchase_enabled: settings.earn_on_purchase_enabled !== false,
          points_per_rupee: Number(settings.points_per_rupee ?? 1),
          max_redemption_percent: Math.max(0, Math.min(100, Number(settings.max_redemption_percent ?? 50))),
          points_validity_days: Math.max(1, Number(settings.points_validity_days ?? 45)),
          minimum_order_amount: Math.max(0, Number(settings.minimum_order_amount ?? 0)),
        })
      } else {
        setLoyaltySettings({
          is_active: true,
          earn_on_purchase_enabled: true,
          points_per_rupee: 1,
          max_redemption_percent: 50,
          points_validity_days: 45,
          minimum_order_amount: 0,
        })
      }

      if (soon) setExpiringSoon(soon)

      if (data) {
        console.log("[v0] Processing existing loyalty data:", data)
        const ui: UiCustomerLoyalty = {
          id: String(data.customer_id || customer.id),
          customerId: String(data.customer_id || customer.id),
          points: Math.max(0, Number(data.current_points || 0)),
          tier: calculateTier(Number(data.total_redeemed || 0)),
          lifetimeSpending: Number(data.total_redeemed || 0),
          joinDate: data.created_at || new Date().toISOString(),
          lastActivity: data.updated_at || new Date().toISOString(),
        }
        console.log("[v0] Processed loyalty data:", ui)
        setCustomerLoyalty(ui)
      } else {
        console.log("[v0] No loyalty data found, creating default enrollment")
        const ui: UiCustomerLoyalty = {
          id: String(customer.id),
          customerId: String(customer.id),
          points: 0,
          tier: calculateTier(0),
          lifetimeSpending: 0,
          joinDate: new Date().toISOString(),
          lastActivity: new Date().toISOString(),
        }
        setCustomerLoyalty(ui)
      }
    } catch (error) {
      console.error("[v0] Error fetching loyalty data:", error)
      setLoyaltySettings({
        is_active: true,
        earn_on_purchase_enabled: true,
        points_per_rupee: 1,
        max_redemption_percent: 50,
        points_validity_days: 45,
        minimum_order_amount: 0,
      })
      setCustomerLoyalty({
        id: String(customer.id),
        customerId: String(customer.id),
        points: 0,
        tier: "bronze",
        lifetimeSpending: 0,
        joinDate: new Date().toISOString(),
        lastActivity: new Date().toISOString(),
      })
    }
  }, [customer.id])

  const fetchCustomerWallet = useCallback(async () => {
    if (!customer?.id) return
    setLoadingWallet(true)
    try {
      const res = await fetch(`/api/wallet?customerId=${encodeURIComponent(String(customer.id))}`, {
        cache: "no-store",
      })
      const data = await res.json()
      if (data?.success && data.wallet) {
        setCustomerWallet({ balance: Number(data.wallet.balance || 0) })
      } else {
        setCustomerWallet({ balance: 0 })
      }
    } catch (e) {
      console.error("Failed to fetch customer wallet:", e)
      setCustomerWallet({ balance: 0 })
    } finally {
      setLoadingWallet(false)
    }
  }, [customer?.id])

  const handleApplyReferral = async () => {
    if (!referralInput.trim()) return
    setValidatingReferral(true)
    setReferralError("")
    try {
      const clean = referralInput.trim().toUpperCase()
      const queryParams = new URLSearchParams({
        code: clean,
        phone: customer.phone || "",
      })
      const res = await fetch(`/api/public/referral/validate?${queryParams.toString()}`)
      const data = await res.json()
      if (data && data.valid) {
        setAppliedReferral({
          code: clean,
          referrer_name: data.referrer_name || "Friend",
          discount_amount: Number(data.discount_amount || 0),
          discount_type: data.discount_type || "fixed",
        })
        setReferralError("")
      } else {
        setReferralError(data?.message || "Invalid or ineligible referral code")
        setAppliedReferral(null)
      }
    } catch (err: any) {
      setReferralError(err.message || "Failed to validate referral code")
      setAppliedReferral(null)
    } finally {
      setValidatingReferral(false)
    }
  }

  const handleRemoveReferral = () => {
    setAppliedReferral(null)
    setReferralInput("")
    setReferralError("")
  }

  useEffect(() => {
    refreshLoyalty()
    fetchCustomerWallet()
    // Fetch membership
    getActiveCustomerMembership(customer.id).then((mem) => {
      if (mem) {
        setActiveMembership(mem)
        setDiscountPercent(mem.discount_percentage || 0)
      }
    }).catch(console.error)
  }, [refreshLoyalty, fetchCustomerWallet, customer.id])

  // Totals
  const subtotal = cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0)
  const effectiveDiscountPercent = Math.min(discountPercent, discountLimit)
  const manualDiscount = useMemo(
    () => (appliedCoupon ? 0 : (subtotal * effectiveDiscountPercent) / 100),
    [appliedCoupon, effectiveDiscountPercent, subtotal],
  )
  const couponDiscount = useMemo(() => {
    if (!appliedCoupon) return 0
    const base =
      appliedCoupon.discount_type === "percentage"
        ? (subtotal * appliedCoupon.discount_value) / 100
        : appliedCoupon.discount_value
    const capped = appliedCoupon.max_discount ? Math.min(base, appliedCoupon.max_discount) : base
    return Math.min(capped, subtotal)
  }, [appliedCoupon, subtotal])

  const referralDiscount = useMemo(() => {
    if (!appliedReferral || appliedCoupon) return 0
    if (appliedReferral.discount_type === "percentage") {
      return Math.min((subtotal * appliedReferral.discount_amount) / 100, subtotal)
    }
    return Math.min(appliedReferral.discount_amount, subtotal)
  }, [appliedReferral, appliedCoupon, subtotal])

  const totalDiscount = appliedCoupon ? couponDiscount : Math.max(manualDiscount, referralDiscount)
  const discountedSubtotal = Math.max(0, subtotal - totalDiscount)

  const gstAmount = taxInclusive
    ? (taxRate > 0 ? discountedSubtotal - (discountedSubtotal / (1 + (taxRate / 100))) : 0)
    : (discountedSubtotal * taxRate) / 100

  const amountBeforeLoyalty = taxInclusive
    ? discountedSubtotal
    : discountedSubtotal + gstAmount

  const amountBeforeLoyaltyAfterGC = Math.max(0, amountBeforeLoyalty - giftCardDiscount)

  // Max redeemable points from settings
  const maxRedeemablePoints = useMemo(() => {
    const capPct = loyaltySettings?.max_redemption_percent ?? 50
    const bySub = Math.max(0, Math.floor(amountBeforeLoyaltyAfterGC * (capPct / 100)))
    const byBal = Math.max(0, customerLoyalty?.points ?? 0)
    return Math.min(bySub, byBal)
  }, [amountBeforeLoyaltyAfterGC, customerLoyalty?.points, loyaltySettings?.max_redemption_percent])

  useEffect(() => {
    setLoyaltyRedeemPoints((prev) => Math.min(prev, maxRedeemablePoints))
    if (maxRedeemablePoints === 0 && redeemEnabled) setRedeemEnabled(false)
  }, [maxRedeemablePoints, redeemEnabled])

  const loyaltyDiscount = Math.min(loyaltyRedeemPoints, amountBeforeLoyaltyAfterGC)
  const total = Math.max(0, amountBeforeLoyaltyAfterGC - loyaltyDiscount)

  // Points earned using settings (+ min order)
  const finalAmount = amountBeforeLoyaltyAfterGC - (redeemEnabled ? loyaltyRedeemPoints : 0)
  const pointsEarned = useMemo(() => {
    if (!customerLoyalty) return 0
    const active = loyaltySettings?.is_active !== false
    const earnOn = loyaltySettings?.earn_on_purchase_enabled !== false
    const rate = Number(loyaltySettings?.points_per_rupee ?? 1)
    const minOrder = Number(loyaltySettings?.minimum_order_amount ?? 0)
    if (!(active && earnOn)) return 0
    if (finalAmount < minOrder) return 0
    return Math.max(0, Math.floor(finalAmount * rate))
  }, [
    customerLoyalty,
    finalAmount,
    loyaltySettings?.is_active,
    loyaltySettings?.earn_on_purchase_enabled,
    loyaltySettings?.points_per_rupee,
    loyaltySettings?.minimum_order_amount,
  ])

  // Handlers
  const handleToggleRedeem = useCallback(
    (enabled: boolean) => {
      setRedeemEnabled(enabled)
      setLoyaltyRedeemPoints((prev) => (enabled ? Math.min(prev || 0, maxRedeemablePoints) : 0))
    },
    [maxRedeemablePoints],
  )

  // IMPORTANT: define this to avoid "handleChangePoints is not defined"
  const handleChangePoints = useCallback(
    (pts: number) => {
      const val = Math.max(0, Math.min(Math.floor(pts || 0), maxRedeemablePoints))
      setLoyaltyRedeemPoints(val)
    },
    [maxRedeemablePoints],
  )

  const handleCompletePayment = async () => {
    if (!isValidCheckoutCustomer(customer, { allowOfflineNegativeId: true })) {
      toast.error(CUSTOMER_REQUIRED_MESSAGE)
      onChangeCustomer?.()
      return
    }

    // Guard against insufficient wallet funds
    if (paymentMethod === "wallet") {
      const avail = customerWallet?.balance || 0
      if (avail < total) {
        toast.error(`Insufficient wallet balance. Available: ${formatCurrency(avail)}, Total: ${formatCurrency(total)}. Please choose Split Pay or another payment method.`)
        return
      }
    }

    if (paymentMethod === "split" && splitSecondMethod === "wallet") {
      const walletDue = Math.max(0, Math.round((total - splitCashAmount) * 100) / 100)
      const avail = customerWallet?.balance || 0
      if (avail < walletDue) {
        toast.error(`Wallet portion (${formatCurrency(walletDue)}) exceeds customer wallet balance (${formatCurrency(avail)}). Please adjust the split amount.`)
        return
      }
    }

    setIsProcessing(true)
    try {
      if (!idempotencyKeyRef.current) {
        idempotencyKeyRef.current =
          typeof crypto !== "undefined" && (crypto as any).randomUUID
            ? (crypto as any).randomUUID()
            : `${customer.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`
      }

      const today = getISTDateParts().iso
      const sourceStr = isWalkInSource ? "Walk-In" : customerSource;
      const splitDetail = paymentMethod === "split" 
        ? `[Split Payment: Cash ₹${splitCashAmount} + ${splitSecondMethod.toUpperCase()} ₹${Math.max(0, Math.round((total - splitCashAmount) * 100) / 100)}]`
        : "";
      const combinedNotes = [
        sourceStr ? `[Source: ${sourceStr}]` : "",
        splitDetail,
        notes
      ].filter(Boolean).join(" ");

      const finalPaymentMethod = paymentMethod === "split"
        ? `split (Cash: ₹${splitCashAmount}, ${splitSecondMethod.toUpperCase()}: ₹${Math.max(0, Math.round((total - splitCashAmount) * 100) / 100)})`
        : paymentMethod;

      const payload = {
        customer_id: customer.id,
        customer_phone: customer.phone,
        customer_name: customer.name,
        customer_email: customer.email,
        items: cartItems,
        payment_method: finalPaymentMethod,
        split_cash_amount: paymentMethod === "split" ? splitCashAmount : undefined,
        split_second_method: paymentMethod === "split" ? splitSecondMethod : undefined,
        tax_inclusive: taxInclusive,
        tax_rate: taxRate,
        referral_code: appliedReferral?.code || null,
        notes: combinedNotes,
        coupon_code: appliedCoupon?.code,
        coupon_discount: appliedCoupon ? couponDiscount : 0,
        manual_discount: !appliedCoupon ? Math.max(manualDiscount, referralDiscount) : 0,
        invoice_date: today,
        due_date: today,
        redeem_points: redeemEnabled ? loyaltyRedeemPoints : 0,
        points_earned_client: pointsEarned,
        gift_cards: giftCards,
        idempotency_key: idempotencyKeyRef.current,
        booking_id: bookingId,
        product_consumptions: productConsumptions
          .filter((c) => c.name && c.quantity > 0)
          .map((c) => ({
            inventory_id: c.inventory_id,
            name: c.name,
            sku: c.sku,
            quantity: c.quantity,
            unit: c.unit,
            service_name: c.service_name,
            staff_name: c.staff_name,
            notes: c.notes,
          })),
      }

      let isOfflineSale = false
      let data: any = null

      try {
        const res = await fetch("/api/checkout/finalize", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKeyRef.current! },
          body: JSON.stringify(payload),
        })
        if (res.status === 202) {
          isOfflineSale = true
          try {
            data = await res.json()
          } catch {}
        } else if (res.ok) {
          data = await res.json()
        } else {
          if (typeof navigator !== "undefined" && !navigator.onLine) {
            isOfflineSale = true
          } else {
            const errData = await res.json().catch(() => ({}))
            throw new Error(errData.message || `Checkout failed (${res.status})`)
          }
        }
      } catch (fetchErr: any) {
        if (
          (typeof navigator !== "undefined" && !navigator.onLine) ||
          fetchErr?.message?.toLowerCase().includes("offline") ||
          fetchErr?.message?.toLowerCase().includes("failed to fetch") ||
          fetchErr?.message?.toLowerCase().includes("networkerror")
        ) {
          isOfflineSale = true
        } else {
          throw fetchErr
        }
      }

      if (isOfflineSale) {
        // Queue in IndexedDB if Service Worker hasn't queued it
        if (!data?.queued) {
          try {
            await addToQueue({
              id: `sale_${Date.now()}_${Math.random().toString(36).slice(2)}`,
              tenant_id: "default",
              endpoint: "/api/checkout/finalize",
              method: "POST",
              payload,
              headers: { "Idempotency-Key": idempotencyKeyRef.current! },
              synced: false,
              timestamp: Date.now(),
            })
          } catch (qErr) {
            console.warn("[Checkout] Failed to queue sale offline:", qErr)
          }
        }

        const offlineInvoice: Invoice = {
          id: Math.floor(100000 + Math.random() * 900000),
          customer,
          items: cartItems,
          subtotal,
          discount: Math.max(manualDiscount, referralDiscount),
          couponCode: appliedCoupon ? appliedCoupon.code : undefined,
          couponDiscount: appliedCoupon ? couponDiscount : 0,
          loyaltyDiscount,
          giftCardDiscount,
          gst: gstAmount,
          total,
          taxInclusive,
          taxRate,
          share_token: `offline_${Date.now()}`,
          loyaltyPointsAvailable: (customerLoyalty?.points || 0) - (redeemEnabled ? loyaltyRedeemPoints : 0),
          loyaltyPointsEarned: pointsEarned,
          payment_method: paymentMethod,
          notes: (notes ? notes + " • " : "") + "[Offline Sale - Saved Locally & Pending Sync]",
          created_at: new Date().toISOString(),
        }
        onComplete(offlineInvoice)
        return
      }

      if (!data?.success || !data?.invoice) throw new Error(data?.message || "Failed to finalize checkout")

      // Refresh wallet balance if wallet was used
      if (paymentMethod === "wallet" || (paymentMethod === "split" && splitSecondMethod === "wallet")) {
        fetchCustomerWallet()
      }

      const serverTotals = data.totals || {
        subtotal,
        couponDiscount: appliedCoupon ? couponDiscount : Math.max(manualDiscount, referralDiscount),
        gstAmount,
        giftCardDiscount,
        loyaltyDiscount,
        total,
        taxInclusive,
        taxRate,
      }

      const invoice: Invoice = {
        id: data.invoice.id || Math.floor(Math.random() * 10000),
        customer,
        items: cartItems,
        subtotal: serverTotals.subtotal,
        discount: Math.max(manualDiscount, referralDiscount),
        couponCode: appliedCoupon ? appliedCoupon.code : undefined,
        couponDiscount: appliedCoupon ? couponDiscount : 0,
        loyaltyDiscount: serverTotals.loyaltyDiscount,
        giftCardDiscount: serverTotals.giftCardDiscount,
        gst: serverTotals.gstAmount,
        total: serverTotals.total,
        taxInclusive: serverTotals.taxInclusive !== undefined ? serverTotals.taxInclusive : taxInclusive,
        taxRate: serverTotals.taxRate !== undefined ? serverTotals.taxRate : taxRate,
        share_token: data.invoice.share_token,
        loyaltyPointsAvailable: (customerLoyalty?.points || 0) - (redeemEnabled ? loyaltyRedeemPoints : 0),
        loyaltyPointsEarned: pointsEarned,
        payment_method: paymentMethod,
        notes,
        created_at: new Date().toISOString(),
      }
      onComplete(invoice)
    } catch (e: any) {
      console.error(e)
      const msg = e?.message || "Failed to process payment. Please try again."
      if (msg.toLowerCase().includes("customer")) {
        toast.error(msg)
        onChangeCustomer?.()
      } else {
        toast.error(msg)
      }
    } finally {
      setIsProcessing(false)
    }
  }

  if (cartItems.length === 0) {
    return (
      <Card>
        <CardContent className="p-8 text-center">
          <ShoppingCart className="w-16 h-16 text-gray-400 mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-gray-900 mb-2">No Items in Cart</h2>
          <p className="text-gray-600 mb-6">
            Add some services or products or package or membership to proceed with checkout.
          </p>
          <Button onClick={onBack}>Go Back</Button>
        </CardContent>
      </Card>
    )
  }

  const savingsTotal = totalDiscount + giftCardDiscount
  const offersAppliedCount =
    (appliedCoupon ? 1 : 0) +
    (!appliedCoupon && discountPercent > 0 ? 1 : 0) +
    (appliedReferral ? 1 : 0) +
    giftCards.length
  const paymentMethodLabel: Record<string, string> = {
    cash: "Cash",
    card: "Card",
    upi: "UPI",
    wallet: "Wallet",
    split: "Split pay",
    stripe: "Stripe",
  }

  return (
    <div className="space-y-4 pb-2">
      {/* Customer bar */}
      <div className="rounded-xl border bg-white dark:bg-slate-950 px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-9 w-9 shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
              <User className="w-4 h-4 text-slate-600" />
            </div>
            <div className="min-w-0">
              <p className="font-semibold leading-tight truncate flex items-center gap-2">
                {customer.name}
                {activeMembership && (
                  <Badge className="bg-gold-100 text-gold-800 border-gold-300 hover:bg-gold-200">
                    <Star className="w-3 h-3 mr-1" />
                    {activeMembership.plan_name} Active
                  </Badge>
                )}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {customer.phone}
                {customer.email ? `, ${customer.email}` : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="bg-emerald-50 text-emerald-800 border-emerald-300 font-semibold text-xs flex items-center gap-1.5 py-0.5 px-2">
              <Wallet className="w-3.5 h-3.5 text-emerald-600" />
              Wallet {loadingWallet ? "..." : formatCurrency(customerWallet?.balance || 0)}
            </Badge>
            {customerLoyalty && (
              <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-300 font-semibold text-xs flex items-center gap-1.5 py-0.5 px-2">
                <Star className="w-3.5 h-3.5 text-amber-600" />
                {customerLoyalty.points} points
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-3 ml-auto">
            <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
              <Switch checked={isWalkInSource} onCheckedChange={setIsWalkInSource} />
              Walk-in
            </label>
            {onChangeCustomer && (
              <Button variant="outline" size="sm" className="h-8 text-xs" onClick={onChangeCustomer}>
                Change customer
              </Button>
            )}
          </div>
        </div>
            {!isWalkInSource && (
              <div className="mt-3 mb-4">
                <Label className="text-xs text-muted-foreground mb-1 block">Customer Type (Source)</Label>
                <Select value={customerSource} onValueChange={setCustomerSource}>
                  <SelectTrigger className="h-8 text-sm">
                    <SelectValue placeholder="Select type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Online">Online</SelectItem>
                    <SelectItem value="Referral">Referral</SelectItem>
                    <SelectItem value="Social Media">Social Media</SelectItem>
                    <SelectItem value="Phone Booking">Phone Booking</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 items-start">
        {/* Left: what is being billed */}
        <div className="lg:col-span-3 space-y-4">
          <Card className="py-0 gap-0">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold flex items-center gap-2">
                  <Receipt className="w-4 h-4" />
                  Items ({cartItems.length})
                </h3>
                <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={onBack}>
                  Edit items
                </Button>
              </div>
              <div className="space-y-2">
            {cartItems.map((item, index) => (
              <div key={index} className="flex justify-between items-start p-3 bg-gray-50 rounded-lg">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-medium">{item.name}</span>
                    <Badge
                      variant={
                        item.type === "service"
                          ? "default"
                          : item.type === "product"
                            ? "secondary"
                            : item.type === "package"
                              ? "outline"
                              : "destructive"
                      }
                      className={
                        item.type === "package"
                          ? "bg-purple-100 text-purple-800 border-purple-300"
                          : item.type === "membership"
                            ? "bg-gold-100 text-gold-800 border-gold-300"
                            : ""
                      }
                    >
                      {item.type}
                    </Badge>
                  </div>
                  {item.staff_members && item.staff_members.length > 1 ? (
                    <p className="text-sm text-muted-foreground">
                      Staff: {item.staff_members.map(s => `${s.name.split(' ')[0]} (${s.split_percentage}%)`).join(' + ')}
                    </p>
                  ) : item.staff_name ? (
                    <p className="text-sm text-muted-foreground">Staff: {item.staff_name}</p>
                  ) : null}
                  <p className="text-sm text-muted-foreground">
                    {formatCurrency(item.price)} × {item.quantity}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-medium">{formatCurrency(item.price * item.quantity)}</p>
                </div>
              </div>
            ))}
              </div>
            </CardContent>
          </Card>

            {/* Discounts and offers (collapsed by default; content stays mounted so nothing is lost) */}
          <Card className="py-0 gap-0">
              <button
                type="button"
                onClick={() => setShowOffers((v) => !v)}
                aria-expanded={showOffers}
                className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left rounded-xl hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex items-center gap-2 text-sm font-medium">
                  <Tag className="w-4 h-4" />
                  Discount, coupon or gift card
                </span>
                <span className="flex items-center gap-2">
                  {offersAppliedCount > 0 && savingsTotal > 0 && (
                    <span className="text-xs font-semibold text-green-700">-{formatCurrency(savingsTotal)}</span>
                  )}
                  {showOffers ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </span>
              </button>
              <div className={showOffers ? "grid gap-x-6 gap-y-5 md:grid-cols-2 px-4 pb-4 pt-4 border-t" : "hidden"}>
          {/* Coupons */}
          <div className="space-y-2">
            <Label className="flex items-center gap-2">
              <Tag className="w-4 h-4" />
              Apply Coupon
            </Label>
            <CouponSelector
              orderAmount={subtotal}
              appliedCoupon={appliedCoupon}
              onCouponApplied={(coupon) => {
                setAppliedCoupon(coupon as UICoupon)
                setDiscountPercent(0)
              }}
              onCouponRemoved={() => setAppliedCoupon(null)}
              customer={customer}
            />
          </div>

          {/* Referral Code (First-Time Visit) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
                <Sparkles className="w-3.5 h-3.5 text-purple-600" />
                Referral Code (First-Timer)
              </Label>
              {appliedReferral && (
                <Badge className="bg-purple-100 text-purple-800 border-purple-200 text-[10px]">
                  Applied
                </Badge>
              )}
            </div>

            {appliedReferral ? (
              <div className="flex items-center justify-between p-2.5 bg-purple-50/80 border border-purple-200 rounded-lg text-xs">
                <div>
                  <div className="font-bold text-purple-950 font-mono tracking-wide">
                    {appliedReferral.code}
                  </div>
                  <div className="text-[11px] text-purple-700">
                    Referred by <strong>{appliedReferral.referrer_name}</strong>
                    {appliedReferral.discount_amount > 0 && ` • ₹${appliedReferral.discount_amount} OFF`}
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleRemoveReferral}
                  className="h-7 text-xs text-red-600 hover:text-red-700 hover:bg-red-50"
                >
                  Remove
                </Button>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex gap-2">
                  <Input
                    placeholder="Enter referral code (e.g. REF1042)"
                    value={referralInput}
                    onChange={(e) => {
                      setReferralInput(e.target.value.toUpperCase())
                      if (referralError) setReferralError("")
                    }}
                    className="h-9 text-xs font-mono uppercase bg-white"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleApplyReferral}
                    disabled={!referralInput.trim() || validatingReferral}
                    className="h-9 px-3 text-xs font-medium border-purple-200 text-purple-700 hover:bg-purple-50 shrink-0"
                  >
                    {validatingReferral ? "Checking..." : "Apply"}
                  </Button>
                </div>
                {referralError && (
                  <p className="text-[11px] text-red-600 font-medium">{referralError}</p>
                )}
              </div>
            )}
          </div>

          {/* Manual discount */}
          <div className="space-y-2">
            <Label htmlFor="discount" className="flex items-center justify-between">
              <span className="flex items-center gap-2">
                <Percent className="w-4 h-4" />
                Discount Percentage
              </span>
              {discountLimit < 100 && (
                <span className="text-xs text-muted-foreground font-normal">Cap: max {discountLimit}%</span>
              )}
            </Label>
            <Input
              id="discount"
              type="number"
              min="0"
              max={discountLimit}
              value={discountPercent}
              onChange={(e) => {
                const val = Number(e.target.value) || 0
                setDiscountPercent(Math.min(val, discountLimit))
              }}
              placeholder={`Enter discount % (max ${discountLimit}%)`}
              disabled={!!appliedCoupon}
            />
            {appliedCoupon && (
              <p className="text-xs text-gray-500">Manual discount is disabled while a coupon is applied.</p>
            )}
          </div>

          {/* Gift Cards */}
          <div className="space-y-2">
            <Label>Apply Gift Card</Label>
            <GiftCardRedeemer baseDue={amountBeforeLoyalty} onChange={(cards) => setGiftCards(cards)} />
          </div>
              </div>
            </Card>

            {/* Loyalty points */}
          <Card className="py-0 gap-0">
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <button
                  type="button"
                  onClick={() => setShowLoyalty((v) => !v)}
                  aria-expanded={showLoyalty}
                  className="flex items-center gap-2 text-left min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                >
                  <Star className="w-4 h-4 text-amber-500 shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">Loyalty points</span>
                    <span className="block text-xs text-muted-foreground truncate">
                      {customerLoyalty
                        ? `${customerLoyalty.points} available${pointsEarned > 0 ? `, earns +${pointsEarned} on this bill` : ""}`
                        : "Not enrolled"}
                    </span>
                  </span>
                  {showLoyalty ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
                </button>
                {customerLoyalty && (
                  <label className="flex items-center gap-2 text-xs text-muted-foreground shrink-0 cursor-pointer">
                    Redeem
                    <Switch
                      checked={redeemEnabled}
                      onCheckedChange={(v) => handleToggleRedeem(v)}
                      disabled={maxRedeemablePoints === 0}
                    />
                  </label>
                )}
              </div>
              {customerLoyalty && redeemEnabled && maxRedeemablePoints > 0 && (
                <div className="px-4 pb-4 pt-3 border-t space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span>
                      Using <strong>{loyaltyRedeemPoints}</strong> points ({formatCurrency(loyaltyDiscount)} off)
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-xs"
                      onClick={() => handleChangePoints(maxRedeemablePoints)}
                    >
                      Use max ({maxRedeemablePoints})
                    </Button>
                  </div>
                  <Slider
                    value={[loyaltyRedeemPoints]}
                    min={0}
                    max={maxRedeemablePoints}
                    step={1}
                    onValueChange={(v) => handleChangePoints(v[0] ?? 0)}
                    aria-label="Points to redeem"
                  />
                </div>
              )}
              <div className={showLoyalty ? "px-4 pb-4 border-t pt-4" : "hidden"}>
                <LoyaltyCheckout
                  customerLoyalty={customerLoyalty}
                  redeemEnabled={redeemEnabled}
                  pointsToRedeem={redeemEnabled ? loyaltyRedeemPoints : 0}
                  maxRedeemablePoints={maxRedeemablePoints}
                  finalAmount={amountBeforeLoyaltyAfterGC - (redeemEnabled ? loyaltyRedeemPoints : 0)}
                  pointsEarned={pointsEarned}
                  earningRate={loyaltySettings?.points_per_rupee ?? 1}
                  maxRedeemPercent={loyaltySettings?.max_redemption_percent ?? 50}
                  minOrderAmount={loyaltySettings?.minimum_order_amount ?? 0}
                  expiringSoonPoints={expiringSoon?.points ?? 0}
                  expiringSoonDays={expiringSoon?.days ?? 7}
                  onToggleRedeem={handleToggleRedeem}
                  onChangePoints={handleChangePoints}
                />
              </div>
            </Card>

          {/* Salon product consumption (optional) */}
          <Card className="py-0 gap-0">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Beaker className="w-4 h-4 text-purple-600 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium flex items-center gap-2">
                      Products used
                      {productConsumptions.length > 0 && (
                        <Badge variant="outline" className="text-xs bg-purple-100 text-purple-700 border-purple-300">
                          {productConsumptions.length}
                        </Badge>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">Optional. Deducted from inventory when the bill is completed.</p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddConsumptionRow}
                  className="h-8 gap-1.5 text-xs border-purple-300 text-purple-700 hover:bg-purple-100 hover:text-purple-800 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add product
                </Button>
              </div>
              {productConsumptions.length > 0 && (
              <div className="space-y-3 pt-2">
                {productConsumptions.map((consumption, idx) => (
                  <div
                    key={consumption.id}
                    className="p-3 bg-white dark:bg-slate-900 rounded-md border border-purple-200/80 shadow-xs space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-purple-900 dark:text-purple-200">
                        Item #{idx + 1}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-red-500 hover:text-red-700 hover:bg-red-50"
                        onClick={() => handleRemoveConsumptionRow(consumption.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      {/* Product Selector / Name */}
                      <div className="sm:col-span-6 space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Product (from inventory)</Label>
                        <Select
                          value={consumption.inventory_id ? String(consumption.inventory_id) : "custom"}
                          onValueChange={(val) => {
                            if (val === "custom") {
                              handleUpdateConsumptionRow(consumption.id, { inventory_id: undefined, name: "" })
                            } else {
                              handleUpdateConsumptionRow(consumption.id, { inventory_id: Number(val) })
                            }
                          }}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder="Select product..." />
                          </SelectTrigger>
                          <SelectContent className="max-h-60">
                            <SelectItem value="custom">-- Custom Product Name --</SelectItem>
                            {inventoryList.map((inv) => (
                              <SelectItem key={inv.id} value={String(inv.id)}>
                                {inv.name || inv.item_name} ({inv.quantity} {inv.unit} left)
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {(!consumption.inventory_id || consumption.name === "") && (
                          <Input
                            placeholder="Enter product name (e.g. Majirel 5.1)"
                            value={consumption.name}
                            onChange={(e) => handleUpdateConsumptionRow(consumption.id, { name: e.target.value })}
                            className="h-7 text-xs mt-1"
                          />
                        )}
                      </div>

                      {/* Quantity */}
                      <div className="sm:col-span-3 space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Qty Deducted</Label>
                        <Input
                          type="number"
                          step="any"
                          min="0.1"
                          placeholder="30"
                          value={consumption.quantity || ""}
                          onChange={(e) =>
                            handleUpdateConsumptionRow(consumption.id, { quantity: Number(e.target.value) || 0 })
                          }
                          className="h-8 text-xs font-semibold"
                        />
                      </div>

                      {/* Unit */}
                      <div className="sm:col-span-3 space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Unit</Label>
                        <Select
                          value={consumption.unit || "ml"}
                          onValueChange={(val) => handleUpdateConsumptionRow(consumption.id, { unit: val })}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="ml">ml (Milliliters)</SelectItem>
                            <SelectItem value="gm">gm (Grams)</SelectItem>
                            <SelectItem value="pcs">pcs (Pieces)</SelectItem>
                            <SelectItem value="tubes">tubes</SelectItem>
                            <SelectItem value="sachets">sachets</SelectItem>
                            <SelectItem value="drops">drops / pumps</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {/* Secondary details: Service and Staff */}
                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                      <div>
                        <Label className="text-[10px] text-muted-foreground">For Service (Optional)</Label>
                        <Input
                          placeholder="Service name"
                          value={consumption.service_name || ""}
                          onChange={(e) =>
                            handleUpdateConsumptionRow(consumption.id, { service_name: e.target.value })
                          }
                          className="h-6 text-[11px]"
                        />
                      </div>
                      <div>
                        <Label className="text-[10px] text-muted-foreground">Used By Stylist (Optional)</Label>
                        <Input
                          placeholder="Staff stylist"
                          value={consumption.staff_name || ""}
                          onChange={(e) =>
                            handleUpdateConsumptionRow(consumption.id, { staff_name: e.target.value })
                          }
                          className="h-6 text-[11px]"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              )}
            </CardContent>
          </Card>

          {/* Notes (optional) */}
          <Card className="py-0 gap-0">
            <CardContent className="p-4">
              {showNotes ? (
                <div className="space-y-2">
                  <Label htmlFor="notes">Note</Label>
                  <Textarea
                    id="notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Anything to remember about this visit"
                    rows={2}
                    autoFocus={!notes}
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowNotes(true)}
                  className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  Add a note
                </button>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right: how it is paid */}
        <Card className="lg:col-span-2 py-0 gap-0 lg:sticky lg:top-20 lg:max-h-[calc(100vh-11rem)] lg:overflow-y-auto">
          <CardContent className="p-4 space-y-5">
            {/* Payment method */}
            <div className="space-y-3">
              <h3 className="font-semibold flex items-center gap-2">
                <CreditCard className="w-4 h-4" />
                Payment method
              </h3>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: "cash", label: "Cash", icon: Banknote },
                { id: "card", label: "Card", icon: CreditCard },
                { id: "upi", label: "UPI", icon: Smartphone },
                { id: "wallet", label: "Wallet", icon: Wallet },
                { id: "split", label: "Split Pay", icon: Split },
                { id: "stripe", label: "Stripe", icon: Globe },
              ].map((m) => {
                const Icon = m.icon
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setPaymentMethod(m.id)
                      if (m.id === "split" && splitCashAmount === 0) {
                        setSplitCashAmount(Math.round((total / 2) * 100) / 100)
                      }
                    }}
                    className={`p-3 border rounded-lg flex flex-col items-center gap-1.5 transition-colors ${
                      paymentMethod === m.id
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-gray-200 hover:border-gray-300"
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="text-xs font-medium">{m.label}</span>
                  </button>
                )
              })}
            </div>
            {/* Wallet Payment Details & Live Balance Deduction Preview */}
            {paymentMethod === "wallet" && (
              <div className="p-3.5 bg-emerald-50/80 border border-emerald-200 rounded-lg space-y-3 mt-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-emerald-700" />
                    <span className="text-xs font-bold text-emerald-950">Prepaid Wallet Payment</span>
                  </div>
                  <Badge variant="outline" className="bg-white border-emerald-300 text-emerald-800 text-xs font-bold">
                    Available: {loadingWallet ? "..." : formatCurrency(customerWallet?.balance || 0)}
                  </Badge>
                </div>

                {(customerWallet?.balance || 0) >= total ? (
                  <div className="space-y-1.5 text-xs text-emerald-900 bg-white/90 p-2.5 rounded-md border border-emerald-200 shadow-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Amount to Deduct:</span>
                      <span className="font-bold text-emerald-950">{formatCurrency(total)}</span>
                    </div>
                    <div className="flex justify-between text-[11px] text-muted-foreground">
                      <span>Remaining Balance:</span>
                      <span className="font-semibold text-emerald-800">
                        {formatCurrency((customerWallet?.balance || 0) - total)}
                      </span>
                    </div>
                    <div className="pt-1.5 border-t border-emerald-100 flex items-center gap-1.5 text-[11px] text-emerald-700 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      Sufficient wallet balance. Funds will be auto-debited on completion.
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5 text-xs bg-amber-50/90 p-2.5 rounded-md border border-amber-200">
                    <div className="flex justify-between text-amber-950 font-semibold">
                      <span>Short by:</span>
                      <span className="text-red-600 font-bold">
                        {formatCurrency(total - (customerWallet?.balance || 0))}
                      </span>
                    </div>
                    <p className="text-[11px] text-amber-800">
                      Customer has only {formatCurrency(customerWallet?.balance || 0)}. Insufficient to pay the full bill of {formatCurrency(total)}.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        const avail = Math.max(0, customerWallet?.balance || 0)
                        setPaymentMethod("split")
                        setSplitSecondMethod("wallet")
                        setSplitCashAmount(Math.max(0, Math.round((total - avail) * 100) / 100))
                      }}
                      className="w-full h-8 text-xs bg-amber-600 hover:bg-amber-700 text-white font-semibold gap-1.5"
                    >
                      <Split className="w-3.5 h-3.5" />
                      Split with Wallet (Pay {formatCurrency(customerWallet?.balance || 0)} from Wallet + Rest in Cash)
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* Split Payment Details */}
            {paymentMethod === "split" && (
              <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg space-y-3 mt-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-amber-900">Split Payment Breakdown</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-6 text-xs bg-white text-amber-800 border-amber-300 hover:bg-amber-100"
                    onClick={() => setSplitCashAmount(Math.round((total / 2) * 100) / 100)}
                  >
                    Split 50 / 50
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs text-amber-900">Cash Amount (₹)</Label>
                    <Input
                      type="number"
                      step="any"
                      min="0"
                      max={total}
                      value={splitCashAmount || ""}
                      onChange={(e) => setSplitCashAmount(Math.min(total, Math.max(0, Number(e.target.value) || 0)))}
                      className="h-8 text-xs font-semibold bg-white"
                      placeholder="0"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <Label className="text-xs text-amber-900">Second Method</Label>
                      <select
                        value={splitSecondMethod}
                        onChange={(e) => setSplitSecondMethod(e.target.value)}
                        className="text-[11px] bg-white border border-amber-300 rounded px-1.5 py-0.5"
                      >
                        <option value="upi">UPI</option>
                        <option value="card">Card</option>
                        <option value="stripe">Stripe</option>
                        <option value="wallet">Wallet</option>
                      </select>
                    </div>
                    <div className="h-8 px-3 rounded-md border border-amber-200 bg-white flex items-center justify-between text-xs font-semibold text-amber-900">
                      <span>{splitSecondMethod.toUpperCase()}:</span>
                      <span>{formatCurrency(Math.max(0, Math.round((total - splitCashAmount) * 100) / 100))}</span>
                    </div>
                  </div>
                </div>

                {splitSecondMethod === "wallet" && (
                  <div className="p-2.5 bg-white/90 rounded border border-amber-200 text-xs space-y-1.5">
                    <div className="flex items-center justify-between text-amber-950">
                      <span className="flex items-center gap-1.5 font-medium">
                        <Wallet className="w-3.5 h-3.5 text-emerald-600" />
                        Available Wallet Balance: <strong>{formatCurrency(customerWallet?.balance || 0)}</strong>
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 text-[11px] text-emerald-700 hover:bg-emerald-50 px-2 font-semibold"
                        onClick={() => {
                          const avail = Math.max(0, customerWallet?.balance || 0)
                          const neededCash = Math.max(0, Math.round((total - avail) * 100) / 100)
                          setSplitCashAmount(neededCash)
                        }}
                      >
                        Use Max Wallet
                      </Button>
                    </div>
                    {Math.max(0, Math.round((total - splitCashAmount) * 100) / 100) > (customerWallet?.balance || 0) && (
                      <p className="text-[11px] text-red-600 font-semibold">
                        ⚠ Wallet portion exceeds available balance of {formatCurrency(customerWallet?.balance || 0)}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
            </div>

            {/* Bill */}
            <div className="space-y-2 text-sm pt-1">
            <div className="flex justify-between">
              <span>Subtotal:</span>
              <span>{formatCurrency(subtotal)}</span>
            </div>

            {appliedCoupon && couponDiscount > 0 && (
              <div className="flex justify-between text-green-600">
                <span className="flex items-center gap-1">
                  <Tag className="w-4 h-4" />
                  Coupon ({appliedCoupon.code})
                </span>
                <span>-{formatCurrency(couponDiscount)}</span>
              </div>
            )}

            {!appliedCoupon && discountPercent > 0 && (
              <div className="flex justify-between text-green-600">
                <span>Manual Discount ({discountPercent}%):</span>
                <span>-{formatCurrency(manualDiscount)}</span>
              </div>
            )}

            {!appliedCoupon && appliedReferral && referralDiscount > 0 && (
              <div className="flex justify-between text-purple-600">
                <span className="flex items-center gap-1 font-medium">
                  <Sparkles className="w-4 h-4" />
                  Referral Discount ({appliedReferral.code})
                </span>
                <span>-{formatCurrency(referralDiscount)}</span>
              </div>
            )}

            <div className="flex justify-between">
              <span>GST ({taxRate}%{taxInclusive ? " included" : ""}):</span>
              <span>{formatCurrency(gstAmount)}</span>
            </div>

            {giftCardDiscount > 0 && (
              <div className="flex justify-between text-purple-700">
                <span>Gift Cards</span>
                <span>-{formatCurrency(giftCardDiscount)}</span>
              </div>
            )}

            {redeemEnabled && loyaltyDiscount > 0 && (
              <div className="flex justify-between text-purple-600">
                <span className="flex items-center gap-1">
                  <Star className="w-4 h-4" />
                  Loyalty Redeemed
                </span>
                <span>-{formatCurrency(loyaltyDiscount)}</span>
              </div>
            )}

            <Separator />
            <div className="flex justify-between text-lg font-bold">
              <span>Total:</span>
              <span>{formatCurrency(total)}</span>
            </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Pay bar: always visible at the bottom of the screen */}
      <div className="sticky bottom-0 z-20 -mx-1 px-1 pb-1">
        <div className="rounded-xl border bg-white/95 dark:bg-slate-950/95 backdrop-blur shadow-lg px-4 py-3 flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <p className="text-xs text-muted-foreground">
              Paying by {paymentMethodLabel[paymentMethod] || paymentMethod}
              {savingsTotal > 0 ? `, saving ${formatCurrency(savingsTotal)}` : ""}
            </p>
            <p className="text-xl font-bold leading-tight">{formatCurrency(total)}</p>
          </div>
          <div className="flex w-full sm:w-auto gap-2">
          <Button variant="outline" onClick={onBack} className="bg-transparent">
            Back
          </Button>
          <Button onClick={handleCompletePayment} disabled={isProcessing} size="lg" className="flex-1 sm:flex-none sm:min-w-[200px]">
            {isProcessing ? "Processing..." : `Complete payment ${formatCurrency(total)}`}
          </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default CheckoutScreenComp
export { CheckoutScreenComp as CheckoutScreen }
