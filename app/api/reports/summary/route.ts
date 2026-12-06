import { NextResponse } from "next/server"
import { withTenantAuth } from "@/lib/withTenantAuth"
import { parseReportDates } from "@/lib/report-dates"
import { ensureNoDraftInvoices } from "@/lib/invoice-status"

export async function GET(request: Request) {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    try {
      await ensureNoDraftInvoices(sql, tenantId)
      const { searchParams } = new URL(request.url)
      const dateRange = searchParams.get("dateRange") || "This Month"
      const startDateParam = searchParams.get("startDate")
      const endDateParam = searchParams.get("endDate")

      const { startIso, endIso } = parseReportDates(dateRange, startDateParam, endDateParam)

      // Get bookings & unified revenue data (invoices + invoice-less bookings)
      const [bookingData, invoiceRevenueData, fallbackBookingRevenueData] = await Promise.all([
        sql`
          SELECT 
            COUNT(*) as total_bookings,
            COUNT(CASE WHEN status = 'completed' THEN 1 END) as completed_bookings,
            COUNT(CASE WHEN status = 'cancelled' THEN 1 END) as cancelled_bookings
          FROM bookings 
          WHERE booking_date >= ${startIso}
            AND booking_date <= ${endIso}
            AND tenant_id = ${tenantId}
        `,
        sql`
          SELECT COALESCE(SUM(i.amount), 0) as revenue
          FROM invoices i
          LEFT JOIN bookings b ON i.booking_id = b.id AND b.tenant_id = ${tenantId}
          WHERE i.tenant_id = ${tenantId}
            AND LOWER(COALESCE(i.status, '')) IN ('paid', 'completed')
            AND (b.id IS NULL OR b.status = 'completed')
            AND COALESCE(i.invoice_date::date, ((i.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) >= ${startIso}::date
            AND COALESCE(i.invoice_date::date, ((i.created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date) <= ${endIso}::date
        `.catch(() => [{ revenue: 0 }]),
        sql`
          SELECT COALESCE(SUM(b.total_amount), 0) as revenue
          FROM bookings b
          WHERE b.tenant_id = ${tenantId}
            AND b.booking_date >= ${startIso}
            AND b.booking_date <= ${endIso}
            AND b.status = 'completed'
            AND NOT EXISTS (
              SELECT 1 FROM invoices i2 WHERE i2.booking_id = b.id AND i2.tenant_id = ${tenantId}
            )
        `.catch(() => [{ revenue: 0 }]),
      ])

      // Get customer data
      const customerData = await sql`
        SELECT 
          COUNT(*) as total_customers,
          COUNT(CASE WHEN ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date >= ${startIso}::date AND ((created_at AT TIME ZONE current_setting('TIMEZONE')) AT TIME ZONE 'Asia/Kolkata')::date <= ${endIso}::date THEN 1 END) as new_customers
        FROM customers
        WHERE tenant_id = ${tenantId}
      `

      // Get inventory data (checking products or salon inventory)
      let inventoryData = await sql`
        SELECT 
          COUNT(*) as total_items,
          COUNT(CASE WHEN stock_quantity <= min_stock_level AND stock_quantity > 0 THEN 1 END) as low_stock,
          COUNT(CASE WHEN stock_quantity = 0 THEN 1 END) as out_of_stock,
          COALESCE(SUM(stock_quantity * COALESCE(price, 0)), 0) as total_value
        FROM products
        WHERE is_active = 'true'
          AND tenant_id = ${tenantId}
      `.catch(() => [])

      if (!inventoryData[0] || Number(inventoryData[0].total_items) === 0) {
        const invRows = await sql`
          SELECT 
            COUNT(*) as total_items,
            COUNT(CASE WHEN quantity <= COALESCE(reorder_level, min_stock_level, 5) AND quantity > 0 THEN 1 END) as low_stock,
            COUNT(CASE WHEN quantity = 0 THEN 1 END) as out_of_stock,
            COALESCE(SUM(quantity * CASE WHEN COALESCE(cost_price, 0) > 0 THEN cost_price ELSE COALESCE(selling_price, unit_price, 0) END), 0) as total_value
          FROM inventory
          WHERE tenant_id = ${tenantId}
        `.catch(() => [])

        if (invRows && invRows.length > 0 && Number(invRows[0].total_items) > 0) {
          inventoryData = invRows
        }
      }

      // Get staff salary
      const staffData = await sql`
        SELECT COALESCE(SUM(salary), 0) as total_salary
        FROM staff
        WHERE tenant_id = ${tenantId}
      `.catch(() => [{ total_salary: 0 }]);

      // Get recorded business expenses from expenses table
      const expenseData = await sql`
        SELECT COALESCE(SUM(amount), 0) as total_expenses
        FROM expenses
        WHERE tenant_id = ${tenantId}
          AND date >= ${startIso}
          AND date <= ${endIso}
      `.catch(() => [{ total_expenses: 0 }]);

      // Calculations
      const revenue = (Number(invoiceRevenueData[0]?.revenue) || 0) + (Number(fallbackBookingRevenueData[0]?.revenue) || 0);
      const totalBookings = Number(bookingData[0]?.total_bookings) || 0;
      const completedBookings = Number(bookingData[0]?.completed_bookings) || 0;
      const cancelledBookings = Number(bookingData[0]?.cancelled_bookings) || 0;
      const completionRate = totalBookings > 0 ? (completedBookings / totalBookings) * 100 : 0;

      const totalCustomers = Number(customerData[0]?.total_customers) || 0;
      const newCustomers = Number(customerData[0]?.new_customers) || 0;
      const returningCustomers = totalCustomers > newCustomers ? totalCustomers - newCustomers : 0;
      const retentionRate = totalCustomers > 0 ? (returningCustomers / totalCustomers) * 100 : 0;

      // Expense & Profit calculation using real expenses table
      const staffSalary = Number(staffData[0]?.total_salary) || 0;
      const directExpenses = Number(expenseData[0]?.total_expenses) || 0;
      const totalExpenses = directExpenses > 0 ? directExpenses : staffSalary;
      const netProfit = revenue - totalExpenses;
      const profitMargin = revenue > 0 ? (netProfit / revenue) * 100 : 0;

      const summaryData = {
        revenue: {
          total: revenue,
          growth: 0, // Need historical data to calculate actual growth
          trend: "up" as const,
        },
        bookings: {
          total: totalBookings,
          completed: completedBookings,
          cancelled: cancelledBookings,
          completion_rate: parseFloat(completionRate.toFixed(1)),
        },
        customers: {
          total: totalCustomers,
          new: newCustomers,
          returning: returningCustomers,
          retention_rate: parseFloat(retentionRate.toFixed(1)),
        },
        inventory: {
          total_items: Number(inventoryData[0]?.total_items) || 0,
          low_stock: Number(inventoryData[0]?.low_stock) || 0,
          out_of_stock: Number(inventoryData[0]?.out_of_stock) || 0,
          total_value: Number(inventoryData[0]?.total_value) || 0,
        },
        expenses: {
          total: totalExpenses,
          categories: totalExpenses > 0 ? [
            { name: "Staff Salaries", amount: staffSalary, percentage: 100 },
          ] : [],
        },
        profit: {
          gross: revenue, // Without COGS, gross is just revenue
          net: netProfit,
          margin: parseFloat(profitMargin.toFixed(1)),
        },
      }

      return NextResponse.json(summaryData)
    } catch (error) {
      console.error("Error fetching summary data:", error)
      return NextResponse.json({ error: "Failed to fetch summary data" }, { status: 500 })
    }
  })
}
