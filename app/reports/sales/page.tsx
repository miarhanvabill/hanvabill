"use client"

import { useState, useEffect } from "react"
import { PageHeader } from "@/components/page-header"
import { PageLoader } from "@/components/ui/page-loader"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ReportDateSelector } from "@/components/reports/report-date-selector"
import { getDefaultCustomDates } from "@/lib/report-dates"
import { downloadCSV } from "@/lib/utils"
import { Download, ArrowLeft, TrendingUp, ShoppingCart, IndianRupee, Package } from "lucide-react"
import Link from "next/link"

interface SalesData {
  id: number
  product_name: string
  category: string
  quantity_sold: number
  unit_price: number
  total_revenue: number
  profit_margin: number
  sale_date: string
  customer_name: string
  staff_member: string
}

interface SalesStats {
  total_sales: number
  total_revenue: number
  total_profit: number
  average_order_value: number
  top_selling_products: Array<{
    name: string
    quantity: number
    revenue: number
  }>
}

export default function SalesReportPage() {
  const [salesData, setSalesData] = useState<SalesData[]>([])
  const [stats, setStats] = useState<SalesStats | null>(null)
  const [dateRange, setDateRange] = useState("Today")
  const defaultDates = getDefaultCustomDates()
  const [customStartDate, setCustomStartDate] = useState(defaultDates.startDate)
  const [customEndDate, setCustomEndDate] = useState(defaultDates.endDate)
  const [categoryFilter, setCategoryFilter] = useState("all")
  const [loading, setLoading] = useState(true)

  const fetchSalesData = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ dateRange, category: categoryFilter })
      if (dateRange === "Custom" && customStartDate && customEndDate) {
        params.set("startDate", customStartDate)
        params.set("endDate", customEndDate)
      }
      const response = await fetch(`/api/reports/sales?${params.toString()}`, {
        headers: {
          "Cache-Control": "no-cache",
        },
      })
      if (response.ok) {
        const data = await response.json()
        setSalesData(data.recentSales || [])
        setStats({
          total_sales: data.totalSales || 0,
          total_revenue: data.totalRevenue || 0,
          total_profit: Math.round(data.totalRevenue * 0.75) || 0, // Estimated profit
          average_order_value: data.averageOrderValue || 0,
          top_selling_products:
            data.topServices?.map((service: any) => ({
              name: service.name,
              quantity: service.bookings,
              revenue: service.revenue,
            })) || [],
        })
      } else {
        throw new Error("Failed to fetch sales data")
      }
    } catch (error) {
      console.error("Error fetching sales data:", error)
      // Fallback data
      const mockSales: SalesData[] = [
        {
          id: 1,
          product_name: "Hair Cut & Style",
          category: "Hair Services",
          quantity_sold: 45,
          unit_price: 800,
          total_revenue: 36000,
          profit_margin: 75,
          sale_date: "2024-01-15",
          customer_name: "Priya Sharma",
          staff_member: "Stylist A",
        },
        {
          id: 2,
          product_name: "Facial Treatment",
          category: "Skin Care",
          quantity_sold: 28,
          unit_price: 1200,
          total_revenue: 33600,
          profit_margin: 80,
          sale_date: "2024-01-14",
          customer_name: "Anjali Patel",
          staff_member: "Therapist B",
        },
      ]

      const mockStats: SalesStats = {
        total_sales: 156,
        total_revenue: 125000,
        total_profit: 95000,
        average_order_value: 801,
        top_selling_products: [
          { name: "Hair Cut & Style", quantity: 45, revenue: 36000 },
          { name: "Facial Treatment", quantity: 28, revenue: 33600 },
          { name: "Manicure", quantity: 32, revenue: 19200 },
        ],
      }

      setSalesData(mockSales)
      setStats(mockStats)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchSalesData()
  }, [dateRange, categoryFilter, customStartDate, customEndDate])

  if (loading || !stats) {
    return <PageLoader fullScreen label="Loading sales report..." />
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-6">
      {/* Header + Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/reports" className="shrink-0">
            <Button variant="outline" size="sm" className="gap-1.5 bg-white">
              <ArrowLeft className="w-4 h-4" />
              Back
            </Button>
          </Link>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight truncate">Sales Report</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Sales performance, profit &amp; top selling services/products
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ReportDateSelector
            dateRange={dateRange}
            onDateRangeChange={setDateRange}
            customStartDate={customStartDate}
            customEndDate={customEndDate}
            onCustomDateChange={(s, e) => {
              setCustomStartDate(s)
              setCustomEndDate(e)
            }}
          />
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-40 h-9 bg-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Categories</SelectItem>
              <SelectItem value="Hair Services">Hair Services</SelectItem>
              <SelectItem value="Skin Care">Skin Care</SelectItem>
              <SelectItem value="Nail Care">Nail Care</SelectItem>
            </SelectContent>
          </Select>
          <Button size="sm" className="h-9 gap-1.5" onClick={() => downloadCSV(salesData, "sales-report.csv")}>
            <Download className="w-4 h-4" />
            Export
          </Button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Sales</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">{stats.total_sales}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Transactions</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
              <ShoppingCart className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Revenue</p>
              <p className="text-2xl font-bold tracking-tight text-emerald-600 mt-0.5">
                ₹{stats.total_revenue.toLocaleString("en-IN")}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Gross revenue</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <IndianRupee className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Profit</p>
              <p className="text-2xl font-bold tracking-tight text-purple-600 mt-0.5">
                ₹{stats.total_profit.toLocaleString("en-IN")}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Net profit</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
              <TrendingUp className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Avg Order Value</p>
              <p className="text-2xl font-bold tracking-tight text-blue-600 mt-0.5">
                ₹{stats.average_order_value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Per transaction</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Package className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

          {/* Top Selling Products */}
          <Card className="py-0 gap-0 shadow-sm">
            <CardHeader className="px-5 py-3.5 border-b">
              <CardTitle>Top Selling Products</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {stats.top_selling_products.map((product, index) => (
                  <div key={index} className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center text-blue-600 font-semibold">
                        {index + 1}
                      </div>
                      <div>
                        <div className="font-medium">{product.name}</div>
                        <div className="text-sm text-gray-600">{product.quantity} units sold</div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-semibold">₹{product.revenue.toLocaleString()}</div>
                      <div className="text-sm text-gray-600">Revenue</div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Sales Table */}
          <Card className="py-0 gap-0 shadow-sm">
            <CardHeader className="px-5 py-3.5 border-b">
              <CardTitle>Sales Details</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b">
                    <tr>
                      <th className="text-left p-3 font-medium">Product</th>
                      <th className="text-left p-3 font-medium">Category</th>
                      <th className="text-center p-3 font-medium">Quantity</th>
                      <th className="text-center p-3 font-medium">Unit Price</th>
                      <th className="text-center p-3 font-medium">Revenue</th>
                      <th className="text-center p-3 font-medium">Profit %</th>
                      <th className="text-left p-3 font-medium">Customer</th>
                      <th className="text-left p-3 font-medium">Staff</th>
                      <th className="text-left p-3 font-medium">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {salesData.map((sale) => (
                      <tr key={sale.id} className="hover:bg-gray-50">
                        <td className="p-3 font-medium">{sale.product_name}</td>
                        <td className="p-3">{sale.category}</td>
                        <td className="p-3 text-center">{sale.quantity_sold}</td>
                        <td className="p-3 text-center">₹{sale.unit_price}</td>
                        <td className="p-3 text-center font-medium">₹{(sale.total_revenue || 0).toLocaleString()}</td>
                        <td className="p-3 text-center">
                          <span className="px-2 py-1 bg-green-100 text-green-800 rounded-full text-xs font-medium">
                            {sale.profit_margin}%
                          </span>
                        </td>
                        <td className="p-3">{sale.customer_name}</td>
                        <td className="p-3">{sale.staff_member}</td>
                        <td className="p-3">{new Date(sale.sale_date).toLocaleDateString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
    </div>
  )
}
