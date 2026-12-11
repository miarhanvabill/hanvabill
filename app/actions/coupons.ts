// app/actions/coupons.ts
"use server"

import { ensureSchemaOnce } from "@/lib/schema-guard"

import { withTenantAuth } from '@/lib/withTenantAuth'

export interface Coupon {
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
  only_for_new_customers?: boolean
  created_at: string
  updated_at?: string
}

function toYyyyMmDd(val: any): string {
  if (!val) return ""
  if (val instanceof Date) {
    const y = val.getFullYear()
    const m = String(val.getMonth() + 1).padStart(2, "0")
    const d = String(val.getDate()).padStart(2, "0")
    return `${y}-${m}-${d}`
  }
  const s = String(val).trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    return s.slice(0, 10)
  }
  const parsed = new Date(s)
  if (!isNaN(parsed.getTime())) {
    const y = parsed.getFullYear()
    const m = String(parsed.getMonth() + 1).padStart(2, "0")
    const d = String(parsed.getDate()).padStart(2, "0")
    return `${y}-${m}-${d}`
  }
  return s
}

function mapRow(row: any): Coupon {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    discount_type: row.discount_type,
    discount_value: Number.parseFloat(row.discount_value),
    min_order_amount: Number.parseFloat(row.min_order_amount),
    max_discount: row.max_discount != null ? Number.parseFloat(row.max_discount) : undefined,
    valid_from: toYyyyMmDd(row.valid_from),
    valid_until: toYyyyMmDd(row.valid_until),
    usage_limit: row.usage_limit == null ? undefined : Number(row.usage_limit),
    used_count: row.used_count || 0,
    is_active: !!row.is_active,
    only_for_new_customers: Boolean(row.only_for_new_customers),
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export async function getAvailableCoupons(): Promise<Coupon[]> {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    await ensureCouponsSchema(sql);
    const rows = await sql`
      SELECT id, code, name, description, discount_type, discount_value, min_order_amount,
             max_discount, valid_from, valid_until, usage_limit, used_count, is_active,
             only_for_new_customers, created_at, updated_at
      FROM coupons
      WHERE tenant_id = ${tenantId}
        AND is_active = true
        AND valid_from <= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
        AND valid_until >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
        AND (usage_limit IS NULL OR used_count < usage_limit)
      ORDER BY discount_value DESC
    `
    return (rows as any[]).map(mapRow)
  })
}

export async function validateCoupon(
  code: string,
  orderAmount: number,
  customerId?: number | string | null,
  customerPhone?: string | null
) {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    await ensureCouponsSchema(sql);

    const rows = await sql`
      SELECT id, code, name, description, discount_type, discount_value, min_order_amount,
             max_discount, valid_from, valid_until, usage_limit, used_count, is_active,
             only_for_new_customers, created_at, updated_at
      FROM coupons
      WHERE tenant_id = ${tenantId}
        AND UPPER(code) = UPPER(${code})
      LIMIT 1
    `
    if (rows.length === 0) {
      return { success: false, message: "Coupon code not found" }
    }

    const coupon = mapRow(rows[0])

    if (!coupon.is_active) {
      return { success: false, message: "This coupon is currently inactive" }
    }

    const today = new Date()
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`
    const validFromStr = toYyyyMmDd(coupon.valid_from)
    const validUntilStr = toYyyyMmDd(coupon.valid_until)

    if (validFromStr && validFromStr > todayStr) {
      return { success: false, message: `This coupon is not valid until ${validFromStr}` }
    }

    if (validUntilStr && validUntilStr < todayStr) {
      return { success: false, message: "This coupon has expired" }
    }

    if (coupon.usage_limit != null && coupon.used_count >= coupon.usage_limit) {
      return { success: false, message: "Coupon usage limit has been reached" }
    }

    if (coupon.min_order_amount && orderAmount < coupon.min_order_amount) {
      return {
        success: false,
        message: `Minimum order amount of ₹${coupon.min_order_amount} required to apply this coupon`,
      }
    }

    // New customer / first-time visit check
    const isNewCustomerCoupon =
      coupon.only_for_new_customers === true ||
      /^(WELCOME|NEWCLIENT|NEWUSER|FIRST|FIRSTVISIT)/i.test(coupon.code) ||
      /(new customer|new client|first visit|first-time|first order|welcome offer)/i.test(
        `${coupon.name || ""} ${coupon.description || ""}`
      )

    if (isNewCustomerCoupon) {
      let resolvedCustomerId = customerId ? Number(customerId) : null

      if (!resolvedCustomerId && customerPhone) {
        const cleanPhone = String(customerPhone).replace(/\D/g, "")
        const last10 = cleanPhone.slice(-10)
        if (last10) {
          const custRows = await sql`
            SELECT id FROM customers
            WHERE tenant_id = ${tenantId}
              AND (phone_number = ${customerPhone} OR phone_number LIKE ${'%' + last10})
            LIMIT 1
          `.catch(() => [])
          if (custRows.length > 0) {
            resolvedCustomerId = Number(custRows[0].id)
          }
        }
      }

      if (resolvedCustomerId) {
        // Check prior invoices for this customer
        const invRows = await sql`
          SELECT COUNT(*)::int as count
          FROM invoices
          WHERE tenant_id = ${tenantId}
            AND customer_id = ${resolvedCustomerId}
        `.catch(() => [{ count: 0 }])
        const invoiceCount = Number(invRows[0]?.count || 0)

        // Check prior completed/confirmed bookings
        const bookRows = await sql`
          SELECT COUNT(*)::int as count
          FROM bookings
          WHERE tenant_id = ${tenantId}
            AND customer_id = ${resolvedCustomerId}
            AND status IN ('completed', 'in_progress', 'confirmed')
        `.catch(() => [{ count: 0 }])
        const bookingCount = Number(bookRows[0]?.count || 0)

        if (invoiceCount > 0 || bookingCount > 0) {
          return {
            success: false,
            message: "This coupon is only valid for new customers on their first visit",
          }
        }
      }
    }

    let discountAmount = 0
    if (coupon.discount_type === "percentage") {
      discountAmount = (orderAmount * coupon.discount_value) / 100
      if (coupon.max_discount && discountAmount > coupon.max_discount) {
        discountAmount = coupon.max_discount
      }
    } else {
      discountAmount = coupon.discount_value
    }
    discountAmount = Math.min(discountAmount, orderAmount)

    return {
      success: true,
      message: "Coupon applied successfully",
      coupon: {
        ...coupon,
        discount_amount: Math.round(discountAmount * 100) / 100,
        final_amount: Math.round((orderAmount - discountAmount) * 100) / 100,
      },
    }
  })
}

let couponsSchemaEnsured = false;
async function ensureCouponsSchema(sql: any) {
  return ensureSchemaOnce("coupons", () => _ensureCouponsSchemaRaw(sql))
}

async function _ensureCouponsSchemaRaw(sql: any) {
  if (couponsSchemaEnsured) return;
  try {
    // 1. Drop the legacy global unique constraint on code so each salon has its own coupon code space
    await sql`ALTER TABLE coupons DROP CONSTRAINT IF EXISTS coupons_code_key`.catch(() => {});
    
    // 2. Make sure tenant_id column exists
    await sql`ALTER TABLE coupons ADD COLUMN IF NOT EXISTS tenant_id TEXT`.catch(() => {});

    // 3. Make sure only_for_new_customers column exists
    await sql`ALTER TABLE coupons ADD COLUMN IF NOT EXISTS only_for_new_customers BOOLEAN DEFAULT false`.catch(() => {});

    // 4. Update welcome/new client coupons to only_for_new_customers = true
    await sql`
      UPDATE coupons 
      SET only_for_new_customers = true 
      WHERE only_for_new_customers IS NOT TRUE
        AND (
          UPPER(code) LIKE 'WELCOME%' 
          OR UPPER(code) LIKE 'NEWCLIENT%' 
          OR LOWER(description) LIKE '%first visit%' 
          OR LOWER(description) LIKE '%new customer%'
        )
    `.catch(() => {});

    // 5. Add composite unique constraint on (tenant_id, code) if not exists
    await sql`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'coupons_tenant_id_code_key'
        ) THEN
          BEGIN
            ALTER TABLE coupons ADD CONSTRAINT coupons_tenant_id_code_key UNIQUE (tenant_id, code);
          EXCEPTION WHEN OTHERS THEN
            NULL;
          END;
        END IF;
      END $$;
    `.catch(() => {});

    couponsSchemaEnsured = true;
  } catch (err) {
    console.warn("ensureCouponsSchema warning:", err);
  }
}

export async function getCoupons(): Promise<Coupon[]> {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    await ensureCouponsSchema(sql);
    const rows = await sql`
      SELECT id, code, name, description, discount_type, discount_value, min_order_amount,
             max_discount, valid_from, valid_until, usage_limit, used_count, is_active,
             only_for_new_customers, created_at, updated_at
      FROM coupons
      WHERE tenant_id = ${tenantId}
      ORDER BY created_at DESC
    `
    return (rows as any[]).map(mapRow)
  })
}

export async function createCoupon(
  couponData: Omit<Coupon, "id" | "used_count" | "created_at" | "updated_at">,
): Promise<Coupon> {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    await ensureCouponsSchema(sql);

    if (!couponData.code || !couponData.code.trim()) {
      throw new Error("Coupon code is required");
    }
    const cleanCode = couponData.code.trim().toUpperCase();

    const name = couponData.name?.trim() || cleanCode;
    const description = couponData.description?.trim() || `${cleanCode} Discount Offer`;
    const discountType = couponData.discount_type === "fixed" ? "fixed" : "percentage";
    const discountValue = Number(couponData.discount_value);

    if (isNaN(discountValue) || discountValue <= 0) {
      throw new Error("Please enter a valid discount amount greater than 0");
    }
    if (discountType === "percentage" && discountValue > 100) {
      throw new Error("Percentage discount cannot exceed 100%");
    }

    const minOrderAmount = !isNaN(Number(couponData.min_order_amount)) && Number(couponData.min_order_amount) >= 0 
      ? Number(couponData.min_order_amount) 
      : 0;

    const maxDiscount = couponData.max_discount != null && !isNaN(Number(couponData.max_discount)) && Number(couponData.max_discount) > 0
      ? Number(couponData.max_discount)
      : null;

    const { getISTDateParts } = await import("@/lib/report-dates");
    const todayStr = getISTDateParts().iso;
    const validFrom = (couponData.valid_from && typeof couponData.valid_from === "string" && couponData.valid_from.trim())
      ? couponData.valid_from.trim().split("T")[0]
      : todayStr;

    const defaultUntil = getISTDateParts(365).iso;
    const validUntil = (couponData.valid_until && typeof couponData.valid_until === "string" && couponData.valid_until.trim())
      ? couponData.valid_until.trim().split("T")[0]
      : defaultUntil;

    const usageLimit = couponData.usage_limit != null && !isNaN(Number(couponData.usage_limit)) && Number(couponData.usage_limit) > 0
      ? Math.floor(Number(couponData.usage_limit))
      : null;

    const isActive = couponData.is_active !== undefined ? Boolean(couponData.is_active) : true;

    // Check duplicate code for this tenant
    const existing = await sql`
      SELECT id FROM coupons 
      WHERE tenant_id = ${tenantId} AND UPPER(code) = ${cleanCode}
      LIMIT 1
    `.catch(() => []);

    if (existing.length > 0) {
      throw new Error(`A coupon with code "${cleanCode}" already exists for your salon. Please choose a different code.`);
    }

    try {
      const rows = await sql`
        INSERT INTO coupons (
          tenant_id, code, name, description, discount_type, discount_value, min_order_amount,
          max_discount, valid_from, valid_until, usage_limit, used_count, is_active,
          created_at, updated_at
        ) VALUES (
          ${tenantId}, ${cleanCode}, ${name}, ${description},
          ${discountType}, ${discountValue}, ${minOrderAmount},
          ${maxDiscount}, ${validFrom}::date, ${validUntil}::date,
          ${usageLimit}, 0, ${isActive},
          NOW(), NOW()
        )
        RETURNING id, code, name, description, discount_type, discount_value, min_order_amount,
                  max_discount, valid_from, valid_until, usage_limit, used_count, is_active,
                  created_at, updated_at
      `;

      return mapRow(rows[0]);
    } catch (insertErr: any) {
      // If it still failed due to legacy coupons_code_key, forcefully drop constraint and retry once
      if (insertErr?.message?.includes("coupons_code_key") || insertErr?.message?.includes("unique constraint")) {
        await sql`ALTER TABLE coupons DROP CONSTRAINT IF EXISTS coupons_code_key`.catch(() => {});
        const retryRows = await sql`
          INSERT INTO coupons (
            tenant_id, code, name, description, discount_type, discount_value, min_order_amount,
            max_discount, valid_from, valid_until, usage_limit, used_count, is_active,
            created_at, updated_at
          ) VALUES (
            ${tenantId}, ${cleanCode}, ${name}, ${description},
            ${discountType}, ${discountValue}, ${minOrderAmount},
            ${maxDiscount}, ${validFrom}::date, ${validUntil}::date,
            ${usageLimit}, 0, ${isActive},
            NOW(), NOW()
          )
          RETURNING id, code, name, description, discount_type, discount_value, min_order_amount,
                    max_discount, valid_from, valid_until, usage_limit, used_count, is_active,
                    created_at, updated_at
        `;
        return mapRow(retryRows[0]);
      }
      throw insertErr;
    }
  });
}

export async function updateCoupon(
  id: number,
  couponData: Partial<Omit<Coupon, "id" | "created_at">>,
): Promise<Coupon> {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    const cleanCode = couponData.code ? couponData.code.trim().toUpperCase() : null;

    if (cleanCode) {
      const duplicate = await sql`
        SELECT id FROM coupons 
        WHERE tenant_id = ${tenantId} AND UPPER(code) = ${cleanCode} AND id != ${id}
        LIMIT 1
      `.catch(() => []);
      if (duplicate.length > 0) {
        throw new Error(`A coupon with code "${cleanCode}" already exists.`);
      }
    }

    const rows = await sql`
      UPDATE coupons
      SET
        code = COALESCE(${cleanCode}, code),
        name = COALESCE(${couponData.name?.trim() ?? null}, name),
        description = COALESCE(${couponData.description?.trim() ?? null}, description),
        discount_type = COALESCE(${couponData.discount_type ?? null}, discount_type),
        discount_value = COALESCE(${couponData.discount_value != null && !isNaN(Number(couponData.discount_value)) ? Number(couponData.discount_value) : null}, discount_value),
        min_order_amount = COALESCE(${couponData.min_order_amount != null && !isNaN(Number(couponData.min_order_amount)) ? Number(couponData.min_order_amount) : null}, min_order_amount),
        max_discount = ${couponData.max_discount != null && !isNaN(Number(couponData.max_discount)) && Number(couponData.max_discount) > 0 ? Number(couponData.max_discount) : null},
        valid_from = COALESCE(${couponData.valid_from && couponData.valid_from.trim() ? couponData.valid_from.trim().split("T")[0] : null}::date, valid_from),
        valid_until = COALESCE(${couponData.valid_until && couponData.valid_until.trim() ? couponData.valid_until.trim().split("T")[0] : null}::date, valid_until),
        usage_limit = ${couponData.usage_limit != null && !isNaN(Number(couponData.usage_limit)) && Number(couponData.usage_limit) > 0 ? Math.floor(Number(couponData.usage_limit)) : null},
        is_active = COALESCE(${couponData.is_active !== undefined ? couponData.is_active : null}, is_active),
        updated_at = NOW()
      WHERE id = ${id} AND tenant_id = ${tenantId}
      RETURNING id, code, name, description, discount_type, discount_value, min_order_amount,
                max_discount, valid_from, valid_until, usage_limit, used_count, is_active,
                created_at, updated_at
    `;
    if (rows.length === 0) {
      throw new Error("Coupon not found");
    }
    return mapRow(rows[0]);
  });
}

export async function toggleCouponActive(id: number, isActive: boolean): Promise<Coupon> {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    const rows = await sql`
      UPDATE coupons
      SET is_active = ${isActive}, updated_at = CURRENT_TIMESTAMP
      WHERE id = ${id} AND tenant_id = ${tenantId}
      RETURNING id, code, name, description, discount_type, discount_value, min_order_amount,
                max_discount, valid_from, valid_until, usage_limit, used_count, is_active,
                created_at, updated_at
    `
    if (rows.length === 0) {
      throw new Error("Coupon not found")
    }
    return mapRow(rows[0])
  })
}

export async function deleteCoupon(id: number): Promise<boolean> {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    const rows = await sql`
      DELETE FROM coupons
      WHERE id = ${id} AND tenant_id = ${tenantId}
      RETURNING id
    `
    return rows.length > 0
  })
}
