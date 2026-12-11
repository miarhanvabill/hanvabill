// app/actions/dashboard.ts
"use server"

import { withTenantAuth } from "@/lib/withTenantAuth"
import { getISTDateParts } from "@/lib/report-dates"
import { ensureNoDraftInvoices } from "@/lib/invoice-status"

export async function getDashboardStats() {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      await ensureNoDraftInvoices(sql, tenantId)
      const istToday = getISTDateParts()
      const today = istToday.iso
      const currentMonth = istToday.month
      const currentYear = istToday.year
      const lastMonth = currentMonth === 1 ? 12 : currentMonth - 1
      const lastMonthYear = currentMonth === 1 ? currentYear - 1 : currentYear
      const pad = (n: number) => String(n).padStart(2, "0")
      const currentMonthStart = `${currentYear}-${pad(currentMonth)}-01`
      const lastMonthStart = `${lastMonthYear}-${pad(lastMonth)}-01`
      const lastMonthEndDay = new Date(Date.UTC(lastMonthYear, lastMonth, 0)).getUTCDate()
      const lastMonthEnd = `${lastMonthYear}-${pad(lastMonth)}-${pad(lastMonthEndDay)}`

      // Today's stats: revenue strictly counts paid/completed invoices & completed bookings in IST (no drafts)
      const [todayInvoiceRevenue, todayFallbackBookingRevenue, todayBookings, todayCustomers, todayServices] = await Promise.all([
        sql`
          SELECT COALESCE(SUM(i.amount), 0) as revenue
          FROM invoices i
          LEFT JOIN bookings b ON i.booking_id = b.id AND b.tenant_id = ${tenantId}
          WHERE i.tenant_id = ${tenantId}
            AND LOWER(COALESCE(i.status, '')) IN ('paid', 'completed')
            AND (b.id IS NULL OR b.status = 'completed')
            AND COALESCE(i.invoice_date::date, ((i.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) = ${today}::date
        `.catch(() => [{ revenue: 0 }]),

        sql`
          SELECT COALESCE(SUM(b.total_amount), 0) as revenue
          FROM bookings b
          WHERE b.tenant_id = ${tenantId}
            AND b.booking_date = ${today}
            AND b.status = 'completed'
            AND NOT EXISTS (
              SELECT 1 FROM invoices i2 WHERE i2.booking_id = b.id AND i2.tenant_id = ${tenantId}
            )
        `.catch(() => [{ revenue: 0 }]),

        sql`
          SELECT COUNT(*) as count 
          FROM bookings 
          WHERE (booking_date = ${today} OR (booking_date IS NULL AND ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date = ${today}::date))
            AND (status IS NULL OR status != 'cancelled')
            AND tenant_id = ${tenantId}
        `.catch(() => [{ count: 0 }]),

        sql`
          SELECT COUNT(*) as count 
          FROM customers 
          WHERE ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date = ${today}::date
            AND tenant_id = ${tenantId}
        `.catch(() => [{ count: 0 }]),

        sql`
          SELECT COUNT(DISTINCT service_id) as count 
          FROM booking_services bs
          JOIN bookings b ON bs.booking_id = b.id
          WHERE (b.booking_date = ${today} OR (b.booking_date IS NULL AND ((b.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date = ${today}::date))
            AND b.status = 'completed'
            AND b.tenant_id = ${tenantId}
        `.catch(() => [{ count: 0 }]),
      ])

      // This month's stats
      const [monthInvoiceRevenue, monthFallbackBookingRevenue, monthBookings, monthCustomers] = await Promise.all([
        sql`
          SELECT COALESCE(SUM(i.amount), 0) as revenue
          FROM invoices i
          LEFT JOIN bookings b ON i.booking_id = b.id AND b.tenant_id = ${tenantId}
          WHERE i.tenant_id = ${tenantId}
            AND LOWER(COALESCE(i.status, '')) IN ('paid', 'completed')
            AND (b.id IS NULL OR b.status = 'completed')
            AND COALESCE(i.invoice_date::date, ((i.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) >= ${currentMonthStart}::date
            AND COALESCE(i.invoice_date::date, ((i.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) <= ${today}::date
        `.catch(() => [{ revenue: 0 }]),

        sql`
          SELECT COALESCE(SUM(b.total_amount), 0) as revenue
          FROM bookings b
          WHERE b.tenant_id = ${tenantId}
            AND b.booking_date >= ${currentMonthStart}
            AND b.booking_date <= ${today}
            AND b.status = 'completed'
            AND NOT EXISTS (
              SELECT 1 FROM invoices i2 WHERE i2.booking_id = b.id AND i2.tenant_id = ${tenantId}
            )
        `.catch(() => [{ revenue: 0 }]),

        sql`
          SELECT COUNT(*) as count 
          FROM bookings 
          WHERE (
              (booking_date >= ${currentMonthStart} AND booking_date <= ${today})
              OR (booking_date IS NULL AND ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date >= ${currentMonthStart}::date AND ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date <= ${today}::date)
            )
            AND (status IS NULL OR status != 'cancelled')
            AND tenant_id = ${tenantId}
        `.catch(() => [{ count: 0 }]),

        sql`
          SELECT COUNT(*) as count 
          FROM customers 
          WHERE ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date >= ${currentMonthStart}::date
            AND ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date <= ${today}::date
            AND tenant_id = ${tenantId}
        `.catch(() => [{ count: 0 }]),
      ])

      // Last month's revenue for growth calculation
      const [lastMonthInvoiceRevenue, lastMonthFallbackRevenue] = await Promise.all([
        sql`
          SELECT COALESCE(SUM(i.amount), 0) as revenue
          FROM invoices i
          LEFT JOIN bookings b ON i.booking_id = b.id AND b.tenant_id = ${tenantId}
          WHERE i.tenant_id = ${tenantId}
            AND LOWER(COALESCE(i.status, '')) IN ('paid', 'completed')
            AND (b.id IS NULL OR b.status = 'completed')
            AND COALESCE(i.invoice_date::date, ((i.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) >= ${lastMonthStart}::date
            AND COALESCE(i.invoice_date::date, ((i.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) <= ${lastMonthEnd}::date
        `.catch(() => [{ revenue: 0 }]),

        sql`
          SELECT COALESCE(SUM(b.total_amount), 0) as revenue
          FROM bookings b
          WHERE b.tenant_id = ${tenantId}
            AND b.booking_date >= ${lastMonthStart}
            AND b.booking_date <= ${lastMonthEnd}
            AND b.status = 'completed'
            AND NOT EXISTS (
              SELECT 1 FROM invoices i2 WHERE i2.booking_id = b.id AND i2.tenant_id = ${tenantId}
            )
        `.catch(() => [{ revenue: 0 }]),
      ])

      // Calculate growth percentage
      const todayTotalRev =
        (Number(todayInvoiceRevenue[0]?.revenue) || 0) +
        (Number(todayFallbackBookingRevenue[0]?.revenue) || 0)
      const currentMonthRev =
        (Number(monthInvoiceRevenue[0]?.revenue) || 0) +
        (Number(monthFallbackBookingRevenue[0]?.revenue) || 0)
      const lastMonthRev =
        (Number(lastMonthInvoiceRevenue[0]?.revenue) || 0) +
        (Number(lastMonthFallbackRevenue[0]?.revenue) || 0)
      const growth = lastMonthRev > 0 ? ((currentMonthRev - lastMonthRev) / lastMonthRev) * 100 : 0

      // Recent bookings (aggregated per booking so multi-service bookings do not duplicate)
      const recentBookings = await sql`
        SELECT
          b.id,
          b.total_amount AS amount,
          b.booking_time AS time,
          b.status,
          c.full_name AS customer_name,
          st.name AS staff_name,
          COALESCE(inv.payment_method, b.payment_method) AS payment_method,
          inv.status AS invoice_status,
          COALESCE(NULLIF(STRING_AGG(DISTINCT s.name, ' , '), ''), 'General Service') AS service_name
        FROM bookings b
        LEFT JOIN customers c ON b.customer_id = c.id
        LEFT JOIN staff st ON b.staff_id = st.id AND st.tenant_id = ${tenantId}
        LEFT JOIN booking_services bs ON b.id = bs.booking_id
        LEFT JOIN services s ON bs.service_id = s.id
        LEFT JOIN LATERAL (
          SELECT i.status, i.payment_method
          FROM invoices i
          WHERE i.booking_id = b.id AND i.tenant_id = ${tenantId}
          ORDER BY i.id DESC
          LIMIT 1
        ) inv ON TRUE
        WHERE ((b.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date - INTERVAL '7 days'
          AND b.tenant_id = ${tenantId}
        GROUP BY b.id, b.total_amount, b.booking_time, b.status, c.full_name, st.name, inv.payment_method, b.payment_method, inv.status, b.created_at
        ORDER BY b.created_at DESC
        LIMIT 6
      `.catch(() => [])

      // Top services (last 30 days)
      const topServices = await sql`
        SELECT
          s.name,
          COUNT(bs.id) AS bookings,
          COALESCE(SUM(bs.price * bs.quantity), 0) AS revenue
        FROM services s
        LEFT JOIN booking_services bs ON s.id = bs.service_id
        LEFT JOIN bookings b ON bs.booking_id = b.id
        WHERE ((b.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date - INTERVAL '30 days'
          AND b.status IN ('completed', 'confirmed')
          AND b.tenant_id = ${tenantId}
        GROUP BY s.id, s.name
        ORDER BY revenue DESC
        LIMIT 5
      `.catch(() => [])

      // 7-day revenue & bookings trend (IST)
      const sevenDaysAgo = getISTDateParts(-6).iso
      const [dailyInvoiceRows, dailyBookingCountRows, todayPaymentRows, topStaffRows] = await Promise.all([
        sql`
          SELECT
            COALESCE(i.invoice_date::date, ((i.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date)::text AS day,
            COALESCE(SUM(i.amount), 0) AS revenue
          FROM invoices i
          LEFT JOIN bookings b ON i.booking_id = b.id AND b.tenant_id = ${tenantId}
          WHERE i.tenant_id = ${tenantId}
            AND LOWER(COALESCE(i.status, '')) IN ('paid', 'completed')
            AND (b.id IS NULL OR b.status = 'completed')
            AND COALESCE(i.invoice_date::date, ((i.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) >= ${sevenDaysAgo}::date
            AND COALESCE(i.invoice_date::date, ((i.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) <= ${today}::date
          GROUP BY 1
        `.catch(() => []),

        sql`
          SELECT
            COALESCE(b.booking_date::date, ((b.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date)::text AS day,
            COUNT(*) AS bookings
          FROM bookings b
          WHERE b.tenant_id = ${tenantId}
            AND (b.status IS NULL OR b.status != 'cancelled')
            AND COALESCE(b.booking_date::date, ((b.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) >= ${sevenDaysAgo}::date
            AND COALESCE(b.booking_date::date, ((b.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) <= ${today}::date
          GROUP BY 1
        `.catch(() => []),

        sql`
          SELECT
            LOWER(COALESCE(NULLIF(TRIM(i.payment_method), ''), 'other')) AS method,
            COALESCE(SUM(i.amount), 0) AS amount
          FROM invoices i
          LEFT JOIN bookings b ON i.booking_id = b.id AND b.tenant_id = ${tenantId}
          WHERE i.tenant_id = ${tenantId}
            AND LOWER(COALESCE(i.status, '')) IN ('paid', 'completed')
            AND (b.id IS NULL OR b.status = 'completed')
            AND COALESCE(i.invoice_date::date, ((i.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) = ${today}::date
          GROUP BY 1
          ORDER BY amount DESC
        `.catch(() => []),

        sql`
          SELECT
            st.id,
            st.name,
            COUNT(DISTINCT b.id) AS bookings,
            COALESCE(SUM(b.total_amount), 0) AS revenue
          FROM bookings b
          JOIN staff st ON b.staff_id = st.id AND st.tenant_id = ${tenantId}
          WHERE b.tenant_id = ${tenantId}
            AND b.booking_date = ${today}
            AND LOWER(COALESCE(b.status, '')) IN ('completed', 'confirmed')
          GROUP BY st.id, st.name
          ORDER BY revenue DESC, bookings DESC
          LIMIT 4
        `.catch(() => []),
      ])

      const revByDay = new Map<string, number>()
      for (const r of dailyInvoiceRows as any[]) {
        revByDay.set(String(r.day).slice(0, 10), Number(r.revenue) || 0)
      }
      const bookingsByDay = new Map<string, number>()
      for (const r of dailyBookingCountRows as any[]) {
        bookingsByDay.set(String(r.day).slice(0, 10), Number(r.bookings) || 0)
      }
      const dailyTrend = Array.from({ length: 7 }, (_, i) => {
        const d = getISTDateParts(i - 6)
        return {
          date: d.iso,
          label: new Date(Date.UTC(d.year, d.month - 1, d.day)).toLocaleDateString("en-IN", {
            weekday: "short",
            timeZone: "UTC",
          }),
          revenue: revByDay.get(d.iso) || 0,
          bookings: bookingsByDay.get(d.iso) || 0,
          isToday: d.iso === today,
        }
      })

      const paymentSplit = (todayPaymentRows as any[])
        .map((r) => ({
          method: String(r.method || "other").toUpperCase(),
          amount: Number(r.amount) || 0,
        }))
        .filter((r) => r.amount > 0)

      const topStaffToday = (topStaffRows as any[]).map((r) => ({
        id: Number(r.id),
        name: String(r.name),
        bookings: Number(r.bookings) || 0,
        revenue: Number(r.revenue) || 0,
      }))

      return {
        today: {
          revenue: todayTotalRev,
          bookings: Number(todayBookings[0]?.count) || 0,
          customers: Number(todayCustomers[0]?.count) || 0,
          services: Number(todayServices[0]?.count) || 0,
        },
        thisMonth: {
          revenue: currentMonthRev,
          bookings: Number(monthBookings[0]?.count) || 0,
          customers: Number(monthCustomers[0]?.count) || 0,
          growth: Math.round(growth * 100) / 100,
        },
        recentBookings: recentBookings.map((booking: any) => ({
          ...booking,
          amount: Number(booking.amount) || 0,
          time: booking.time || "00:00",
        })),
        topServices: topServices.map((service: any) => ({
          ...service,
          bookings: Number(service.bookings) || 0,
          revenue: Number(service.revenue) || 0,
        })),
        dailyTrend,
        paymentSplit,
        topStaffToday,
      }
    } catch (error) {
      console.error("Error fetching dashboard stats:", error)

      return {
        today: { revenue: 0, bookings: 0, customers: 0, services: 0 },
        thisMonth: { revenue: 0, bookings: 0, customers: 0, growth: 0 },
        recentBookings: [],
        topServices: [],
        dailyTrend: [],
        paymentSplit: [],
        topStaffToday: [],
      }
    }
  })
}
