import { NextResponse } from "next/server"
import { withTenantAuth } from "@/lib/withTenantAuth"
import { parseReportDates } from "@/lib/report-dates"
import { ensureNoDraftInvoices } from "@/lib/invoice-status"

export async function GET(request: Request) {
  return withTenantAuth(async ({ sql, tenantId }) => {
    try {
      await ensureNoDraftInvoices(sql, tenantId)
      const { searchParams } = new URL(request.url)
      const range = searchParams.get("range") || searchParams.get("dateRange") || "This Month"
      const startDateParam = searchParams.get("startDate")
      const endDateParam = searchParams.get("endDate")

      const { startIso, endIso } = parseReportDates(range, startDateParam, endDateParam)

      const data = await sql`
        WITH split_sales AS (
          SELECT
            scs.staff_id,
            COUNT(DISTINCT scs.invoice_id) as split_bookings_count,
            COALESCE(SUM(scs.revenue_amount), 0) as split_revenue
          FROM staff_commission_splits scs
          LEFT JOIN invoices i ON scs.invoice_id = i.id AND i.tenant_id = ${tenantId}
          LEFT JOIN bookings b ON i.booking_id = b.id AND b.tenant_id = ${tenantId}
          WHERE scs.tenant_id = ${tenantId}
            AND (i.id IS NULL OR LOWER(COALESCE(i.status, '')) IN ('paid', 'completed'))
            AND (b.id IS NULL OR b.status = 'completed')
            AND (scs.created_at AT TIME ZONE 'Asia/Kolkata')::date >= ${startIso}::date
            AND (scs.created_at AT TIME ZONE 'Asia/Kolkata')::date <= ${endIso}::date
          GROUP BY scs.staff_id
        ),
        legacy_booking_sales AS (
          SELECT
            b.staff_id,
            COUNT(DISTINCT b.id) as legacy_bookings_count,
            COALESCE(SUM(b.total_amount), 0) as legacy_revenue
          FROM bookings b
          WHERE b.tenant_id = ${tenantId}
            AND b.booking_date >= ${startIso}
            AND b.booking_date <= ${endIso}
            AND b.status = 'completed'
            AND NOT EXISTS (
              SELECT 1
              FROM invoices inv
              JOIN staff_commission_splits scs2 ON scs2.invoice_id = inv.id
              WHERE inv.booking_id = b.id AND inv.tenant_id = ${tenantId}
            )
          GROUP BY b.staff_id
        )
        SELECT 
          s.id,
          s.name,
          s.role,
          cp.commission_type,
          cp.base_rate,
          (COALESCE(ss.split_bookings_count, 0) + COALESCE(lbs.legacy_bookings_count, 0)) as bookings_count,
          (COALESCE(ss.split_revenue, 0) + COALESCE(lbs.legacy_revenue, 0)) as total_revenue
        FROM staff s
        LEFT JOIN commission_profiles cp ON s.commission_profile_id = cp.id
        LEFT JOIN split_sales ss ON ss.staff_id = s.id
        LEFT JOIN legacy_booking_sales lbs ON lbs.staff_id = s.id
        WHERE s.tenant_id = ${tenantId} AND s.is_active = true
      `

      let totalRevenue = 0
      let totalCommission = 0

      const staffCommissions = data.map((staff: any) => {
        const revenue = parseFloat(staff.total_revenue) || 0
        const baseRate = parseFloat(staff.base_rate) || 0
        let commission = 0

        if (staff.commission_type === 'percentage') {
          commission = (revenue * baseRate) / 100
        } else if (staff.commission_type === 'fixed') {
          // Fixed per booking
          commission = parseInt(staff.bookings_count) * baseRate
        }

        totalRevenue += revenue
        totalCommission += commission

        return {
          id: staff.id,
          name: staff.name,
          role: staff.role || 'Staff',
          bookings_count: parseInt(staff.bookings_count) || 0,
          total_revenue: revenue,
          commission_type: staff.commission_type || 'None',
          base_rate: baseRate,
          commission_earned: commission
        }
      })

      return NextResponse.json({
        staffCommissions,
        summary: {
          totalRevenue,
          totalCommission
        }
      })
    } catch (error) {
      console.error("Error generating commission report:", error)
      return NextResponse.json({ error: "Failed to generate report" }, { status: 500 })
    }
  })
}
