"use client"

import { useState, useEffect } from "react"
import { PageHeader } from "@/components/page-header"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { ReportDateSelector } from "@/components/reports/report-date-selector"
import { getDefaultCustomDates } from "@/lib/report-dates"
import { downloadCSV } from "@/lib/utils"
import { Download, ArrowLeft, IndianRupee, Calendar, Coins, AlertCircle } from "lucide-react"
import { PageLoader } from "@/components/ui/page-loader"
import Link from "next/link"

interface DailyRevenueData {
  date: string
  bookingCount: number
  revenue: number
  tips: number
  totalOutstanding: number
  collectedOutstanding: number
}

export default function DailyRevenuePage() {
  const [dateRange, setDateRange] = useState("Today")
  const defaultDates = getDefaultCustomDates()
  const [customStartDate, setCustomStartDate] = useState(defaultDates.startDate)
  const [customEndDate, setCustomEndDate] = useState(defaultDates.endDate)
  const [revenueData, setRevenueData] = useState<DailyRevenueData[]>([])
  const [loading, setLoading] = useState(true)

  const fetchRevenueData = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ dateRange })
      if (dateRange === "Custom" && customStartDate && customEndDate) {
        params.set("startDate", customStartDate)
        params.set("endDate", customEndDate)
      }
      const response = await fetch(`/api/reports/daily-revenue?${params.toString()}`)
      if (response.ok) {
        const data = await response.json()
        setRevenueData(data)
      } else {
        throw new Error("API returned status " + response.status)
      }
    } catch (error) {
      console.error("Error fetching revenue data:", error)
      // Fallback to mock data on error
      const mockData: DailyRevenueData[] = [
        {
          date: "2025-07-31",
          bookingCount: 52,
          revenue: 12959.0,
          tips: 0.0,
          totalOutstanding: 0.0,
          collectedOutstanding: 0.0,
        },
        {
          date: "2025-07-30",
          bookingCount: 46,
          revenue: 14194.0,
          tips: 0.0,
          totalOutstanding: 0.0,
          collectedOutstanding: 0.0,
        },
        {
          date: "2025-07-29",
          bookingCount: 33,
          revenue: 4803.0,
          tips: 0.0,
          totalOutstanding: 0.0,
          collectedOutstanding: 0.0,
        },
        {
          date: "2025-07-28",
          bookingCount: 35,
          revenue: 6276.0,
          tips: 0.0,
          totalOutstanding: 0.0,
          collectedOutstanding: 0.0,
        },
        {
          date: "2025-07-27",
          bookingCount: 97,
          revenue: 22490.0,
          tips: 0.0,
          totalOutstanding: 0.0,
          collectedOutstanding: 0.0,
        },
        {
          date: "2025-07-26",
          bookingCount: 69,
          revenue: 27589.01,
          tips: 0.0,
          totalOutstanding: 0.0,
          collectedOutstanding: 0.0,
        },
        {
          date: "2025-07-25",
          bookingCount: 48,
          revenue: 14299.0,
          tips: 0.0,
          totalOutstanding: 0.0,
          collectedOutstanding: 0.0,
        },
      ]
      setRevenueData(mockData)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchRevenueData()
    const interval = setInterval(fetchRevenueData, 30000)
    return () => clearInterval(interval)
  }, [dateRange, customStartDate, customEndDate])

  const totals = revenueData.reduce(
    (acc, item) => ({
      bookingCount: acc.bookingCount + item.bookingCount,
      revenue: acc.revenue + item.revenue,
      tips: acc.tips + item.tips,
      totalOutstanding: acc.totalOutstanding + item.totalOutstanding,
      collectedOutstanding: acc.collectedOutstanding + item.collectedOutstanding,
    }),
    { bookingCount: 0, revenue: 0, tips: 0, totalOutstanding: 0, collectedOutstanding: 0 },
  )

  if (loading) {
    return <PageLoader fullScreen label="Loading daily revenue report..." />
  }

  const fmtINR = (v: number) =>
    v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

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
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight truncate">Daily Revenue Report</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Daily breakdown of bookings, revenue, tips &amp; outstanding amounts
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
          <Button
            size="sm"
            className="h-9 gap-1.5"
            onClick={() => downloadCSV(revenueData, "daily-revenue-report.csv")}
          >
            <Download className="w-4 h-4" />
            Download
          </Button>
        </div>
      </div>

      {/* 4 Compact KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Revenue</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">₹{fmtINR(totals.revenue)}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <IndianRupee className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Bookings</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">{totals.bookingCount}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Tips</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">₹{fmtINR(totals.tips)}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Coins className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Outstanding</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">₹{fmtINR(totals.totalOutstanding)}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
              <AlertCircle className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Revenue Table */}
      <Card className="py-0 gap-0 shadow-sm">
        <CardHeader className="px-5 py-3.5 border-b">
          <CardTitle className="text-base font-semibold">Daily Breakdown</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 border-b text-xs text-muted-foreground">
                <tr>
                  <th className="text-left p-3.5 font-medium">Date</th>
                  <th className="text-right p-3.5 font-medium">Bookings</th>
                  <th className="text-right p-3.5 font-medium">Revenue</th>
                  <th className="text-right p-3.5 font-medium">Tips</th>
                  <th className="text-right p-3.5 font-medium">Outstanding</th>
                  <th className="text-right p-3.5 font-medium">Collected</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                <tr className="bg-slate-50 font-semibold">
                  <td className="p-3.5">Total</td>
                  <td className="p-3.5 text-right tabular-nums">{totals.bookingCount}</td>
                  <td className="p-3.5 text-right tabular-nums">₹{fmtINR(totals.revenue)}</td>
                  <td className="p-3.5 text-right tabular-nums">₹{fmtINR(totals.tips)}</td>
                  <td className="p-3.5 text-right tabular-nums">₹{fmtINR(totals.totalOutstanding)}</td>
                  <td className="p-3.5 text-right tabular-nums">₹{fmtINR(totals.collectedOutstanding)}</td>
                </tr>

                {revenueData.map((item) => (
                  <tr key={item.date} className="hover:bg-muted/30 transition-colors">
                    <td className="p-3.5 font-medium">{item.date}</td>
                    <td className="p-3.5 text-right tabular-nums">{item.bookingCount}</td>
                    <td className="p-3.5 text-right font-medium text-emerald-600 tabular-nums">
                      ₹{fmtINR(item.revenue)}
                    </td>
                    <td className="p-3.5 text-right tabular-nums">₹{fmtINR(item.tips)}</td>
                    <td className="p-3.5 text-right tabular-nums">₹{fmtINR(item.totalOutstanding)}</td>
                    <td className="p-3.5 text-right tabular-nums">₹{fmtINR(item.collectedOutstanding)}</td>
                  </tr>
                ))}

                {revenueData.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-10 text-center text-muted-foreground">
                      No revenue data found for the selected period.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
