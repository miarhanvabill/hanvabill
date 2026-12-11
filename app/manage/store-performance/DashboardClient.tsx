"use client"

import React, { useState } from "react"
import Link from "next/link"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { IndianRupee, Users, ShoppingBag, TrendingUp, RefreshCw, ArrowLeft, Download, BarChart3 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ReportDateSelector } from "@/components/reports/report-date-selector"
import { parseReportDates, getDefaultCustomDates } from "@/lib/report-dates"
import { getStorePerformanceData } from "@/app/actions/store-performance"
import { formatCurrency } from "@/lib/currency"
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
  BarChart,
  Bar,
} from "recharts"

const COLORS = ["#4f46e5", "#10b981", "#f59e0b", "#ec4899"]

export default function DashboardClient({ initialData }: { initialData: any }) {
  const [data, setData] = useState(initialData)
  const [dateRange, setDateRange] = useState("Last 30 Days")
  const defaultCustom = getDefaultCustomDates()
  const [customStartDate, setCustomStartDate] = useState(defaultCustom.startDate)
  const [customEndDate, setCustomEndDate] = useState(defaultCustom.endDate)
  const [loading, setLoading] = useState(false)

  const handleFetch = async (range: string, start?: string, end?: string) => {
    const s = start !== undefined ? start : customStartDate
    const e = end !== undefined ? end : customEndDate
    const { startIso, endIso } = parseReportDates(range, s, e)

    setLoading(true)
    try {
      const res = await getStorePerformanceData({ startDate: startIso, endDate: endIso })
      if (res.success && res.data) {
        setData(res.data)
      }
    } catch (err) {
      console.error("Failed to fetch store performance data:", err)
    } finally {
      setLoading(false)
    }
  }

  const handleDateRangeChange = (newRange: string) => {
    setDateRange(newRange)
    handleFetch(newRange)
  }

  const handleCustomDateChange = (start: string, end: string) => {
    setCustomStartDate(start)
    setCustomEndDate(end)
    handleFetch("Custom", start, end)
  }

  const kpis = data?.kpis || {
    revenue: 0,
    totalVisits: 0,
    avgCustomerRevenue: 0,
    totalUniqueCustomers: 0,
    revenueGrowth: "0% vs Previous Period",
    visitsGrowth: "0% vs Previous Period",
    avgRevenueGrowth: "0% vs Previous Period",
    customersGrowth: "0% vs Previous Period",
  }
  const dailyStats = data?.dailyStats || []
  const categoryDistribution = data?.categoryDistribution || []
  const leaderboards = data?.leaderboards || {
    topServices: [],
    topCustomers: [],
    topStaff: [],
    topProducts: [],
    topPackages: [],
  }
  const quarterlyResults = data?.quarterlyResults || []

  const exportCsv = () => {
    const headers = ["Date", "Revenue", "Bookings"]
    const rows = dailyStats.map((d: any) => [d.date, d.revenue, d.bookings])
    const csv = [headers.join(","), ...rows.map((r: any) => r.join(","))].join("\n")
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `store-performance-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const growthColor = (text: string) =>
    text.startsWith("-") ? "text-rose-600" : text.startsWith("+") ? "text-emerald-600" : "text-muted-foreground"

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Unified Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/manage">
            <Button variant="outline" size="sm" className="h-9 gap-1.5">
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Store Performance</h1>
            <p className="text-sm text-muted-foreground">Comprehensive analytics, revenue trends, and leaderboards</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ReportDateSelector
            dateRange={dateRange}
            onDateRangeChange={handleDateRangeChange}
            customStartDate={customStartDate}
            customEndDate={customEndDate}
            onCustomDateChange={handleCustomDateChange}
          />
          <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={exportCsv}>
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => handleFetch(dateRange)}
            disabled={loading}
            title="Refresh Performance Data"
            className="h-9 gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      <div className={`space-y-6 transition-opacity duration-200 ${loading ? "opacity-60 pointer-events-none" : "opacity-100"}`}>
        {/* 4 Neumorphic KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card variant="neumorphic">
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Total Revenue</p>
                <p className="text-2xl font-bold tracking-tight mt-0.5">{formatCurrency(kpis.revenue)}</p>
                <p className={`text-[11px] font-medium mt-0.5 ${growthColor(kpis.revenueGrowth)}`}>
                  {kpis.revenueGrowth}
                </p>
              </div>
              <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <IndianRupee className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card variant="neumorphic">
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Total Visits</p>
                <p className="text-2xl font-bold tracking-tight mt-0.5">{kpis.totalVisits}</p>
                <p className={`text-[11px] font-medium mt-0.5 ${growthColor(kpis.visitsGrowth)}`}>
                  {kpis.visitsGrowth}
                </p>
              </div>
              <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <Users className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card variant="neumorphic">
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Avg Customer Revenue</p>
                <p className="text-2xl font-bold tracking-tight mt-0.5">
                  {formatCurrency(Math.round(kpis.avgCustomerRevenue))}
                </p>
                <p className={`text-[11px] font-medium mt-0.5 ${growthColor(kpis.avgRevenueGrowth)}`}>
                  {kpis.avgRevenueGrowth}
                </p>
              </div>
              <div className="h-10 w-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                <TrendingUp className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card variant="neumorphic">
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Unique Customers</p>
                <p className="text-2xl font-bold tracking-tight mt-0.5">{kpis.totalUniqueCustomers}</p>
                <p className={`text-[11px] font-medium mt-0.5 ${growthColor(kpis.customersGrowth)}`}>
                  {kpis.customersGrowth}
                </p>
              </div>
              <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <ShoppingBag className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Charts Row */}
        <div className="grid grid-cols-1 lg:grid-cols-7 gap-4">
          <Card className="lg:col-span-4 py-0 gap-0 shadow-sm">
            <CardHeader className="px-5 py-4 border-b">
              <CardTitle className="text-base font-semibold">Growth Chart (Daily Revenue)</CardTitle>
            </CardHeader>
            <CardContent className="p-4 pl-2">
              <div className="h-[280px]">
                {dailyStats.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={dailyStats} margin={{ top: 5, right: 24, left: 10, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <RechartsTooltip formatter={(v: any) => formatCurrency(Number(v) || 0)} />
                      <Line type="monotone" dataKey="revenue" stroke="#4f46e5" strokeWidth={2.5} activeDot={{ r: 6 }} />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-muted-foreground text-xs">
                    <BarChart3 className="h-8 w-8 mb-2 opacity-40" />
                    No revenue data for this period
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-3 py-0 gap-0 shadow-sm">
            <CardHeader className="px-5 py-4 border-b">
              <CardTitle className="text-base font-semibold">Category Wise Revenue</CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              <div className="h-[280px]">
                {categoryDistribution.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryDistribution}
                        cx="50%"
                        cy="50%"
                        innerRadius={58}
                        outerRadius={82}
                        paddingAngle={4}
                        dataKey="value"
                      >
                        {categoryDistribution.map((_: any, index: number) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <RechartsTooltip formatter={(v: any) => formatCurrency(Number(v) || 0)} />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-muted-foreground text-xs">
                    No category revenue recorded
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Daily Bookings & Quarterly Results */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="py-0 gap-0 shadow-sm">
            <CardHeader className="px-5 py-4 border-b">
              <CardTitle className="text-base font-semibold">Booking Count (Daily)</CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              <div className="h-[240px]">
                {dailyStats.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={dailyStats} margin={{ top: 5, right: 24, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                      <RechartsTooltip />
                      <Line type="monotone" dataKey="bookings" stroke="#10b981" strokeWidth={2.5} activeDot={{ r: 6 }} />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-muted-foreground text-xs">
                    No bookings recorded for this period
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="py-0 gap-0 shadow-sm">
            <CardHeader className="px-5 py-4 border-b">
              <CardTitle className="text-base font-semibold">Quarterly Results (This Year)</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50/70">
                    <TableHead>Quarter</TableHead>
                    <TableHead className="text-right">Revenue</TableHead>
                    <TableHead className="text-right">Expenses</TableHead>
                    <TableHead className="text-right">Net Profit</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {quarterlyResults.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center py-8 text-xs text-muted-foreground">
                        No quarterly data available yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    quarterlyResults.map((row: any) => (
                      <TableRow key={row.quarter}>
                        <TableCell className="font-medium">{row.quarter}</TableCell>
                        <TableCell className="text-right">{formatCurrency(row.revenue)}</TableCell>
                        <TableCell className="text-right text-rose-600">{formatCurrency(row.expenses)}</TableCell>
                        <TableCell className="text-right font-semibold text-emerald-600">
                          {formatCurrency(row.profit)}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>

        {/* Leaderboards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Object.entries(leaderboards).map(([key, rows]: [string, any]) => (
            <Card key={key} className="py-0 gap-0 shadow-sm">
              <CardHeader className="px-5 py-3.5 border-b">
                <CardTitle className="text-sm font-semibold capitalize">
                  {key.replace(/([A-Z])/g, " $1").trim()}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4">
                <div className="h-[220px]">
                  {Array.isArray(rows) && rows.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={rows} layout="vertical" margin={{ top: 5, right: 20, left: 20, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis type="number" tick={{ fontSize: 11 }} />
                        <YAxis dataKey="name" type="category" width={90} tick={{ fontSize: 11 }} />
                        <RechartsTooltip formatter={(v: any) => formatCurrency(Number(v) || 0)} />
                        <Bar dataKey="revenue" fill="#4f46e5" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                      No data for this period
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  )
}
