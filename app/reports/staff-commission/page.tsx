"use client"

import { useState, useEffect } from "react"
import { PageHeader } from "@/components/page-header"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { ReportDateSelector } from "@/components/reports/report-date-selector"
import { getDefaultCustomDates, parseReportDates } from "@/lib/report-dates"
import { downloadCSV } from "@/lib/utils"
import { Download, ArrowLeft, DollarSign, Wallet, Activity } from "lucide-react"
import Link from "next/link"
import { toast } from "sonner"

interface StaffCommission {
  id: number
  name: string
  role: string
  bookings_count: number
  total_revenue: number
  commission_type: string
  base_rate: number
  commission_earned: number
}

interface Summary {
  totalRevenue: number
  totalCommission: number
}

// ── Multi-Staff Split types ────────────────────────────────────────────────
interface SplitRow {
  staff_id: number
  staff_name: string
  service_name: string
  split_percentage: number
  revenue_amount: number
  invoice_id: number
  created_at: string
}

const formatINR = (val: number) => val.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function dateRangeToISO(range: string, customStart?: string, customEnd?: string): { startDate?: string; endDate?: string } {
  const { startIso, endIso } = parseReportDates(range, customStart, customEnd)
  return { startDate: startIso, endDate: endIso }
}

// ── Multi-Staff Split History component ───────────────────────────────────
function MultiStaffSplitHistory({ dateRange, customStartDate, customEndDate }: { dateRange: string; customStartDate?: string; customEndDate?: string }) {
  const [splits, setSplits] = useState<SplitRow[]>([])
  const [splitsLoading, setSplitsLoading] = useState(true)

  useEffect(() => {
    const load = async () => {
      setSplitsLoading(true)
      try {
        const { startDate, endDate } = dateRangeToISO(dateRange, customStartDate, customEndDate)
        const { getStaffCommissionSplits } = await import("@/app/actions/staff")
        const result = await getStaffCommissionSplits(startDate, endDate)
        if (result.success) setSplits(result.data)
      } catch (err) {
        console.error("Failed to load split history:", err)
      } finally {
        setSplitsLoading(false)
      }
    }
    load()
  }, [dateRange, customStartDate, customEndDate])

  // Aggregate per-staff totals from split rows
  const staffSummary = splits.reduce<Record<number, { name: string; total: number }>>(
    (acc, row) => {
      if (!acc[row.staff_id]) acc[row.staff_id] = { name: row.staff_name, total: 0 }
      acc[row.staff_id].total += row.revenue_amount
      return acc
    },
    {}
  )

  const handleExportSplits = () => {
    const csvData = [
      ["Staff", "Service", "Split %", "Revenue Amount", "Invoice ID", "Date"],
      ...splits.map((s) => [
        s.staff_name,
        s.service_name,
        `${s.split_percentage}%`,
        `₹${s.revenue_amount.toFixed(2)}`,
        String(s.invoice_id),
        new Date(s.created_at).toLocaleDateString("en-IN"),
      ]),
    ]
    downloadCSV(csvData, `multi_staff_splits_${dateRange.replace(/\s+/g, "_").toLowerCase()}.csv`)
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between">
        <div>
          <CardTitle className="text-base font-semibold">Multi-Staff Split History</CardTitle>
          <p className="text-xs text-muted-foreground mt-1">
            Revenue from services handled by multiple staff members
          </p>
        </div>
        {splits.length > 0 && (
          <Button size="sm" variant="outline" onClick={handleExportSplits}>
            <Download className="mr-2 h-3 w-3" /> Export
          </Button>
        )}
      </CardHeader>

      <CardContent className="space-y-6">
        {splitsLoading ? (
          <div className="flex justify-center items-center py-10">
            <div className="animate-spin rounded-full h-7 w-7 border-b-2 border-primary" />
          </div>
        ) : splits.length === 0 ? (
          <div className="text-center py-10 text-muted-foreground text-sm">
            No multi-staff split transactions found for this period.
          </div>
        ) : (
          <>
            {/* Per-staff revenue summary chips */}
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-3">
                Revenue by Staff (from Splits)
              </p>
              <div className="flex flex-wrap gap-3">
                {Object.entries(staffSummary).map(([id, { name, total }]) => (
                  <div
                    key={id}
                    className="flex items-center gap-3 px-4 py-3 rounded-lg border bg-slate-50"
                  >
                    <div className="h-8 w-8 rounded-full bg-violet-100 flex items-center justify-center text-violet-700 font-bold text-sm">
                      {name.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div className="text-sm font-medium text-slate-900">{name}</div>
                      <div className="text-sm font-bold text-violet-700">₹{total.toFixed(2)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Split transactions table */}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="pb-3 font-medium">Staff</th>
                    <th className="pb-3 font-medium">Service</th>
                    <th className="pb-3 font-medium text-center">Split %</th>
                    <th className="pb-3 font-medium text-right">Revenue</th>
                    <th className="pb-3 font-medium text-center">Invoice</th>
                    <th className="pb-3 font-medium text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {splits.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      <td className="py-3 font-medium text-slate-900">{row.staff_name}</td>
                      <td className="py-3 text-slate-600">{row.service_name}</td>
                      <td className="py-3 text-center">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-violet-100 text-violet-800">
                          {row.split_percentage}%
                        </span>
                      </td>
                      <td className="py-3 text-right font-semibold text-slate-900">
                        ₹{row.revenue_amount.toFixed(2)}
                      </td>
                      <td className="py-3 text-center text-slate-500">#{row.invoice_id}</td>
                      <td className="py-3 text-right text-slate-500 text-xs">
                        {new Date(row.created_at).toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────
export default function StaffCommissionPage() {
  const [dateRange, setDateRange] = useState("Today")
  const defaultDates = getDefaultCustomDates()
  const [customStartDate, setCustomStartDate] = useState(defaultDates.startDate)
  const [customEndDate, setCustomEndDate] = useState(defaultDates.endDate)
  const [data, setData] = useState<StaffCommission[]>([])
  const [summary, setSummary] = useState<Summary>({ totalRevenue: 0, totalCommission: 0 })
  const [loading, setLoading] = useState(true)

  const fetchCommissions = async () => {
    try {
      setLoading(true)
      const params = new URLSearchParams({ range: dateRange })
      if (dateRange === "Custom" && customStartDate && customEndDate) {
        params.set("startDate", customStartDate)
        params.set("endDate", customEndDate)
      }
      const res = await fetch(`/api/reports/staff-commission?${params.toString()}`)
      if (!res.ok) throw new Error("Failed to fetch data")
      const result = await res.json()
      setData(result.staffCommissions)
      setSummary(result.summary)
    } catch (error) {
      console.error(error)
      toast.error("Failed to load commission report")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchCommissions()
  }, [dateRange, customStartDate, customEndDate])

  const handleExport = () => {
    const csvData = [
      ["Staff Member", "Role", "Services Handled", "Total Sales", "Commission Structure", "Commission Earned"],
      ...data.map((s) => [
        s.name,
        s.role,
        s.bookings_count.toString(),
        `₹${s.total_revenue.toFixed(2)}`,
        s.commission_type === "percentage" ? `${s.base_rate}%` : s.commission_type === "fixed" ? `₹${s.base_rate} fixed` : "None",
        `₹${s.commission_earned.toFixed(2)}`,
      ]),
    ]
    downloadCSV(csvData, `staff_commission_${dateRange.replace(/\s+/g, "_").toLowerCase()}.csv`)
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
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight truncate">Staff Commissions</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Track commissions earned by staff based on sales &amp; commission profiles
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
            onClick={handleExport}
            className="h-9 gap-1.5"
            disabled={loading || data.length === 0}
          >
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Sales Revenue</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">₹{formatINR(summary.totalRevenue)}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Generated by staff</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
              <Activity className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Commissions Paid</p>
              <p className="text-2xl font-bold tracking-tight text-blue-600 mt-0.5">
                ₹{formatINR(summary.totalCommission)}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Owed to staff</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Wallet className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Avg. Commission Rate</p>
              <p className="text-2xl font-bold tracking-tight text-emerald-600 mt-0.5">
                {summary.totalRevenue > 0 ? ((summary.totalCommission / summary.totalRevenue) * 100).toFixed(1) : "0.0"}%
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Blended rate</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <DollarSign className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="py-0 gap-0 shadow-sm">
        <CardHeader className="px-5 py-3.5 border-b">
          <CardTitle className="text-base font-semibold">Commission Breakdown</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex justify-center items-center py-12">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
            </div>
          ) : data.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              No commission data found for the selected period.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="pb-3 font-medium">Staff Member</th>
                    <th className="pb-3 font-medium">Services Handled</th>
                    <th className="pb-3 font-medium">Total Sales</th>
                    <th className="pb-3 font-medium">Commission Profile</th>
                    <th className="pb-3 font-medium text-right">Commission Earned</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.map((staff) => (
                    <tr key={staff.id} className="hover:bg-slate-50">
                      <td className="py-4">
                        <div className="font-medium text-slate-900">{staff.name}</div>
                        <div className="text-xs text-slate-500">{staff.role}</div>
                      </td>
                      <td className="py-4">{staff.bookings_count}</td>
                      <td className="py-4 font-medium">₹{formatINR(staff.total_revenue)}</td>
                      <td className="py-4">
                        {staff.commission_type === "percentage" ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                            {staff.base_rate}% of sales
                          </span>
                        ) : staff.commission_type === "fixed" ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-800">
                            ₹{staff.base_rate} per service
                          </span>
                        ) : (
                          <span className="text-slate-400">No Profile</span>
                        )}
                      </td>
                      <td className="py-4 text-right font-bold text-slate-900">
                        ₹{formatINR(staff.commission_earned)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Multi-Staff Split History ──────────────────────────────────────── */}
      <MultiStaffSplitHistory dateRange={dateRange} customStartDate={customStartDate} customEndDate={customEndDate} />
    </div>
  )
}
