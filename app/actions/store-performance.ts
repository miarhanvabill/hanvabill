"use server"

import { withTenantAuth } from "@/lib/withTenantAuth"
import { getISTDateParts } from "@/lib/report-dates"

export interface DateRange {
  startDate: string
  endDate: string
}

function formatGrowth(curr: number, prev: number): string {
  if (prev <= 0) {
    return curr > 0 ? "+100% vs Previous Period" : "0% vs Previous Period"
  }
  const pct = ((curr - prev) / prev) * 100
  const sign = pct >= 0 ? "+" : ""
  return `${sign}${pct.toFixed(1)}% vs Previous Period`
}

export async function getStorePerformanceData(range?: DateRange) {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      const startDate = range?.startDate || getISTDateParts(-30).iso
      const endDate = range?.endDate || getISTDateParts().iso

      // Calculate equal-length previous period for real growth comparison
      const startMs = new Date(`${startDate}T00:00:00Z`).getTime()
      const endMs = new Date(`${endDate}T00:00:00Z`).getTime()
      const spanDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1)
      const prevEnd = new Date(startMs - 86400000).toISOString().slice(0, 10)
      const prevStart = new Date(startMs - spanDays * 86400000).toISOString().slice(0, 10)

      const [
        kpiResult,
        prevKpiResult,
        dailyStats,
        topServices,
        topCustomers,
        topStaff,
        topProducts,
        topPackages,
        membershipRevRows,
        quarterlyBookings,
        quarterlyExpenses,
      ] = await Promise.all([
        sql`
          SELECT 
            COALESCE(SUM(total_amount), 0) as total_revenue,
            COUNT(id) as total_visits,
            COUNT(DISTINCT customer_id) as unique_customers
          FROM bookings
          WHERE tenant_id = ${tenantId}
            AND COALESCE(booking_date::date, ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) >= ${startDate}::date
            AND COALESCE(booking_date::date, ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) <= ${endDate}::date
            AND status IN ('completed', 'confirmed')
        `.catch(() => [{ total_revenue: 0, total_visits: 0, unique_customers: 0 }]),

        sql`
          SELECT 
            COALESCE(SUM(total_amount), 0) as total_revenue,
            COUNT(id) as total_visits,
            COUNT(DISTINCT customer_id) as unique_customers
          FROM bookings
          WHERE tenant_id = ${tenantId}
            AND COALESCE(booking_date::date, ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) >= ${prevStart}::date
            AND COALESCE(booking_date::date, ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) <= ${prevEnd}::date
            AND status IN ('completed', 'confirmed')
        `.catch(() => [{ total_revenue: 0, total_visits: 0, unique_customers: 0 }]),

        sql`
          SELECT 
            TO_CHAR(COALESCE(booking_date::date, ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date), 'Mon DD') as date,
            COALESCE(SUM(total_amount), 0) as revenue,
            COUNT(id) as bookings
          FROM bookings
          WHERE tenant_id = ${tenantId}
            AND COALESCE(booking_date::date, ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) >= ${startDate}::date
            AND COALESCE(booking_date::date, ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) <= ${endDate}::date
            AND status IN ('completed', 'confirmed')
          GROUP BY COALESCE(booking_date::date, ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date)
          ORDER BY COALESCE(booking_date::date, ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) ASC
        `.catch(() => []),

        sql`
          SELECT 
            COALESCE(s.name, 'Unknown Service') as name,
            COALESCE(SUM(bs.price * bs.quantity), 0) as revenue
          FROM booking_services bs
          JOIN bookings b ON bs.booking_id = b.id
          LEFT JOIN services s ON bs.service_id = s.id
          WHERE b.tenant_id = ${tenantId}
            AND COALESCE(b.booking_date::date, ((b.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) >= ${startDate}::date
            AND COALESCE(b.booking_date::date, ((b.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) <= ${endDate}::date
            AND b.status IN ('completed', 'confirmed')
          GROUP BY s.name
          ORDER BY revenue DESC
          LIMIT 5
        `.catch(() => []),

        sql`
          SELECT 
            COALESCE(c.full_name, 'Walk-in Customer') as name,
            COALESCE(SUM(b.total_amount), 0) as revenue
          FROM bookings b
          LEFT JOIN customers c ON b.customer_id = c.id
          WHERE b.tenant_id = ${tenantId}
            AND COALESCE(b.booking_date::date, ((b.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) >= ${startDate}::date
            AND COALESCE(b.booking_date::date, ((b.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) <= ${endDate}::date
            AND b.status IN ('completed', 'confirmed')
          GROUP BY c.full_name
          ORDER BY revenue DESC
          LIMIT 5
        `.catch(() => []),

        sql`
          SELECT 
            COALESCE(s.name, 'Unassigned Staff') as name,
            COALESCE(SUM(b.total_amount), 0) as revenue
          FROM bookings b
          LEFT JOIN staff s ON b.staff_id = s.id AND s.tenant_id = ${tenantId}
          WHERE b.tenant_id = ${tenantId}
            AND COALESCE(b.booking_date::date, ((b.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) >= ${startDate}::date
            AND COALESCE(b.booking_date::date, ((b.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) <= ${endDate}::date
            AND b.status IN ('completed', 'confirmed')
          GROUP BY s.name
          ORDER BY revenue DESC
          LIMIT 5
        `.catch(() => []),

        sql`
          SELECT 
            COALESCE(p.name, 'Unknown Product') as name,
            COALESCE(SUM(bi.price * bi.quantity), 0) as revenue
          FROM booking_products bi
          JOIN bookings b ON bi.booking_id = b.id
          LEFT JOIN products p ON bi.product_id = p.id
          WHERE b.tenant_id = ${tenantId}
            AND COALESCE(b.booking_date::date, ((b.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) >= ${startDate}::date
            AND COALESCE(b.booking_date::date, ((b.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) <= ${endDate}::date
            AND b.status IN ('completed', 'confirmed')
          GROUP BY p.name
          ORDER BY revenue DESC
          LIMIT 5
        `.catch(() => []),

        sql`
          SELECT 
            COALESCE(p.name, 'Unknown Package') as name,
            COALESCE(SUM(bi.price * bi.quantity), 0) as revenue
          FROM booking_packages bi
          JOIN bookings b ON bi.booking_id = b.id
          LEFT JOIN service_packages p ON bi.package_id = p.id
          WHERE b.tenant_id = ${tenantId}
            AND COALESCE(b.booking_date::date, ((b.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) >= ${startDate}::date
            AND COALESCE(b.booking_date::date, ((b.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) <= ${endDate}::date
            AND b.status IN ('completed', 'confirmed')
          GROUP BY p.name
          ORDER BY revenue DESC
          LIMIT 5
        `.catch(() => []),

        sql`
          SELECT COALESCE(SUM(CAST(amount_paid AS NUMERIC)), 0) as revenue
          FROM customer_memberships
          WHERE tenant_id = ${tenantId}
            AND ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date >= ${startDate}::date
            AND ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date <= ${endDate}::date
        `.catch(() => [{ revenue: 0 }]),

        sql`
          SELECT 
            'Q' || CEIL(EXTRACT(MONTH FROM COALESCE(booking_date::date, ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date))/3.0) as quarter,
            COALESCE(SUM(total_amount), 0) as revenue
          FROM bookings
          WHERE tenant_id = ${tenantId}
            AND status IN ('completed', 'confirmed')
            AND EXTRACT(YEAR FROM COALESCE(booking_date::date, ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date)) = EXTRACT(YEAR FROM (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata'))
          GROUP BY quarter
          ORDER BY quarter
        `.catch(() => []),

        sql`
          SELECT 
            'Q' || CEIL(EXTRACT(MONTH FROM date::date)/3.0) as quarter,
            COALESCE(SUM(amount), 0) as expenses
          FROM expenses
          WHERE tenant_id = ${tenantId}
            AND EXTRACT(YEAR FROM date::date) = EXTRACT(YEAR FROM (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata'))
          GROUP BY quarter
        `.catch(() => []),
      ])

      const kpiRows = kpiResult[0] || {}
      const prevRows = prevKpiResult[0] || {}

      const total_revenue = Number(kpiRows.total_revenue) || 0
      const total_visits = Number(kpiRows.total_visits) || 0
      const unique_customers = Number(kpiRows.unique_customers) || 0
      const avg_customer_revenue = unique_customers > 0 ? total_revenue / unique_customers : 0

      const prev_revenue = Number(prevRows.total_revenue) || 0
      const prev_visits = Number(prevRows.total_visits) || 0
      const prev_customers = Number(prevRows.unique_customers) || 0
      const prev_avg = prev_customers > 0 ? prev_revenue / prev_customers : 0

      const servicesRev = topServices.reduce((s: number, r: any) => s + (Number(r.revenue) || 0), 0)
      const productsRev = topProducts.reduce((s: number, r: any) => s + (Number(r.revenue) || 0), 0)
      const packagesRev = topPackages.reduce((s: number, r: any) => s + (Number(r.revenue) || 0), 0)
      const membershipRev = Number(membershipRevRows[0]?.revenue) || 0

      const realCategoryTotal = servicesRev + productsRev + packagesRev + membershipRev
      const categoryDistribution =
        realCategoryTotal > 0
          ? [
              { name: "Service", value: servicesRev },
              { name: "Product", value: productsRev },
              { name: "Package", value: packagesRev },
              { name: "Membership", value: membershipRev },
            ].filter((c) => c.value > 0)
          : total_revenue > 0
            ? [{ name: "Service", value: total_revenue }]
            : []

      const expenseMap = new Map<string, number>()
      for (const e of quarterlyExpenses || []) {
        expenseMap.set(String(e.quarter), Number(e.expenses) || 0)
      }

      const quarterlyResults = (quarterlyBookings || []).map((q: any) => {
        const rev = Number(q.revenue) || 0
        const exp = expenseMap.get(String(q.quarter)) || 0
        return {
          quarter: q.quarter,
          revenue: rev,
          expenses: exp,
          profit: rev - exp,
        }
      })

      return {
        success: true,
        data: {
          kpis: {
            revenue: total_revenue,
            totalVisits: total_visits,
            avgCustomerRevenue: avg_customer_revenue,
            totalUniqueCustomers: unique_customers,
            revenueGrowth: formatGrowth(total_revenue, prev_revenue),
            visitsGrowth: formatGrowth(total_visits, prev_visits),
            avgRevenueGrowth: formatGrowth(avg_customer_revenue, prev_avg),
            customersGrowth: formatGrowth(unique_customers, prev_customers),
          },
          dailyStats: (dailyStats || []).map((d: any) => ({
            date: d.date,
            revenue: Number(d.revenue) || 0,
            bookings: Number(d.bookings) || 0,
          })),
          categoryDistribution,
          leaderboards: {
            topServices: (topServices || []).map((s: any) => ({ name: s.name, revenue: Number(s.revenue) || 0 })),
            topCustomers: (topCustomers || []).map((c: any) => ({ name: c.name, revenue: Number(c.revenue) || 0 })),
            topStaff: (topStaff || []).map((s: any) => ({ name: s.name, revenue: Number(s.revenue) || 0 })),
            topProducts: (topProducts || []).map((p: any) => ({ name: p.name, revenue: Number(p.revenue) || 0 })),
            topPackages: (topPackages || []).map((p: any) => ({ name: p.name, revenue: Number(p.revenue) || 0 })),
          },
          quarterlyResults,
        },
      }
    } catch (error) {
      console.error("Error fetching store performance data:", error)
      return { success: false, message: "Failed to fetch store performance data" }
    }
  })
}
