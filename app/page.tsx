// app/page.tsx
import { Suspense } from "react"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Calendar,
  IndianRupee,
  TrendingUp,
  Clock,
  ShoppingBag,
  UserPlus,
  ArrowUpRight,
  Scissors,
  Users,
  Wallet,
} from "lucide-react"
import Link from "next/link"
import { getDashboardStats } from "@/app/actions/dashboard"
import { getBusinessSettings } from "@/app/actions/settings"
import { auth } from "@clerk/nextjs/server"

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount || 0)

function formatTime12h(timeStr?: string | null) {
  if (!timeStr) return ""
  const [hStr, mStr = "00"] = String(timeStr).split(":")
  const h = Number(hStr)
  if (Number.isNaN(h)) return String(timeStr).slice(0, 5)
  const ampm = h >= 12 ? "pm" : "am"
  const h12 = h % 12 || 12
  return `${h12}:${mStr.slice(0, 2)} ${ampm}`
}

const PAYMENT_BAR_COLORS: Record<string, string> = {
  UPI: "bg-indigo-500",
  CASH: "bg-emerald-500",
  CARD: "bg-blue-500",
  WALLET: "bg-purple-500",
  OTHER: "bg-slate-400",
}

async function DashboardStats() {
  const { orgId } = await auth()
  if (!orgId) return null

  const stats: any = await getDashboardStats()

  const safeStats = {
    today: {
      revenue: stats?.today?.revenue || 0,
      bookings: stats?.today?.bookings || 0,
      customers: stats?.today?.customers || 0,
      services: stats?.today?.services || 0,
    },
    thisMonth: {
      revenue: stats?.thisMonth?.revenue || 0,
      bookings: stats?.thisMonth?.bookings || 0,
      customers: stats?.thisMonth?.customers || 0,
      growth: stats?.thisMonth?.growth || 0,
    },
    recentBookings: stats?.recentBookings || [],
    topServices: stats?.topServices || [],
    dailyTrend: stats?.dailyTrend || [],
    paymentSplit: stats?.paymentSplit || [],
    topStaffToday: stats?.topStaffToday || [],
  }

  const avgTicketToday =
    safeStats.today.bookings > 0
      ? Math.round(safeStats.today.revenue / safeStats.today.bookings)
      : 0

  const sevenDayTotal = safeStats.dailyTrend.reduce((s: number, d: any) => s + (d.revenue || 0), 0)
  const maxDayRev = Math.max(1, ...safeStats.dailyTrend.map((d: any) => d.revenue || 0))
  const totalTodayPayments = safeStats.paymentSplit.reduce((s: number, p: any) => s + (p.amount || 0), 0)
  const maxServiceRev = Math.max(1, ...safeStats.topServices.map((s: any) => s.revenue || 0))

  return (
    <div className="space-y-5">
      {/* 4 Unified KPI Cards (Today + This Month context) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">Today&apos;s Revenue</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">
                {formatCurrency(safeStats.today.revenue)}
              </p>
              <p className="text-[11px] text-muted-foreground mt-1">
                This month:{" "}
                <span className="font-semibold text-foreground">
                  {formatCurrency(safeStats.thisMonth.revenue)}
                </span>
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <IndianRupee className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">Today&apos;s Bookings</p>
              <div className="flex items-baseline gap-2 mt-0.5">
                <p className="text-2xl font-bold tracking-tight">{safeStats.today.bookings}</p>
                <span className="text-[11px] text-emerald-600 font-medium">
                  {safeStats.today.services} completed
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-1">
                This month:{" "}
                <span className="font-semibold text-foreground">{safeStats.thisMonth.bookings}</span>
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Calendar className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">New Customers</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">{safeStats.today.customers}</p>
              <p className="text-[11px] text-muted-foreground mt-1">
                This month:{" "}
                <span className="font-semibold text-foreground">{safeStats.thisMonth.customers}</span>
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <UserPlus className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">Avg. Bill Today</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">{formatCurrency(avgTicketToday)}</p>
              <p className="text-[11px] text-muted-foreground mt-1">
                {safeStats.thisMonth.growth !== 0 ? (
                  <>
                    Monthly growth:{" "}
                    <span
                      className={
                        safeStats.thisMonth.growth > 0
                          ? "font-semibold text-emerald-600"
                          : "font-semibold text-red-600"
                      }
                    >
                      {safeStats.thisMonth.growth > 0 ? "+" : ""}
                      {safeStats.thisMonth.growth}%
                    </span>
                  </>
                ) : (
                  <>From {safeStats.today.bookings} bookings today</>
                )}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <TrendingUp className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Middle Row: 7-Day Revenue Trend + Today Register & Staff */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        {/* 7-Day Revenue Chart */}
        <Card className="lg:col-span-2 py-0 gap-0 shadow-sm flex flex-col">
          <CardHeader className="px-5 py-3.5 border-b flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base font-semibold">7-Day Revenue Trend</CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Last 7 days total:{" "}
                <span className="font-semibold text-foreground">{formatCurrency(sevenDayTotal)}</span>
              </p>
            </div>
            <Link
              href="/reports/daily-revenue"
              className="text-xs font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
            >
              View report <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="p-5 flex-1 flex flex-col justify-end">
            {safeStats.dailyTrend.length > 0 ? (
              <div className="grid grid-cols-7 gap-2 sm:gap-4 items-end h-44 pt-4">
                {safeStats.dailyTrend.map((day: any) => {
                  const pct = Math.max(6, Math.round(((day.revenue || 0) / maxDayRev) * 100))
                  return (
                    <div key={day.date} className="flex flex-col items-center h-full justify-end group">
                      <span className="text-[10px] font-medium text-muted-foreground mb-1 tabular-nums opacity-85 group-hover:opacity-100">
                        {day.revenue > 0 ? formatCurrency(day.revenue) : "₹0"}
                      </span>
                      <div className="w-full flex-1 flex items-end justify-center">
                        <div
                          className={`w-full max-w-[42px] rounded-t-lg transition-all ${
                            day.isToday
                              ? "bg-slate-900 shadow-sm"
                              : "bg-slate-200 group-hover:bg-slate-300"
                          }`}
                          style={{ height: `${pct}%` }}
                          title={`${day.date}: ${formatCurrency(day.revenue)} (${day.bookings} bookings)`}
                        />
                      </div>
                      <span
                        className={`text-[11px] mt-2 ${
                          day.isToday ? "font-bold text-slate-900" : "text-muted-foreground"
                        }`}
                      >
                        {day.isToday ? "Today" : day.label}
                      </span>
                      <span className="text-[10px] text-muted-foreground tabular-nums">
                        {day.bookings} bkg
                      </span>
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground text-center py-10">No revenue data for the last 7 days.</p>
            )}
          </CardContent>
        </Card>

        {/* Today's Register: Payment Split + Top Staff */}
        <Card className="py-0 gap-0 shadow-sm flex flex-col">
          <CardHeader className="px-5 py-3.5 border-b flex flex-row items-center justify-between">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Wallet className="h-4 w-4 text-muted-foreground" />
              Today&apos;s Register
            </CardTitle>
            <Link
              href="/reports/payment-source"
              className="text-xs font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
            >
              Details <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="p-5 space-y-5 flex-1">
            {/* Payment Split */}
            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-medium text-muted-foreground">Payment Methods</span>
                <span className="font-semibold text-foreground tabular-nums">
                  {formatCurrency(totalTodayPayments)}
                </span>
              </div>
              {safeStats.paymentSplit.length > 0 ? (
                <>
                  <div className="h-2.5 w-full rounded-full overflow-hidden bg-slate-100 flex">
                    {safeStats.paymentSplit.map((p: any) => {
                      const widthPct = totalTodayPayments > 0 ? (p.amount / totalTodayPayments) * 100 : 0
                      return (
                        <div
                          key={p.method}
                          className={PAYMENT_BAR_COLORS[p.method] || "bg-slate-400"}
                          style={{ width: `${widthPct}%` }}
                          title={`${p.method}: ${formatCurrency(p.amount)}`}
                        />
                      )
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 mt-3">
                    {safeStats.paymentSplit.map((p: any) => (
                      <div key={p.method} className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          <span
                            className={`h-2 w-2 rounded-full ${PAYMENT_BAR_COLORS[p.method] || "bg-slate-400"}`}
                          />
                          {p.method}
                        </span>
                        <span className="font-semibold tabular-nums">{formatCurrency(p.amount)}</span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-xs text-muted-foreground italic">No payments recorded today yet.</p>
              )}
            </div>

            {/* Top Staff Today */}
            <div className="pt-4 border-t">
              <div className="flex items-center justify-between text-xs mb-2.5">
                <span className="font-medium text-muted-foreground flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" />
                  Top Staff Today
                </span>
                <Link href="/reports/staff-performance" className="text-muted-foreground hover:text-foreground">
                  Report →
                </Link>
              </div>
              {safeStats.topStaffToday.length > 0 ? (
                <div className="space-y-2">
                  {safeStats.topStaffToday.map((st: any) => (
                    <Link
                      key={st.id}
                      href={`/staff/${st.id}`}
                      className="flex items-center justify-between text-xs hover:bg-muted/40 rounded-md px-1.5 py-1 -mx-1.5 transition-colors"
                    >
                      <span className="font-medium text-foreground truncate">{st.name}</span>
                      <span className="text-muted-foreground tabular-nums shrink-0">
                        {st.bookings} bkg •{" "}
                        <span className="font-semibold text-foreground">{formatCurrency(st.revenue)}</span>
                      </span>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground italic">No staff bookings today yet.</p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Row: Recent Bookings + Top Services */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="py-0 gap-0 shadow-sm">
          <CardHeader className="px-5 py-3.5 border-b flex flex-row items-center justify-between">
            <CardTitle className="text-base font-semibold">Recent Bookings</CardTitle>
            <Link
              href="/bookings"
              className="text-xs font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
            >
              View all <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {safeStats.recentBookings.length > 0 ? (
              <div className="divide-y">
                {safeStats.recentBookings.map((booking: any) => {
                  const isPaid =
                    booking.invoice_status === "paid" ||
                    booking.invoice_status === "completed" ||
                    booking.status === "completed"
                  return (
                    <Link
                      key={booking.id}
                      href={`/bookings/details/${booking.id}`}
                      className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-muted/30 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="font-medium text-sm text-foreground truncate">
                            {booking.customer_name || "Walk In"}
                          </p>
                          {isPaid && (
                            <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] px-1.5 py-0">
                              Paid{booking.payment_method ? ` • ${String(booking.payment_method).toUpperCase()}` : ""}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground truncate mt-0.5">
                          {booking.service_name}
                          {booking.staff_name ? ` • ${booking.staff_name}` : ""}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-semibold text-sm tabular-nums">{formatCurrency(booking.amount || 0)}</p>
                        <p className="text-[11px] text-muted-foreground flex items-center justify-end gap-1 mt-0.5">
                          <Clock className="h-3 w-3" />
                          {formatTime12h(booking.time)}
                        </p>
                      </div>
                    </Link>
                  )
                })}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground text-center py-8">No recent bookings</p>
            )}
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 shadow-sm">
          <CardHeader className="px-5 py-3.5 border-b flex flex-row items-center justify-between">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Scissors className="h-4 w-4 text-muted-foreground" />
              Top Services (30 Days)
            </CardTitle>
            <Link
              href="/reports/sales"
              className="text-xs font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
            >
              Sales report <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="p-5">
            {safeStats.topServices.length > 0 ? (
              <div className="space-y-4">
                {safeStats.topServices.map((service: any, index: number) => {
                  const pct = Math.max(8, Math.round(((service.revenue || 0) / maxServiceRev) * 100))
                  return (
                    <div key={index} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-foreground truncate">{service.name}</p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {service.bookings} bookings
                          </span>
                          <span className="font-semibold tabular-nums min-w-[68px] text-right">
                            {formatCurrency(service.revenue || 0)}
                          </span>
                        </div>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-slate-800"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground text-center py-8">No service data available</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export default async function DashboardPage() {
  try {
    const headersList = await headers()
    const host = headersList.get("host") || ""
    const isStaff =
      host.startsWith("staff.") ||
      host.includes("staff.biz.hanva.in") ||
      headersList.get("x-is-staff-portal") === "1"

    if (isStaff) {
      redirect("/staff-portal")
    }
  } catch (err: any) {
    if (err?.digest?.startsWith("NEXT_REDIRECT")) throw err
  }

  const settings = await getBusinessSettings()
  const salonName = settings?.profile?.salonName || "Hanva Billing"

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Welcome to {salonName} •{" "}
            {new Date().toLocaleDateString("en-IN", {
              weekday: "short",
              day: "numeric",
              month: "short",
              year: "numeric",
              timeZone: "Asia/Kolkata",
            })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/bookings/create">
            <Button variant="outline" size="sm" className="gap-1.5">
              <Calendar className="h-4 w-4" />
              Book Appointment
            </Button>
          </Link>
          <Link href="/new-sale">
            <Button size="sm" className="gap-1.5">
              <ShoppingBag className="h-4 w-4" />
              New Sale
            </Button>
          </Link>
        </div>
      </div>

      <Suspense
        fallback={
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[...Array(4)].map((_, i) => (
                <Card key={i} className="py-0 gap-0">
                  <CardContent className="p-4 space-y-2">
                    <div className="h-3.5 bg-gray-200 rounded w-1/2 animate-pulse" />
                    <div className="h-7 bg-gray-200 rounded w-2/3 animate-pulse" />
                    <div className="h-3 bg-gray-200 rounded w-1/3 animate-pulse" />
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        }
      >
        <DashboardStats />
      </Suspense>
    </div>
  )
}
