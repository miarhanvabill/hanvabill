import { type NextRequest, NextResponse } from "next/server"
import { withTenantAuth } from "@/lib/withTenantAuth"
import { parseReportDates } from "@/lib/report-dates"
import { ensureNoDraftInvoices } from "@/lib/invoice-status"

export async function GET(request: NextRequest) {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      await ensureNoDraftInvoices(sql, tenantId)
      const { searchParams } = new URL(request.url)
      const dateRange = searchParams.get("dateRange") || "Last 7 Days"
      const startDateParam = searchParams.get("startDate")
      const endDateParam = searchParams.get("endDate")

      const { startIso, endIso } = parseReportDates(dateRange, startDateParam, endDateParam)
      
      const dailyRevenue = await sql`
        WITH unified_entries AS (
          SELECT
            COALESCE(i.invoice_date::date, ((i.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) as sale_date,
            i.amount as revenue
          FROM invoices i
          LEFT JOIN bookings b ON i.booking_id = b.id AND b.tenant_id = ${tenantId}
          WHERE i.tenant_id = ${tenantId}
            AND LOWER(COALESCE(i.status, '')) IN ('paid', 'completed')
            AND (b.id IS NULL OR b.status = 'completed')
            AND COALESCE(i.invoice_date::date, ((i.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) >= ${startIso}::date
            AND COALESCE(i.invoice_date::date, ((i.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) <= ${endIso}::date
          UNION ALL
          SELECT
            b.booking_date::date as sale_date,
            b.total_amount as revenue
          FROM bookings b
          WHERE b.tenant_id = ${tenantId}
            AND b.status = 'completed'
            AND b.booking_date >= ${startIso}
            AND b.booking_date <= ${endIso}
            AND NOT EXISTS (
              SELECT 1 FROM invoices i2 WHERE i2.booking_id = b.id AND i2.tenant_id = ${tenantId}
            )
        )
        SELECT 
          TO_CHAR(sale_date, 'YYYY-MM-DD') as date,
          COUNT(*) as bookingCount,
          COALESCE(SUM(revenue), 0) as revenue,
          0 as tips,
          0 as totalOutstanding,
          0 as collectedOutstanding
        FROM unified_entries
        GROUP BY sale_date
        ORDER BY date DESC
      `
      
      const response = dailyRevenue.map((row: any) => ({
        date: row.date,
        bookingCount: Number(row.bookingcount || row.bookingCount) || 0,
        revenue: Number(row.revenue) || 0,
        tips: 0,
        totalOutstanding: 0,
        collectedOutstanding: 0,
      }))

      return NextResponse.json(response, {
        headers: {
          "Cache-Control": "no-cache, no-store, must-revalidate",
          Pragma: "no-cache",
          Expires: "0",
        },
      })
    } catch (error) {
      console.error("Error fetching daily revenue:", error)
      return NextResponse.json({ error: "Failed to fetch daily revenue data" }, { status: 500 })
    }
  })
}
