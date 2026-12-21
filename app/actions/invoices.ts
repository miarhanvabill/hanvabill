"use server"
import { sql as baseSql } from "@/lib/db"
import { unstable_noStore as noStore } from "next/cache"

import { withTenantAuth } from '@/lib/withTenantAuth';
import { revalidatePath } from "next/cache"
import { ensureNoDraftInvoices } from '@/lib/invoice-status';
import { invalidateBookingCache } from '@/app/actions/bookings';
import { CUSTOMER_REQUIRED_MESSAGE, isUnknownCustomerName } from '@/lib/customer-validation';

export interface InvoiceData {
  customer_id: number
  amount: number
  subtotal: number
  discount_amount: number
  gst_amount: number
  payment_method: string
  service_details: any[]
  product_details: any[]
  invoice_date: string
  due_date: string
  notes?: string | null
  metadata?: any | null
}

export interface Invoice {
  id: string
  invoice_number: string
  customer_id: number
  amount: number
  subtotal: number
  discount_amount: number
  gst_amount: number
  payment_method: string
  service_details: any[]
  product_details: any[]
  invoice_date: string
  due_date: string
  notes?: string | null
  created_at: string
  updated_at: string
  share_token?: string | null
  metadata?: any | null
}

function genInvoiceNumber() {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, "0")
  const d = String(now.getDate()).padStart(2, "0")
  const n = Math.floor(Math.random() * 9000 + 1000)
  return `INV-${y}${m}${d}-${n}`
}

function genShareToken() {
  return Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6)
}

export async function createInvoice(data: InvoiceData) {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      if (!data.customer_id || Number(data.customer_id) <= 0 || !data.amount || !data.invoice_date || !data.due_date) {
        return { success: false, message: "Valid customer ID, amount, invoice date, and due date are required" }
      }

      const custRows = await sql`
        SELECT id, full_name FROM customers WHERE id = ${Number(data.customer_id)} AND tenant_id = ${tenantId} LIMIT 1
      `.catch(() => [])
      if (custRows.length === 0 || isUnknownCustomerName(custRows[0].full_name)) {
        return { success: false, message: CUSTOMER_REQUIRED_MESSAGE }
      }

      const invoiceNumber = genInvoiceNumber()
      const shareToken = genShareToken()

      try {
        const rows = await sql`
          INSERT INTO invoices (
            tenant_id, invoice_number, customer_id, amount, subtotal, discount_amount, gst_amount,
            payment_method, status, service_details, product_details, invoice_date, due_date,
            notes, metadata, share_token, created_at, updated_at
          ) VALUES (
            ${tenantId}, ${invoiceNumber}, ${data.customer_id}, ${data.amount}, ${data.subtotal}, ${data.discount_amount}, ${data.gst_amount},
            ${data.payment_method}, 'paid', ${JSON.stringify(data.service_details)}, ${JSON.stringify(data.product_details)},
            ${data.invoice_date}, ${data.due_date}, ${data.notes || null}, ${JSON.stringify(data.metadata || null)},
            ${shareToken}, NOW(), NOW()
          )
          RETURNING *
        `
        await invalidateBookingCache(tenantId, undefined, Number(data.customer_id))
        revalidatePath("/bookings")
        revalidatePath("/invoices")
        return { success: true, invoice: rows[0], message: "Invoice created successfully" }
      } catch {
        // Fallback if table doesn't have metadata/share_token
        const rows = await sql`
          INSERT INTO invoices (
            tenant_id, invoice_number, customer_id, amount, subtotal, discount_amount, gst_amount,
            payment_method, status, service_details, product_details, invoice_date, due_date,
            notes, created_at, updated_at
          ) VALUES (
            ${tenantId}, ${invoiceNumber}, ${data.customer_id}, ${data.amount}, ${data.subtotal}, ${data.discount_amount}, ${data.gst_amount},
            ${data.payment_method}, 'paid', ${JSON.stringify(data.service_details)}, ${JSON.stringify(data.product_details)},
            ${data.invoice_date}, ${data.due_date}, ${data.notes || null}, NOW(), NOW()
          )
          RETURNING *
        `
        await invalidateBookingCache(tenantId, undefined, Number(data.customer_id))
        revalidatePath("/bookings")
        revalidatePath("/invoices")
        return { success: true, invoice: rows[0], message: "Invoice created successfully (fallback)" }
      }
    } catch (error) {
      console.error("Error creating invoice:", error)
      return { success: false, message: "Failed to create invoice", error: error instanceof Error ? error.message : "Unknown error" }
    }
  });
}

export async function ensureShareToken(id: string) {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      const rows = await sql`SELECT share_token FROM invoices WHERE id = ${id} AND tenant_id = ${tenantId} LIMIT 1`
      const existing = rows?.[0]?.share_token
      if (existing) return { success: true, share_token: existing }

      const token = genShareToken()
      try {
        const u = await sql`UPDATE invoices SET share_token = ${token}, updated_at = NOW() WHERE id = ${id} AND tenant_id = ${tenantId} RETURNING share_token`
        return { success: true, share_token: u[0]?.share_token || token }
      } catch {
        // Column may not exist
        return { success: true, share_token: null }
      }
    } catch (e) {
      console.error("ensureShareToken error:", e)
      return { success: false, share_token: null }
    }
  });
}

export async function getInvoices() {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      await ensureNoDraftInvoices(sql, tenantId)
      const result = await sql`
        SELECT i.*, i.created_at::timestamptz as created_at, i.updated_at::timestamptz as updated_at, c.full_name as customer_name, c.phone_number as customer_phone
        FROM invoices i
        LEFT JOIN customers c ON i.customer_id = c.id AND c.tenant_id = ${tenantId}
        LEFT JOIN bookings b ON i.booking_id = b.id AND b.tenant_id = ${tenantId}
        WHERE i.tenant_id = ${tenantId}
        ORDER BY i.created_at DESC
        LIMIT 100
      `
      return { success: true, invoices: result }
    } catch (error) {
      console.error("Error fetching invoices:", error)
      return { success: false, message: "Failed to fetch invoices", invoices: [] }
    }
  });
}

export async function getInvoiceById(id: string) {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      const result = await sql`
        SELECT i.*, i.created_at::timestamptz as created_at, i.updated_at::timestamptz as updated_at, c.full_name as customer_name, c.phone_number as customer_phone, c.email as customer_email, b.notes as booking_notes
        FROM invoices i
        LEFT JOIN customers c ON i.customer_id = c.id AND c.tenant_id = ${tenantId}
        LEFT JOIN bookings b ON i.booking_id = b.id AND b.tenant_id = ${tenantId}
        WHERE i.id = ${id} AND i.tenant_id = ${tenantId}
      `
      if (result.length === 0) return { success: false, message: "Invoice not found" }
    
    // If service_details is missing or empty, but booking_id exists, hydrate from booking_services
    if ((!result[0].service_details || result[0].service_details.length === 0 || result[0].service_details === '[]') && result[0].booking_id) {
      try {
        const bsRows = await sql`
          SELECT s.name, bs.quantity, bs.price, st.name as staff_name
          FROM booking_services bs
          LEFT JOIN services s ON bs.service_id = s.id
          LEFT JOIN staff st ON bs.staff_id = st.id
          WHERE bs.booking_id = ${result[0].booking_id}
        `.catch(() => [])
        if (bsRows && bsRows.length > 0) {
          result[0].service_details = bsRows.map((bs: any) => ({
            name: bs.name || "Salon Service",
            quantity: Number(bs.quantity) || 1,
            price: Number(bs.price) || 0,
            staff_name: bs.staff_name || "",
          }))
        }
      } catch {}
    }
      return { success: true, invoice: result[0] }
    } catch (error) {
      console.error("Error fetching invoice:", error)
      return { success: false, message: "Failed to fetch invoice" }
    }
  });
}

export async function getInvoiceByShareToken(token: string) {
  noStore();
  try {
    // PUBLIC endpoint: Do not use withTenantAuth. Look up by unguessable token.
    const sql = baseSql;
    let cleanToken = String(token || "").trim();
    try { cleanToken = decodeURIComponent(cleanToken).trim(); } catch {}
    if (!cleanToken) return { success: false, message: "Invoice not found" };

    let result: any[] = [];
    try {
      result = await sql`
        SELECT i.*, i.created_at::timestamptz as created_at, i.updated_at::timestamptz as updated_at, c.full_name as customer_name, c.phone_number as customer_phone, c.email as customer_email, c.referral_code as customer_referral_code
        FROM invoices i
        LEFT JOIN customers c ON i.customer_id = c.id
        WHERE i.share_token = ${cleanToken}
        LIMIT 1
      `;
    } catch {
      result = await sql`
        SELECT i.*, i.created_at::timestamptz as created_at, i.updated_at::timestamptz as updated_at, c.full_name as customer_name, c.phone_number as customer_phone
        FROM invoices i
        LEFT JOIN customers c ON i.customer_id = c.id
        WHERE i.share_token = ${cleanToken}
        LIMIT 1
      `;
    }
    if (result.length === 0) return { success: false, message: "Invoice not found" }
    
    // If service_details is missing or empty, but booking_id exists, hydrate from booking_services
    if ((!result[0].service_details || result[0].service_details.length === 0 || result[0].service_details === '[]') && result[0].booking_id) {
      try {
        const bsRows = await sql`
          SELECT s.name, bs.quantity, bs.price, st.name as staff_name
          FROM booking_services bs
          LEFT JOIN services s ON bs.service_id = s.id
          LEFT JOIN staff st ON bs.staff_id = st.id
          WHERE bs.booking_id = ${result[0].booking_id}
        `.catch(() => [])
        if (bsRows && bsRows.length > 0) {
          result[0].service_details = bsRows.map((bs: any) => ({
            name: bs.name || "Salon Service",
            quantity: Number(bs.quantity) || 1,
            price: Number(bs.price) || 0,
            staff_name: bs.staff_name || "",
          }))
        }
      } catch {}
    }
    
    // Ensure referral code is assigned and saved to customer record if missing
    let customerReferralCode = result[0].customer_referral_code;
    if (!customerReferralCode && result[0].customer_id) {
      try {
        const cleanPhone = (result[0].customer_phone || "").replace(/\D/g, "");
        const suffix = cleanPhone.length >= 4 ? cleanPhone.slice(-4) : "0000";
        customerReferralCode = `REF${String(result[0].customer_id).padStart(4, "0")}${suffix}`.toUpperCase();
        await sql`
          UPDATE customers
          SET referral_code = ${customerReferralCode}, updated_at = NOW()
          WHERE id = ${result[0].customer_id} AND (referral_code IS NULL OR referral_code = '')
        `.catch(() => {});
      } catch (refErr) {
        console.warn("Could not auto-generate referral code for customer:", refErr);
      }
    }
    
    // Also fetch the tenant details so the invoice can display business information!
    const tenantId = result[0].tenant_id;
    let businessSettings = null;
    try {
      const settingsResult = await sql`
         SELECT setting_key, setting_value, setting_type
        FROM store_settings
        WHERE tenant_id = ${tenantId.toString()}
      `;
      
      const defaultSettings = {
        profile: {
          salonName: "Hanva salon",
          ownerName: "Gaurav",
          email: "gaurav@hanva.com",
          phone: "+919321501389",
          address: "123 Main Street, City, State 12345",
          website: "www.hanva.com",
          gstNumber: "GSTIN123456789",
        },
        business: {
          taxRate: 18,
        },
        payments: {
          taxInclusive: true,
        }
      };
      
      // Reconstruct settings from individual keys
      businessSettings = { 
        profile: { ...defaultSettings.profile }, 
        business: { ...defaultSettings.business },
        payments: { ...defaultSettings.payments } 
      };
      
      for (const row of settingsResult) {
        const { setting_key, setting_value, setting_type } = row;
        
        if (!setting_key) continue;

        const parts = setting_key.split('.');
        const section = parts[0] as keyof typeof businessSettings;
        const key = parts.slice(1).join('.');
        
        if (section === 'profile' || section === 'business' || section === 'payments') {
          let value = setting_value;
          try {
            if (setting_type === "boolean") {
              value = setting_value === "true" || setting_value === true;
            } else if (setting_type === "number") {
              const numValue = Number.parseFloat(setting_value);
              value = isNaN(numValue) ? 0 : numValue;
            } else if (setting_type === "json") {
              value = typeof setting_value === 'string' ? JSON.parse(setting_value) : setting_value;
            } else if (typeof setting_value === "string") {
              if (setting_value.startsWith('"') && setting_value.endsWith('"')) {
                 value = JSON.parse(setting_value);
              }
            }
          } catch(e) {}
          
          if (key) {
             (businessSettings[section] as any)[key] = value;
          }
        }
      }
    } catch (err) {
    console.error("DEBUG ERROR:", err);
      console.error("Error fetching store settings for public invoice:", err);
    }

    let referralSettings = null;
    let bookingSlug = tenantId ? tenantId.toString() : "salon";
    try {
      const miniWebRows = await sql`
        SELECT custom_url_slug FROM mini_website_settings WHERE tenant_id = ${tenantId.toString()} LIMIT 1
      `;
      if (miniWebRows[0]?.custom_url_slug) {
        bookingSlug = miniWebRows[0].custom_url_slug;
      }
      const refRows = await sql`
        SELECT is_active, referrer_reward_amount, referee_discount_amount, minimum_order_amount, share_message_template
        FROM referral_settings WHERE tenant_id = ${tenantId.toString()} LIMIT 1
      `;
      if (refRows.length > 0) {
        referralSettings = refRows[0];
      }
    } catch (refErr) {
      console.warn("Could not load referral info for invoice:", refErr);
    }
    
    return {
      success: true,
      invoice: { ...result[0], customer_referral_code: customerReferralCode },
      businessSettings,
      referralSettings,
      bookingSlug,
      customerReferralCode,
    }
  } catch (error) {
    console.error("Error fetching invoice by token:", error)
    return { success: false, message: "Failed to fetch invoice" }
  }
}

export async function updateInvoice(id: string, data: Partial<InvoiceData>) {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      const rows = await sql`
        UPDATE invoices
        SET
          amount = COALESCE(${data.amount}, amount),
          subtotal = COALESCE(${data.subtotal}, subtotal),
          discount_amount = COALESCE(${data.discount_amount}, discount_amount),
          gst_amount = COALESCE(${data.gst_amount}, gst_amount),
          payment_method = COALESCE(${data.payment_method}, payment_method),
          service_details = COALESCE(${JSON.stringify(data.service_details)}, service_details),
          product_details = COALESCE(${JSON.stringify(data.product_details)}, product_details),
          invoice_date = COALESCE(${data.invoice_date}, invoice_date),
          due_date = COALESCE(${data.due_date}, due_date),
          notes = COALESCE(${data.notes}, notes),
          metadata = COALESCE(${JSON.stringify(data.metadata || null)}::jsonb, metadata),
          updated_at = NOW()
        WHERE id = ${id} AND tenant_id = ${tenantId}
        RETURNING *
      `
      if (rows.length === 0) return { success: false, message: "Invoice not found" }
      return { success: true, invoice: rows[0], message: "Invoice updated successfully" }
    } catch (error) {
      console.error("Error updating invoice:", error)
      return { success: false, message: "Failed to update invoice" }
    }
  });
}

export async function deleteInvoice(id: string) {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      const rows = await sql`DELETE FROM invoices WHERE id = ${id} AND tenant_id = ${tenantId} RETURNING id, booking_id, customer_id`
      if (rows.length === 0) return { success: false, message: "Invoice not found" }
      await invalidateBookingCache(tenantId, rows[0].booking_id ? Number(rows[0].booking_id) : undefined, rows[0].customer_id ? Number(rows[0].customer_id) : undefined)
      revalidatePath("/bookings")
      revalidatePath("/invoices")
      return { success: true, message: "Invoice deleted successfully" }
    } catch (error) {
      console.error("Error deleting invoice:", error)
      return { success: false, message: "Failed to delete invoice" }
    }
  });
}

export async function lookupPublicInvoiceByNumberAndPhone(invoiceNumber: string, phoneNumber: string) {
  noStore();
  try {
    const cleanInv = String(invoiceNumber || "").split(/[\s•]+/)[0].replace(/^#+/, "").trim();
    const cleanPhone = String(phoneNumber || "").replace(/\D/g, "").slice(-10);
    if (!cleanInv || cleanPhone.length < 10) {
      return { success: false, message: "Please enter your invoice number and 10-digit mobile number." };
    }
    const sql = baseSql;
    const rows: any[] = await sql`
      SELECT i.id, i.share_token, i.invoice_number
      FROM invoices i
      INNER JOIN customers c ON i.customer_id = c.id
      WHERE UPPER(REGEXP_REPLACE(COALESCE(i.invoice_number, ''), '^#', '')) = UPPER(${cleanInv})
        AND RIGHT(REGEXP_REPLACE(COALESCE(c.phone_number, ''), '[^0-9]', '', 'g'), 10) = ${cleanPhone}
      ORDER BY i.created_at DESC
      LIMIT 1
    `.catch(() => []);

    if (!rows || rows.length === 0) {
      return { success: false, message: "No matching receipt found for that invoice number and mobile number." };
    }

    let token = rows[0].share_token;
    if (!token) {
      token = genShareToken();
      await sql`UPDATE invoices SET share_token = ${token}, updated_at = NOW() WHERE id = ${rows[0].id}`.catch(() => {});
    }
    return { success: true, share_token: String(token) };
  } catch (err) {
    console.error("lookupPublicInvoiceByNumberAndPhone error:", err);
    return { success: false, message: "Unable to look up receipt right now. Please try again." };
  }
}
