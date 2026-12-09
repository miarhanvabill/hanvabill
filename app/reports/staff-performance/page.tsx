"use client"

import { useState, useEffect } from "react"
import { PageHeader } from "@/components/page-header"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { ReportDateSelector } from "@/components/reports/report-date-selector"
import { getDefaultCustomDates, parseReportDates } from "@/lib/report-dates"
import { downloadCSV } from "@/lib/utils"
import { Download, ArrowLeft, Star, Users, IndianRupee, Calendar } from "lucide-react"
import Link from "next/link"

interface StaffPerformanceData {
  id: number
  name: string
  role: string
  bookings_count: number
  direct_bookings_count?: number
  direct_revenue?: number
  split_revenue?: number
  total_revenue: number
  avg_rating: number | null
  review_count?: number
  attendance_rate: number | null
  attendance_logs_count?: number
  customer_satisfaction?: number | null
  services_completed: number
  avg_service_time: number
  unique_customers?: number
}

// ── Split-revenue helpers ────────────────────────────────────────────────
function dateRangeToDates(range: string, customStart?: string, customEnd?: string): { startDate?: string; endDate?: string } {
  const { startIso, endIso } = parseReportDates(range, customStart, customEnd)
  return { startDate: startIso, endDate: endIso }
}

export default function StaffPerformancePage() {
  const [dateRange, setDateRange] = useState("Today")
  const defaultDates = getDefaultCustomDates()
  const [customStartDate, setCustomStartDate] = useState(defaultDates.startDate)
  const [customEndDate, setCustomEndDate] = useState(defaultDates.endDate)
  const [staffData, setStaffData] = useState<StaffPerformanceData[]>([])
  const [loading, setLoading] = useState(true)
  // Map of staff_id → revenue from splits
  const [splitRevenueMap, setSplitRevenueMap] = useState<Record<number, number>>({})
  const [splitsLoading, setSplitsLoading] = useState(true)

  const fetchStaffPerformance = async () => {
    setLoading(true)
    try {
      const { startDate, endDate } = dateRangeToDates(dateRange, customStartDate, customEndDate)
      const params = new URLSearchParams({ dateRange })
      if (startDate) params.set("startDate", startDate)
      if (endDate) params.set("endDate", endDate)

      const response = await fetch(`/api/reports/staff-performance?${params.toString()}`)
      if (response.ok) {
        const data = await response.json()
        setStaffData(data)
      }
    } catch (error) {
      console.error("Error fetching staff performance:", error)
    } finally {
      setLoading(false)
    }
  }

  const fetchSplitRevenue = async () => {
    setSplitsLoading(true)
    try {
      const { startDate, endDate } = dateRangeToDates(dateRange, customStartDate, customEndDate)
      const { getStaffCommissionSplits } = await import("@/app/actions/staff")
      const result = await getStaffCommissionSplits(startDate, endDate)
      if (result.success) {
        const map = result.data.reduce<Record<number, number>>((acc, row) => {
          acc[row.staff_id] = (acc[row.staff_id] ?? 0) + row.revenue_amount
          return acc
        }, {})
        setSplitRevenueMap(map)
      }
    } catch (err) {
      console.error("Error fetching split revenue:", err)
    } finally {
      setSplitsLoading(false)
    }
  }

  useEffect(() => {
    fetchStaffPerformance()
    fetchSplitRevenue()
    const interval = setInterval(() => {
      fetchStaffPerformance()
      fetchSplitRevenue()
    }, 60000) // Refresh every minute
    return () => clearInterval(interval)
  }, [dateRange, customStartDate, customEndDate])

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-900 mx-auto"></div>
          <p className="mt-2 text-gray-600">Loading staff performance...</p>
        </div>
      </div>
    )
  }

  const totalRevenue = staffData.reduce((sum, staff) => sum + staff.total_revenue, 0)
  const totalBookings = staffData.reduce((sum, staff) => sum + staff.bookings_count, 0)
  const totalSplitRevenue = Object.values(splitRevenueMap).reduce((a, b) => a + b, 0)

  // Average rating calculated strictly across staff who have received reviews
  const ratedStaff = staffData.filter((s) => s.avg_rating !== null && s.avg_rating > 0)
  const overallAvgRating = ratedStaff.length > 0
    ? (ratedStaff.reduce((sum, s) => sum + (s.avg_rating || 0), 0) / ratedStaff.length).toFixed(1)
    : "5.0"

  const handleExportCSV = () => {
    const exportData = staffData.map((staff) => {
      const splitRev = splitRevenueMap[staff.id] ?? staff.split_revenue ?? 0
      const directRev = staff.direct_revenue ?? (staff.total_revenue - splitRev)
      return {
        "Staff Name": staff.name,
        "Role": staff.role ? staff.role.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "Stylist",
        "Bookings": staff.bookings_count,
        "Direct Revenue (₹)": directRev > 0 ? directRev : 0,
        "Multi-Staff Revenue (₹)": splitRev,
        "Total Revenue (₹)": staff.total_revenue,
        "Avg Rating": staff.avg_rating !== null ? `${staff.avg_rating.toFixed(1)} (${staff.review_count || 1} reviews)` : "Unrated",
        "Attendance": staff.attendance_rate !== null ? `${staff.attendance_rate}%` : "100% Present",
        "Services Completed": staff.services_completed,
        "Avg Service Time (mins)": staff.avg_service_time || 30,
      }
    })
    downloadCSV(exportData, "staff-performance-report.csv")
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
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight truncate">Staff Performance Report</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Bookings, revenue, ratings &amp; multi-staff split analysis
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
          <Button size="sm" className="h-9 gap-1.5" onClick={handleExportCSV}>
            <Download className="w-4 h-4" />
            Download
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Active Staff</p>
              <p className="text-2xl font-bold tracking-tight text-blue-600 mt-0.5">{staffData.length}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Users className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Revenue</p>
              <p className="text-2xl font-bold tracking-tight text-emerald-600 mt-0.5">
                ₹{totalRevenue.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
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
              <p className="text-xs font-medium text-muted-foreground">Total Bookings</p>
              <p className="text-2xl font-bold tracking-tight text-purple-600 mt-0.5">{totalBookings}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
              <Calendar className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Avg Rating</p>
              <p className="text-2xl font-bold tracking-tight text-amber-500 mt-0.5">{overallAvgRating}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-500 flex items-center justify-center shrink-0">
              <Star className="h-5 w-5 fill-amber-500" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Multi-Staff Split Revenue Banner */}
      <Card className="py-0 gap-0 border-violet-200 bg-violet-50/50 shadow-sm">
        <CardContent className="p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-violet-100 flex items-center justify-center shrink-0">
              <Users className="h-4 w-4 text-violet-600" />
            </div>
            <div>
              <p className="text-xs font-medium text-violet-700">Revenue from Multi-Staff Services</p>
              <p className="text-[11px] text-violet-600">
                Across {Object.keys(splitRevenueMap).length} staff member{Object.keys(splitRevenueMap).length !== 1 ? "s" : ""} for selected period
              </p>
            </div>
          </div>
          <div className="text-xl font-bold text-violet-900 tabular-nums">
            {splitsLoading ? (
              <span className="text-xs text-muted-foreground">Loading…</span>
            ) : (
              `₹${totalSplitRevenue.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            )}
          </div>
        </CardContent>
      </Card>

      {/* Staff Performance Table */}
      <Card className="py-0 gap-0 shadow-sm">
        <CardHeader className="px-5 py-3.5 border-b">
          <CardTitle className="text-base font-semibold">Staff Performance Details</CardTitle>
        </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b">
                    <tr>
                      <th className="text-left p-3 font-medium text-gray-700">Staff Name</th>
                      <th className="text-left p-3 font-medium text-gray-700">Role</th>
                      <th className="text-center p-3 font-medium text-gray-700">Bookings</th>
                      <th className="text-center p-3 font-medium text-gray-700">Direct Rev.</th>
                      <th className="text-center p-3 font-medium text-gray-700">Multi-Staff Rev.</th>
                      <th className="text-center p-3 font-medium text-gray-700">Total Revenue</th>
                      <th className="text-center p-3 font-medium text-gray-700">Avg Rating</th>
                      <th className="text-center p-3 font-medium text-gray-700">Attendance</th>
                      <th className="text-center p-3 font-medium text-gray-700">Services</th>
                      <th className="text-center p-3 font-medium text-gray-700">Avg Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {staffData.map((staff) => {
                      const splitRev = splitRevenueMap[staff.id] ?? staff.split_revenue ?? 0
                      const directRev = staff.direct_revenue ?? (staff.total_revenue > splitRev ? staff.total_revenue - splitRev : 0)
                      const roleDisplay = staff.role 
                        ? staff.role.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) 
                        : "Stylist"

                      return (
                        <tr key={staff.id} className="hover:bg-gray-50">
                          <td className="p-3 font-medium text-gray-900">{staff.name}</td>
                          <td className="p-3 text-gray-600">{roleDisplay}</td>
                          <td className="p-3 text-center">{staff.bookings_count}</td>
                          <td className="p-3 text-center text-gray-700">
                            {directRev > 0 ? `₹${directRev.toLocaleString("en-IN", { minimumFractionDigits: 1, maximumFractionDigits: 2 })}` : "—"}
                          </td>
                          <td className="p-3 text-center">
                            {splitsLoading ? (
                              <span className="text-xs text-muted-foreground">…</span>
                            ) : splitRev > 0 ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-violet-100 text-violet-800 border border-violet-200">
                                ₹{splitRev.toFixed(2)}
                              </span>
                            ) : (
                              <span className="text-gray-400 text-xs">—</span>
                            )}
                          </td>
                          <td className="p-3 text-center font-semibold text-gray-900">
                            ₹{staff.total_revenue.toLocaleString("en-IN", { minimumFractionDigits: 1, maximumFractionDigits: 2 })}
                          </td>
                          <td className="p-3 text-center">
                            {staff.avg_rating !== null && staff.avg_rating > 0 ? (
                              <div className="flex items-center justify-center gap-1">
                                <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                                <span className="font-medium text-gray-900">{staff.avg_rating.toFixed(1)}</span>
                                {(staff.review_count ?? 0) > 0 && (
                                  <span className="text-xs text-muted-foreground">({staff.review_count})</span>
                                )}
                              </div>
                            ) : (
                              <span className="text-gray-400 text-xs font-normal">—</span>
                            )}
                          </td>
                          <td className="p-3 text-center">
                            {staff.attendance_rate !== null ? (
                              <span
                                className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                                  staff.attendance_rate >= 90
                                    ? "bg-emerald-100 text-emerald-800"
                                    : staff.attendance_rate >= 75
                                      ? "bg-amber-100 text-amber-800"
                                      : "bg-rose-100 text-rose-800"
                                }`}
                              >
                                {staff.attendance_rate}%
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                                100% Present
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-center">{staff.services_completed}</td>
                          <td className="p-3 text-center text-gray-600">
                            {staff.avg_service_time > 0 ? `${staff.avg_service_time}m` : "—"}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
    </div>
  )
}
