import { NextResponse } from "next/server"
import { withTenantAuth } from "@/lib/withTenantAuth"
import { parseReportDates } from "@/lib/report-dates"
import { ensureNoDraftInvoices } from "@/lib/invoice-status"

export async function GET(request: Request) {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      await ensureNoDraftInvoices(sql, tenantId)
      const { searchParams } = new URL(request.url)
      const dateRange = searchParams.get("dateRange") || "Last 30 Days"
      const startDateParam = searchParams.get("startDate")
      const endDateParam = searchParams.get("endDate")

      const { startIso: startDate, endIso: endDate } = parseReportDates(dateRange, startDateParam, endDateParam)

      // Guarantee required tables exist
      await sql`
        CREATE TABLE IF NOT EXISTS staff_commission_splits (
          id SERIAL PRIMARY KEY,
          tenant_id INTEGER NOT NULL,
          invoice_id INTEGER NOT NULL,
          service_item_name TEXT NOT NULL,
          staff_id INTEGER NOT NULL,
          split_percentage NUMERIC(5,2) NOT NULL DEFAULT 50.00,
          revenue_amount NUMERIC(10,2) NOT NULL DEFAULT 0.00,
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
      `
      await sql`
        CREATE TABLE IF NOT EXISTS reviews (
          id SERIAL PRIMARY KEY,
          tenant_id VARCHAR(100) NOT NULL,
          customer_id INTEGER,
          booking_id INTEGER,
          rating INTEGER NOT NULL,
          review_text TEXT,
          platform VARCHAR(50) DEFAULT 'Direct',
          status VARCHAR(50) DEFAULT 'pending',
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
      `
      await sql`
        CREATE TABLE IF NOT EXISTS attendance (
          id SERIAL PRIMARY KEY,
          tenant_id VARCHAR(100) NOT NULL,
          staff_id INTEGER NOT NULL,
          date DATE NOT NULL,
          status VARCHAR(50) NOT NULL,
          check_in_time TIME,
          check_out_time TIME,
          notes TEXT,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
      `

      // CTE query: Isolated aggregations eliminate Cartesian product duplicates
      const staffPerformance = await sql`
        WITH valid_split_rows AS (
          SELECT
            scs.staff_id,
            scs.invoice_id,
            scs.split_percentage,
            scs.revenue_amount,
            i.customer_id
          FROM staff_commission_splits scs
          LEFT JOIN invoices i ON scs.invoice_id = i.id AND i.tenant_id = ${tenantId}
          LEFT JOIN bookings b ON i.booking_id = b.id AND b.tenant_id = ${tenantId}
          WHERE scs.tenant_id = ${tenantId}
            AND (i.id IS NULL OR LOWER(COALESCE(i.status, '')) IN ('paid', 'completed'))
            AND (b.id IS NULL OR b.status = 'completed')
            AND (scs.created_at AT TIME ZONE 'Asia/Kolkata')::date >= ${startDate}::date
            AND (scs.created_at AT TIME ZONE 'Asia/Kolkata')::date <= ${endDate}::date
        ),
        split_summary_totals AS (
          SELECT
            vsr.staff_id,
            COUNT(DISTINCT vsr.invoice_id) as split_all_bookings_count,
            COUNT(*) as split_all_services_count,
            COUNT(DISTINCT vsr.customer_id) as split_unique_customers,
            COALESCE(SUM(CASE WHEN vsr.split_percentage >= 100 OR vsr.split_percentage = 0 THEN vsr.revenue_amount ELSE 0 END), 0) as direct_split_revenue,
            COALESCE(SUM(CASE WHEN vsr.split_percentage > 0 AND vsr.split_percentage < 100 THEN vsr.revenue_amount ELSE 0 END), 0) as multi_split_revenue
          FROM valid_split_rows vsr
          GROUP BY vsr.staff_id
        ),
        legacy_booking_totals AS (
          SELECT 
            b.staff_id,
            COUNT(DISTINCT b.id) as legacy_bookings_count,
            COALESCE(SUM(b.total_amount), 0) as legacy_revenue,
            COUNT(DISTINCT b.customer_id) as legacy_unique_customers
          FROM bookings b
          WHERE b.tenant_id = ${tenantId}
            AND b.booking_date >= ${startDate}
            AND b.booking_date <= ${endDate}
            AND b.status = 'completed'
            AND NOT EXISTS (
              SELECT 1
              FROM invoices inv
              JOIN staff_commission_splits scs2 ON scs2.invoice_id = inv.id
              WHERE inv.booking_id = b.id AND inv.tenant_id = ${tenantId}
            )
          GROUP BY b.staff_id
        ),
        booking_service_durations AS (
          SELECT 
            b.staff_id,
            COUNT(bs.id) as booking_services_count,
            AVG(COALESCE(srv.duration_minutes, 30)) as avg_service_duration
          FROM bookings b
          JOIN booking_services bs ON b.id = bs.booking_id AND (bs.tenant_id = ${tenantId} OR bs.tenant_id IS NULL)
          LEFT JOIN services srv ON bs.service_id = srv.id AND (srv.tenant_id = ${tenantId} OR srv.tenant_id IS NULL)
          WHERE b.tenant_id = ${tenantId}
            AND b.booking_date >= ${startDate}
            AND b.booking_date <= ${endDate}
            AND (b.status IS NULL OR b.status != 'cancelled')
          GROUP BY b.staff_id
        ),
        legacy_booking_services AS (
          SELECT 
            b.staff_id,
            COUNT(bs.id) as legacy_services_count
          FROM bookings b
          JOIN booking_services bs ON b.id = bs.booking_id AND (bs.tenant_id = ${tenantId} OR bs.tenant_id IS NULL)
          WHERE b.tenant_id = ${tenantId}
            AND b.booking_date >= ${startDate}
            AND b.booking_date <= ${endDate}
            AND (b.status IS NULL OR b.status != 'cancelled')
            AND NOT EXISTS (
              SELECT 1
              FROM invoices inv
              JOIN staff_commission_splits scs2 ON scs2.invoice_id = inv.id
              WHERE inv.booking_id = b.id AND inv.tenant_id = ${tenantId}
            )
          GROUP BY b.staff_id
        ),
        review_totals AS (
          SELECT 
            b.staff_id,
            COUNT(r.id) as review_count,
            ROUND(AVG(r.rating)::numeric, 1) as avg_rating
          FROM reviews r
          JOIN bookings b ON r.booking_id = b.id AND b.tenant_id = ${tenantId}
          WHERE r.tenant_id = ${tenantId}
            AND (r.status = 'approved' OR r.status = 'pending' OR r.status IS NULL)
          GROUP BY b.staff_id
        ),
        attendance_totals AS (
          SELECT 
            att.staff_id,
            COUNT(*) as total_logged_days,
            COUNT(*) FILTER (WHERE LOWER(att.status) IN ('present', 'half_day', 'late')) as attended_days
          FROM attendance att
          WHERE att.tenant_id = ${tenantId}
            AND att.date >= ${startDate}
            AND att.date <= ${endDate}
          GROUP BY att.staff_id
        )
        SELECT 
          s.id,
          s.name,
          COALESCE(s.role, 'Staff Member') as role,
          (COALESCE(sst.split_all_bookings_count, 0) + COALESCE(lbt.legacy_bookings_count, 0)) as total_bookings_count,
          COALESCE(lbt.legacy_bookings_count, 0) as direct_bookings_count,
          (COALESCE(sst.direct_split_revenue, 0) + COALESCE(lbt.legacy_revenue, 0)) as direct_revenue,
          COALESCE(sst.multi_split_revenue, 0) as split_revenue,
          GREATEST(COALESCE(sst.split_unique_customers, 0), COALESCE(lbt.legacy_unique_customers, 0)) as unique_customers,
          (COALESCE(sst.split_all_services_count, 0) + COALESCE(lbs.legacy_services_count, 0)) as services_completed_count,
          COALESCE(bsd.avg_service_duration, 30) as avg_service_duration,
          rt.avg_rating,
          COALESCE(rt.review_count, 0) as review_count,
          att.total_logged_days,
          att.attended_days
        FROM staff s
        LEFT JOIN split_summary_totals sst ON s.id = sst.staff_id
        LEFT JOIN legacy_booking_totals lbt ON s.id = lbt.staff_id
        LEFT JOIN legacy_booking_services lbs ON s.id = lbs.staff_id
        LEFT JOIN booking_service_durations bsd ON s.id = bsd.staff_id
        LEFT JOIN review_totals rt ON s.id = rt.staff_id
        LEFT JOIN attendance_totals att ON s.id = att.staff_id
        WHERE s.is_active = true
          AND s.tenant_id = ${tenantId}
        ORDER BY (COALESCE(sst.direct_split_revenue, 0) + COALESCE(sst.multi_split_revenue, 0) + COALESCE(lbt.legacy_revenue, 0)) DESC
      `

      const formattedData = staffPerformance.map((staff: any) => {
        const totalBookings = Number(staff.total_bookings_count) || 0
        const directBookings = Number(staff.direct_bookings_count) || totalBookings

        const directRevenue = Number(staff.direct_revenue) || 0
        const splitRevenue = Number(staff.split_revenue) || 0
        const totalRevenue = directRevenue + splitRevenue

        const servicesCompleted = Number(staff.services_completed_count) || 0

        const reviewCount = Number(staff.review_count) || 0
        const avgRating = reviewCount > 0 ? Number(staff.avg_rating) : null

        const totalLoggedDays = Number(staff.total_logged_days) || 0
        const attendedDays = Number(staff.attended_days) || 0
        const attendanceRate = totalLoggedDays > 0 ? Math.round((attendedDays * 100) / totalLoggedDays) : null

        const avgServiceTime = Math.round(Number(staff.avg_service_duration) || (servicesCompleted > 0 ? 30 : 0))

        return {
          id: Number(staff.id),
          name: staff.name,
          role: staff.role,
          bookings_count: totalBookings,
          direct_bookings_count: directBookings,
          direct_revenue: directRevenue,
          split_revenue: splitRevenue,
          total_revenue: totalRevenue,
          avg_rating: avgRating,
          review_count: reviewCount,
          attendance_rate: attendanceRate,
          attendance_logs_count: totalLoggedDays,
          customer_satisfaction: avgRating !== null ? Math.round(avgRating * 20) : null,
          services_completed: servicesCompleted,
          avg_service_time: avgServiceTime,
          unique_customers: Number(staff.unique_customers) || 0,
        }
      })

      return NextResponse.json(formattedData)
    } catch (error) {
      console.error("Error fetching staff performance:", error)
      return NextResponse.json({ error: "Failed to fetch staff performance" }, { status: 500 })
    }
  })
}
