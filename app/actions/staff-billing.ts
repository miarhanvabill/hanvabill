"use server"

import { revalidatePath } from "next/cache"
import { withStaffAuth } from "@/lib/staff-auth"
import { ensureStaffPortalSchema } from "@/app/actions/staff-portal"
import { finalizeCheckout, type FinalizeCheckoutInput } from "@/app/actions/checkout"
import { CUSTOMER_REQUIRED_MESSAGE, isUnknownCustomerName } from "@/lib/customer-validation"
import {
  resolveEffectiveDiscountPercent,
  resolveAuthorizedManualDiscount,
} from "@/lib/staff-billing-utils"

export interface StaffBillingCatalogItem {
  id: number
  name: string
  price: number
  type: "service" | "product" | "package" | "membership"
  category?: string
  duration_minutes?: number
  stock_quantity?: number
  meta_label?: string
}

export interface StaffBillingCustomer {
  id: number
  full_name: string
  phone_number: string
  email?: string | null
  wallet_balance?: number
}

export interface StaffCustomerPerks {
  walletBalance: number
  loyaltyPoints: number
  membership: {
    id: number
    plan_name: string
    discount_percentage: number
    end_date?: string
  } | null
}

function assertStaffCanBill(staff: any) {
  if (!staff || staff.can_create_bills !== true) {
    throw new Error("Self-billing is not enabled for your account. Ask your salon administrator to enable it in Manage Staff.")
  }
}

async function resolveDiscountPolicy(sql: any, tenantId: string, staff: any) {
  const settingsRows = await sql`
    SELECT setting_key, setting_value
    FROM store_settings
    WHERE tenant_id = ${String(tenantId)}
      AND setting_key IN ('business.taxRate', 'payments.taxInclusive', 'payments.discountLimit')
  `.catch(() => [])

  let taxRate = 18
  let taxInclusive = true
  let storeDiscountLimit = 100

  for (const row of settingsRows || []) {
    if (row.setting_key === "business.taxRate") {
      const val = Number.parseFloat(row.setting_value)
      if (!isNaN(val)) taxRate = val
    } else if (row.setting_key === "payments.taxInclusive") {
      taxInclusive = row.setting_value === "true" || row.setting_value === true
    } else if (row.setting_key === "payments.discountLimit") {
      const val = Number.parseFloat(row.setting_value)
      if (!isNaN(val)) storeDiscountLimit = Math.max(0, Math.min(100, val))
    }
  }

  const canApplyDiscounts = Boolean(staff?.can_apply_discounts)
  const rawStaffLimit = Number(staff?.max_billing_discount_percent || 0)
  const effectiveMaxDiscountPercent = resolveEffectiveDiscountPercent(
    canApplyDiscounts,
    rawStaffLimit,
    storeDiscountLimit
  )

  return {
    taxRate,
    taxInclusive,
    storeDiscountLimit,
    canApplyDiscounts,
    effectiveMaxDiscountPercent,
  }
}

export async function getStaffBillingData(bookingId?: number) {
  return await withStaffAuth(async ({ staff, sql, tenantId }) => {
    await ensureStaffPortalSchema(sql)

    const allowed = staff.can_create_bills === true
    const [policy, tenantRows] = await Promise.all([
      resolveDiscountPolicy(sql, tenantId, staff),
      sql`SELECT name FROM tenants WHERE id = ${Number(tenantId)} OR tenant_key = ${String(tenantId)} LIMIT 1`.catch(() => []),
    ])

    const salonName = tenantRows?.[0]?.name || "Hanva Salon"

    if (!allowed) {
      return {
        success: true,
        authorized: false,
        staff: {
          id: Number(staff.id),
          name: String(staff.name || "Staff"),
          role: String(staff.role || "Staff"),
          can_create_bills: false,
          can_apply_discounts: false,
          max_billing_discount_percent: 0,
        },
        salonName,
      }
    }

    const [
      servicesRows,
      productsRows,
      packagesRows,
      membershipRows,
      teamRows,
      couponRows,
      loyaltyRows,
      recentBillsRows,
    ] = await Promise.all([
      sql`
        SELECT id, name, price, duration_minutes, category
        FROM services
        WHERE tenant_id = ${tenantId} AND COALESCE(is_active, true) = true
        ORDER BY name ASC
      `.catch(() => []),

      sql`
        SELECT id, name, price, COALESCE(stock_quantity, 0) as stock_quantity, COALESCE(category, 'Retail') as category
        FROM products
        WHERE tenant_id = ${tenantId} AND COALESCE(is_active, true) = true
        ORDER BY name ASC
      `.catch(() => []),

      sql`
        SELECT id, name, package_price, price, validity_days
        FROM service_packages
        WHERE (tenant_id = ${tenantId} OR tenant_id IS NULL)
          AND COALESCE(is_active::text, 'true') = 'true'
          AND name NOT LIKE '[DELETED] %'
        ORDER BY id DESC
      `.catch(() => []),

      sql`
        SELECT id, name, price, duration_months, discount_percentage
        FROM membership_plans
        WHERE tenant_id = ${tenantId} AND COALESCE(status, 'active') = 'active'
        ORDER BY price ASC
      `.catch(() => []),

      sql`
        SELECT id, name, role
        FROM staff
        WHERE tenant_id = ${tenantId} AND is_active = true
        ORDER BY name ASC
      `.catch(() => []),

      sql`
        SELECT id, code, name, description, discount_type, discount_value, min_order_amount, max_discount
        FROM coupons
        WHERE tenant_id = ${tenantId}
          AND is_active = true
          AND valid_from <= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
          AND valid_until >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
          AND (usage_limit IS NULL OR used_count < usage_limit)
        ORDER BY discount_value DESC
      `.catch(() => []),

      sql`
        SELECT is_active, earn_on_purchase_enabled, points_per_rupee, max_redemption_percent, minimum_order_amount
        FROM loyalty_settings
        WHERE tenant_id = ${tenantId}
        ORDER BY id DESC
        LIMIT 1
      `.catch(() => []),

      sql`
        SELECT DISTINCT ON (i.id)
          i.id,
          i.invoice_number,
          i.amount,
          i.payment_method,
          i.share_token,
          i.created_at::timestamptz as created_at,
          i.billing_source,
          COALESCE(c.full_name, 'Client') as customer_name,
          COALESCE(c.phone_number, '') as customer_phone
        FROM invoices i
        LEFT JOIN customers c ON i.customer_id = c.id AND c.tenant_id = ${tenantId}
        WHERE i.tenant_id = ${tenantId}
          AND (i.created_at::timestamptz AT TIME ZONE 'Asia/Kolkata')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
          AND (
            i.billed_by_staff_id = ${Number(staff.id)}
            OR EXISTS (
              SELECT 1 FROM staff_commission_splits scs
              WHERE scs.invoice_id = i.id AND scs.staff_id = ${Number(staff.id)}
            )
          )
        ORDER BY i.id DESC
        LIMIT 25
      `.catch(() => []),
    ])

    let bookingPrefill: any = null
    if (bookingId && !isNaN(Number(bookingId))) {
      const bId = Number(bookingId)
      const [bRows, paidRows] = await Promise.all([
        sql`
          SELECT
            b.id, b.booking_number, b.customer_id, b.staff_id,
            TO_CHAR(b.booking_date, 'YYYY-MM-DD') as booking_date,
            b.booking_time, b.total_amount, b.status, b.notes,
            c.full_name as customer_name, c.phone_number as customer_phone, c.email as customer_email,
            st.name as staff_name
          FROM bookings b
          LEFT JOIN customers c ON b.customer_id = c.id AND c.tenant_id = ${tenantId}
          LEFT JOIN staff st ON b.staff_id = st.id AND st.tenant_id = ${tenantId}
          WHERE b.id = ${bId} AND b.tenant_id = ${tenantId}
          LIMIT 1
        `.catch(() => []),
        sql`
          SELECT id, invoice_number, share_token, amount
          FROM invoices
          WHERE booking_id = ${bId} AND tenant_id = ${tenantId} AND status = 'paid'
          ORDER BY id DESC LIMIT 1
        `.catch(() => []),
      ])

      if (bRows && bRows.length > 0) {
        const b = bRows[0]
        const svcRows = await sql`
          SELECT bs.service_id, s.name as service_name, bs.price, bs.quantity
          FROM booking_services bs
          JOIN services s ON bs.service_id = s.id AND (s.tenant_id = ${tenantId} OR s.tenant_id IS NULL)
          WHERE bs.booking_id = ${bId}
        `.catch(() => [])

        const items = (svcRows || []).map((s: any) => ({
          id: Number(s.service_id),
          name: String(s.service_name || "Salon Service"),
          price: Number(s.price || 0),
          quantity: Number(s.quantity || 1),
          type: "service" as const,
          staff_id: b.staff_id ? Number(b.staff_id) : Number(staff.id),
          staff_name: b.staff_name || staff.name,
        }))

        bookingPrefill = {
          bookingId: bId,
          bookingNumber: b.booking_number,
          bookingDate: b.booking_date,
          bookingTime: b.booking_time,
          notes: b.notes || "",
          alreadyPaidInvoice: paidRows?.[0]
            ? {
                id: Number(paidRows[0].id),
                invoice_number: String(paidRows[0].invoice_number),
                share_token: String(paidRows[0].share_token || ""),
                amount: Number(paidRows[0].amount || 0),
              }
            : null,
          customer:
            b.customer_id && !isUnknownCustomerName(b.customer_name)
              ? {
                  id: Number(b.customer_id),
                  full_name: String(b.customer_name),
                  phone_number: String(b.customer_phone || ""),
                  email: b.customer_email || null,
                }
              : null,
          items,
        }
      }
    }

    return {
      success: true,
      authorized: true,
      salonName,
      staff: {
        id: Number(staff.id),
        name: String(staff.name || "Staff"),
        role: String(staff.role || "Staff"),
        can_create_bills: true,
        can_apply_discounts: policy.canApplyDiscounts,
        max_billing_discount_percent: policy.effectiveMaxDiscountPercent,
      },
      policy,
      loyaltySettings: loyaltyRows?.[0]
        ? {
            is_active: Boolean(loyaltyRows[0].is_active),
            earn_on_purchase_enabled: Boolean(loyaltyRows[0].earn_on_purchase_enabled),
            points_per_rupee: Number(loyaltyRows[0].points_per_rupee || 1),
            max_redemption_percent: Number(loyaltyRows[0].max_redemption_percent || 50),
            minimum_order_amount: Number(loyaltyRows[0].minimum_order_amount || 100),
          }
        : {
            is_active: false,
            earn_on_purchase_enabled: false,
            points_per_rupee: 1,
            max_redemption_percent: 50,
            minimum_order_amount: 100,
          },
      services: (servicesRows || []).map((s: any) => ({
        id: Number(s.id),
        name: String(s.name),
        price: Number(s.price || 0),
        type: "service" as const,
        category: String(s.category || "General"),
        duration_minutes: Number(s.duration_minutes || 30),
      })),
      products: (productsRows || []).map((p: any) => ({
        id: Number(p.id),
        name: String(p.name),
        price: Number(p.price || 0),
        type: "product" as const,
        category: String(p.category || "Retail"),
        stock_quantity: Number(p.stock_quantity || 0),
      })),
      packages: (packagesRows || []).map((pkg: any) => ({
        id: Number(pkg.id),
        name: String(pkg.name),
        price: Number(pkg.package_price ?? pkg.price ?? 0),
        type: "package" as const,
        category: "Packages",
        meta_label: pkg.validity_days ? `${pkg.validity_days}d validity` : "Service Package",
      })),
      memberships: (membershipRows || []).map((m: any) => ({
        id: Number(m.id),
        name: String(m.name),
        price: Number(m.price || 0),
        type: "membership" as const,
        category: "Memberships",
        meta_label: `${Number(m.duration_months || 12)}m • ${Number(m.discount_percentage || 0)}% off`,
      })),
      staffList: (teamRows || []).map((tm: any) => ({
        id: Number(tm.id),
        name: String(tm.name),
        role: String(tm.role || "Stylist"),
      })),
      coupons: (couponRows || []).map((c: any) => ({
        id: Number(c.id),
        code: String(c.code),
        name: String(c.name || c.code),
        description: String(c.description || ""),
        discount_type: String(c.discount_type || "percentage"),
        discount_value: Number(c.discount_value || 0),
        min_order_amount: Number(c.min_order_amount || 0),
        max_discount: c.max_discount != null ? Number(c.max_discount) : null,
      })),
      recentBills: (recentBillsRows || []).map((inv: any) => ({
        id: Number(inv.id),
        invoice_number: String(inv.invoice_number),
        amount: Number(inv.amount || 0),
        payment_method: String(inv.payment_method || "cash"),
        share_token: String(inv.share_token || ""),
        customer_name: String(inv.customer_name || "Client"),
        customer_phone: String(inv.customer_phone || ""),
        billing_source: String(inv.billing_source || "admin_pos"),
        created_at: inv.created_at ? new Date(inv.created_at).toISOString() : new Date().toISOString(),
      })),
      bookingPrefill,
    }
  })
}

export async function searchStaffBillingCustomers(query: string): Promise<StaffBillingCustomer[]> {
  return await withStaffAuth(async ({ staff, sql, tenantId }) => {
    assertStaffCanBill(staff)
    const q = String(query || "").trim()
    const rows = q
      ? await sql`
          SELECT id, full_name, phone_number, email, COALESCE(wallet_balance, 0) as wallet_balance
          FROM customers
          WHERE tenant_id = ${tenantId}
            AND (
              full_name ILIKE ${"%" + q + "%"}
              OR phone_number LIKE ${"%" + q.replace(/\D/g, "") + "%"}
            )
          ORDER BY updated_at DESC NULLS LAST, id DESC
          LIMIT 25
        `.catch(() => [])
      : await sql`
          SELECT id, full_name, phone_number, email, COALESCE(wallet_balance, 0) as wallet_balance
          FROM customers
          WHERE tenant_id = ${tenantId}
          ORDER BY id DESC
          LIMIT 20
        `.catch(() => [])

    return (rows || [])
      .filter((c: any) => !isUnknownCustomerName(c.full_name))
      .map((c: any) => ({
        id: Number(c.id),
        full_name: String(c.full_name),
        phone_number: String(c.phone_number || ""),
        email: c.email || null,
        wallet_balance: Number(c.wallet_balance || 0),
      }))
  })
}

export async function createStaffBillingCustomer(input: {
  full_name: string
  phone_number: string
  email?: string
  gender?: string
}): Promise<{ success: boolean; customer?: StaffBillingCustomer; message?: string }> {
  return await withStaffAuth(async ({ staff, sql, tenantId }) => {
    assertStaffCanBill(staff)

    const cleanName = String(input.full_name || "").trim()
    const digits = String(input.phone_number || "").replace(/\D/g, "")
    const cleanPhone = digits.length >= 10 ? digits.slice(-10) : digits

    if (!cleanName || isUnknownCustomerName(cleanName)) {
      return { success: false, message: CUSTOMER_REQUIRED_MESSAGE }
    }
    if (cleanPhone.length < 10 || cleanPhone === "0000000000") {
      return { success: false, message: "Please enter a valid 10-digit mobile number." }
    }

    const existing = await sql`
      SELECT id, full_name, phone_number, email, COALESCE(wallet_balance, 0) as wallet_balance
      FROM customers
      WHERE tenant_id = ${tenantId}
        AND (phone_number = ${cleanPhone} OR phone_number LIKE ${"%" + cleanPhone})
      LIMIT 1
    `.catch(() => [])

    if (existing && existing.length > 0) {
      return {
        success: true,
        customer: {
          id: Number(existing[0].id),
          full_name: String(existing[0].full_name),
          phone_number: String(existing[0].phone_number),
          email: existing[0].email || null,
          wallet_balance: Number(existing[0].wallet_balance || 0),
        },
      }
    }

    const rows = await sql`
      INSERT INTO customers (tenant_id, full_name, phone_number, email, gender, customer_type, created_at, updated_at)
      VALUES (
        ${tenantId},
        ${cleanName},
        ${cleanPhone},
        ${input.email?.trim() || null},
        ${input.gender || "female"},
        'retail',
        NOW(),
        NOW()
      )
      RETURNING id, full_name, phone_number, email, COALESCE(wallet_balance, 0) as wallet_balance
    `

    return {
      success: true,
      customer: {
        id: Number(rows[0].id),
        full_name: String(rows[0].full_name),
        phone_number: String(rows[0].phone_number),
        email: rows[0].email || null,
        wallet_balance: Number(rows[0].wallet_balance || 0),
      },
    }
  })
}

async function fetchActiveMembership(sql: any, tenantId: string, customerId: number) {
  if (!customerId || customerId <= 0) return null
  await sql`ALTER TABLE customer_memberships ADD COLUMN IF NOT EXISTS membership_plan_id INTEGER, ADD COLUMN IF NOT EXISTS plan_id INTEGER`.catch(() => {})
  const memRows = await sql`
    SELECT cm.id, mp.name as plan_name, COALESCE(mp.discount_percentage, 0) as discount_percentage, cm.end_date::text
    FROM customer_memberships cm
    JOIN membership_plans mp ON COALESCE(cm.membership_plan_id, cm.plan_id) = mp.id AND mp.tenant_id = ${tenantId}
    WHERE cm.customer_id = ${customerId}
      AND cm.tenant_id = ${tenantId}
      AND cm.status = 'active'
      AND cm.end_date >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
      AND (cm.frozen_until IS NULL OR cm.frozen_until < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date)
    ORDER BY mp.discount_percentage DESC
    LIMIT 1
  `.catch(async () => {
    return await sql`
      SELECT cm.id, mp.name as plan_name, COALESCE(mp.discount_percentage, 0) as discount_percentage, cm.end_date::text
      FROM customer_memberships cm
      JOIN membership_plans mp ON cm.plan_id = mp.id AND mp.tenant_id = ${tenantId}
      WHERE cm.customer_id = ${customerId}
        AND cm.tenant_id = ${tenantId}
        AND cm.status = 'active'
        AND cm.end_date >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
      ORDER BY mp.discount_percentage DESC
      LIMIT 1
    `.catch(() => [])
  })

  if (!memRows?.[0]) return null
  return {
    id: Number(memRows[0].id),
    plan_name: String(memRows[0].plan_name || "VIP Membership"),
    discount_percentage: Number(memRows[0].discount_percentage || 0),
    end_date: memRows[0].end_date || undefined,
  }
}

export async function getStaffCustomerPerks(customerId: number): Promise<StaffCustomerPerks> {
  return await withStaffAuth(async ({ staff, sql, tenantId }) => {
    assertStaffCanBill(staff)
    if (!customerId || customerId <= 0) {
      return { walletBalance: 0, loyaltyPoints: 0, membership: null }
    }

    const [custRows, loyaltyRows, membership] = await Promise.all([
      sql`
        SELECT COALESCE(wallet_balance, 0) as wallet_balance
        FROM customers
        WHERE id = ${customerId} AND tenant_id = ${tenantId}
        LIMIT 1
      `.catch(() => []),

      sql`
        SELECT COALESCE(SUM(
          CASE
            WHEN transaction_type IN ('earned', 'bonus', 'refund', 'referral', 'welcome') THEN points
            WHEN transaction_type = 'redeemed' THEN -ABS(points)
            ELSE points
          END
        ), 0) as balance
        FROM loyalty_transactions
        WHERE customer_id = ${customerId}
          AND tenant_id = ${tenantId}
          AND (expires_at IS NULL OR expires_at > NOW() OR transaction_type = 'redeemed')
      `.catch(() => []),

      fetchActiveMembership(sql, tenantId, customerId),
    ])

    return {
      walletBalance: Math.max(0, Number(custRows?.[0]?.wallet_balance || 0)),
      loyaltyPoints: Math.max(0, Number(loyaltyRows?.[0]?.balance || 0)),
      membership,
    }
  })
}

export async function lookupStaffGiftCard(code: string): Promise<{
  success: boolean
  code?: string
  balance?: number
  message?: string
}> {
  return await withStaffAuth(async ({ staff, sql, tenantId }) => {
    assertStaffCanBill(staff)
    const clean = String(code || "").trim().toUpperCase()
    if (!clean) return { success: false, message: "Enter a gift card code" }

    const rows = await sql`
      SELECT code, balance, status
      FROM gift_cards
      WHERE UPPER(TRIM(code)) = ${clean} AND tenant_id = ${tenantId}
      LIMIT 1
    `.catch(() => [])

    if (!rows || rows.length === 0) {
      return { success: false, message: "Gift card not found" }
    }
    const bal = Number(rows[0].balance || 0)
    if (bal <= 0 || rows[0].status === "used") {
      return { success: false, message: "Gift card has zero remaining balance" }
    }
    return { success: true, code: String(rows[0].code), balance: bal }
  })
}

export interface StaffSaleSubmitInput {
  customer_id: number
  booking_id?: number
  items: Array<{
    id: number
    name: string
    price: number
    quantity: number
    type: "service" | "product" | "package" | "membership"
    staff_id?: number
    staff_name?: string
    staff_members?: Array<{ id: number; name: string; split_percentage: number }>
    is_quick_add?: boolean
  }>
  payment_method: string
  split_cash_amount?: number
  split_second_method?: string
  payment_splits?: Array<{ method: string; amount: number }>
  coupon_code?: string
  manual_discount?: number
  apply_membership_discount?: boolean
  redeem_points?: number
  gift_cards?: Array<{ code: string; amount: number }>
  notes?: string
  idempotency_key?: string
}

export interface FinalizeStaffSaleResult {
  success: boolean
  message?: string
  invoiceId: number
  invoiceNumber: string
  shareToken: string
  total: number
  pointsEarned: number
  duplicate?: boolean
}

export async function finalizeStaffSale(input: StaffSaleSubmitInput): Promise<FinalizeStaffSaleResult> {
  return await withStaffAuth(async ({ staff, sql, tenantId }) => {
    try {
      assertStaffCanBill(staff)
      await ensureStaffPortalSchema(sql)

      if (!input.items || input.items.length === 0) {
        return {
          success: false,
          message: "Add at least one service, product, package, or membership to bill.",
          invoiceId: 0,
          invoiceNumber: "",
          shareToken: "",
          total: 0,
          pointsEarned: 0,
        }
      }

      const [policy, membership] = await Promise.all([
        resolveDiscountPolicy(sql, tenantId, staff),
        input.customer_id && !input.coupon_code
          ? fetchActiveMembership(sql, tenantId, Number(input.customer_id))
          : Promise.resolve(null),
      ])

      const subtotal = input.items.reduce(
        (sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 1),
        0
      )

      const hasCoupon = Boolean(String(input.coupon_code || "").trim())
      const membershipPct =
        !hasCoupon && input.apply_membership_discount !== false && membership
          ? Number(membership.discount_percentage || 0)
          : 0

      let safeManualDiscount = 0
      if (!hasCoupon) {
        const discountCheck = resolveAuthorizedManualDiscount({
          requestedDiscount: Number(input.manual_discount) || 0,
          subtotal,
          canApplyDiscounts: policy.canApplyDiscounts,
          effectiveMaxDiscountPercent: policy.effectiveMaxDiscountPercent,
          membershipDiscountPercent: membershipPct,
        })
        if (!discountCheck.allowed) {
          return {
            success: false,
            message: discountCheck.errorMessage || "Discount exceeds allowed staff limit.",
            invoiceId: 0,
            invoiceNumber: "",
            shareToken: "",
            total: 0,
            pointsEarned: 0,
          }
        }
        safeManualDiscount = discountCheck.appliedDiscount
      }

      // Ensure every cart item carries staff commission attribution (defaults to logged-in staff)
      const attributedItems = input.items.map((item) => {
        const hasSplit = Array.isArray(item.staff_members) && item.staff_members.length > 0
        const primaryId = item.staff_id || (hasSplit ? Number(item.staff_members![0].id) : Number(staff.id))
        const primaryName = item.staff_name || (hasSplit ? item.staff_members![0].name : String(staff.name))
        return {
          ...item,
          price: Math.max(0, Number(item.price) || 0),
          quantity: Math.max(1, Number(item.quantity) || 1),
          staff_id: primaryId,
          staff_name: primaryName,
          staff_members: hasSplit
            ? item.staff_members
            : [{ id: primaryId, name: primaryName, split_percentage: 100 }],
        }
      })

      const staffTag = `[Staff Self-Bill: ${staff.name} (#${staff.id})]`
      const membershipTag = membershipPct > 0 && !hasCoupon && safeManualDiscount > 0
        ? `Membership: ${membership?.plan_name} (-${membershipPct}%)`
        : ""
      const combinedNotes = [input.notes, membershipTag, staffTag].filter(Boolean).join(" | ")

      const { apply_membership_discount: _ignoreMemFlag, ...checkoutFields } = input
      const payload = {
        ...checkoutFields,
        items: attributedItems,
        manual_discount: safeManualDiscount,
        notes: combinedNotes,
        tax_inclusive: policy.taxInclusive,
        tax_rate: policy.taxRate,
        billed_by_staff_id: Number(staff.id),
        billing_source: "staff_portal",
      } as FinalizeCheckoutInput

      const res = (await finalizeCheckout(payload, { sql, tenantId })) as any

      if (!res?.success) {
        return {
          success: false,
          message: String(res?.message || "Failed to process sale"),
          invoiceId: 0,
          invoiceNumber: "",
          shareToken: "",
          total: 0,
          pointsEarned: 0,
        }
      }

      let invoiceId = Number(res.invoice?.id || res.invoiceId || res.invoice_id || 0)
      let invoiceNumber = String(res.invoice?.invoice_number || res.invoiceNumber || res.invoice_number || "")
      let shareToken = String(res.invoice?.share_token || res.shareToken || res.share_token || "")
      let total = Number(res.totals?.total ?? res.invoice?.amount ?? res.total ?? 0)
      const pointsEarned = Number(res.pointsEarned ?? res.points_earned ?? res.invoice?.loyalty_points_earned ?? 0)

      if (invoiceId > 0 && (!invoiceNumber || !shareToken)) {
        const invRows = await sql`
          SELECT id, invoice_number, share_token, amount
          FROM invoices
          WHERE id = ${invoiceId} AND tenant_id = ${tenantId}
          LIMIT 1
        `.catch(() => [])
        if (invRows?.[0]) {
          invoiceNumber = String(invRows[0].invoice_number || invoiceNumber)
          shareToken = String(invRows[0].share_token || shareToken)
          if (!total) total = Number(invRows[0].amount || 0)
        }
      }

      try {
        revalidatePath("/staff-portal")
        revalidatePath("/staff-portal/schedule")
        revalidatePath("/staff-portal/earnings")
        revalidatePath("/staff-portal/bill")
      } catch {}

      return {
        success: true,
        message: res.message,
        invoiceId,
        invoiceNumber,
        shareToken,
        total,
        pointsEarned,
        duplicate: Boolean(res.duplicate),
      }
    } catch (err: any) {
      console.error("[finalizeStaffSale] error:", err)
      return {
        success: false,
        message: err?.message || "Failed to process sale",
        invoiceId: 0,
        invoiceNumber: "",
        shareToken: "",
        total: 0,
        pointsEarned: 0,
      }
    }
  })
}
