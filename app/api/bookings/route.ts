import { NextResponse } from "next/server"
import { withTenantAuth } from "@/lib/withTenantAuth"
import { cacheFetch, getCacheVersion } from "@/lib/cache"
import { invalidateBookingCache } from "@/app/actions/bookings"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  return await withTenantAuth(async ({ sql, tenantId }, user) => {
    try {
      // Check user permissions (admin, owner, staff can create bookings)
      if (!user.roles.some(role => ["admin", "owner", "staff"].includes(role))) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 403 })
      }

      const {
        customer_id,
        service_id,
        staff_id,
        booking_date,
        booking_time,
        status = "confirmed",
        notes = "",
        amount = 0,
      } = await req.json()

      if (!customer_id || !service_id || !booking_date || !booking_time) {
        return NextResponse.json({ error: "Missing required fields" }, { status: 400 })
      }

      const bookingNumber = "BKG-" + Math.floor(100000 + Math.random() * 900000);
      
      const rows = await sql`
        INSERT INTO bookings (
          tenant_id, booking_number, customer_id, staff_id, 
          booking_date, booking_time, status, notes, total_amount
        )
        SELECT 
          ${tenantId}, ${bookingNumber}, ${customer_id}, ${staff_id}, 
          ${booking_date}, ${booking_time}, ${status}, ${notes}, ${amount}
        WHERE EXISTS (
          SELECT 1 FROM customers WHERE id = ${customer_id} AND tenant_id = ${tenantId}
        )
        AND EXISTS (
          SELECT 1 FROM services WHERE id = ${service_id} AND tenant_id = ${tenantId}
        )
        AND (
          ${staff_id} IS NULL OR EXISTS (
            SELECT 1 FROM staff WHERE id = ${staff_id} AND tenant_id = ${tenantId}
          )
        )
        RETURNING 
          id, tenant_id, customer_id, staff_id, 
          booking_date, booking_time, status, notes, total_amount, created_at
      `

      if (rows.length > 0) {
        await sql`
          INSERT INTO booking_services (tenant_id, booking_id, service_id, price)
          VALUES (${tenantId}, ${rows[0].id}, ${service_id}, ${amount})
        `
      }

      if (!rows.length) {
        return NextResponse.json({ 
          error: "Invalid customer, service, or staff ID for this tenant" 
        }, { status: 400 })
      }

      // Invalidate tenant-scoped caches
      await invalidateBookingCache(tenantId, Number(rows[0].id), Number(customer_id), staff_id ? Number(staff_id) : undefined)

      return NextResponse.json(
        { success: true, booking: rows[0] },
        { status: 201, headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
      )
    } catch (error: any) {
      console.error("[v0] Booking creation error:", error)

      if (error instanceof Response) {
        return error
      }

      return NextResponse.json({ error: error?.message || "Server error" }, { status: 500 })
    }
  })
}

export async function GET(req: Request) {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      const ver = await getCacheVersion(`bookings:${tenantId}`)
      const rows = await cacheFetch(
        `tenant:${tenantId}:bookings:list:v${ver}`,
        async () => {
          return await sql`
            SELECT 
              b.*, 
              c.full_name as customer_name, 
              s.name as service_name, 
              st.name as staff_name
            FROM bookings b
            LEFT JOIN customers c 
              ON b.customer_id = c.id AND c.tenant_id = ${tenantId}
            LEFT JOIN booking_services bs ON b.id = bs.booking_id
            LEFT JOIN services s 
              ON bs.service_id = s.id AND s.tenant_id = ${tenantId}
            LEFT JOIN staff st 
              ON b.staff_id = st.id AND st.tenant_id = ${tenantId}
            WHERE b.tenant_id = ${tenantId}
            ORDER BY b.booking_date DESC, b.booking_time DESC, b.id DESC
            LIMIT 100
          `
        },
        180
      )

      return NextResponse.json(
        { bookings: rows },
        { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
      )
    } catch (error: any) {
      console.error("[v0] Bookings fetch error:", error)

      if (error instanceof Response) {
        return error
      }

      return NextResponse.json({ error: error?.message || "Server error" }, { status: 500 })
    }
  })
}
