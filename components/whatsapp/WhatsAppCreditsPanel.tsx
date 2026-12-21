"use client"

import React, { useMemo, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { toast } from "sonner"
import {
  AlertCircle,
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  Clock,
  Download,
  IndianRupee,
  KeyRound,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react"
import type { WhatsAppWalletDashboardData } from "@/app/actions/whatsapp-credits"
import { formatCategoryLabel } from "@/lib/whatsapp-credit-utils"

interface WhatsAppCreditsPanelProps {
  data: WhatsAppWalletDashboardData | null
  loading?: boolean
  onRefresh: () => Promise<void> | void
}

function formatINR(value: number) {
  return `₹${Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function getCategoryBadgeClass(cat: string) {
  switch (String(cat || "").toUpperCase()) {
    case "UTILITY":
      return "bg-blue-50 text-blue-700 border-blue-200"
    case "MARKETING":
      return "bg-purple-50 text-purple-700 border-purple-200"
    case "OTP":
    case "AUTHENTICATION":
      return "bg-amber-50 text-amber-800 border-amber-200"
    case "NORMAL":
      return "bg-slate-100 text-slate-700 border-slate-200"
    case "INITIAL_GRANT":
    case "DB_TOPUP":
      return "bg-emerald-50 text-emerald-700 border-emerald-200"
    default:
      return "bg-slate-100 text-slate-700 border-slate-200"
  }
}

export function WhatsAppCreditsPanel({ data, loading, onRefresh }: WhatsAppCreditsPanelProps) {
  const [typeFilter, setTypeFilter] = useState<"all" | "debit" | "credit" | "refund">("all")
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL")
  const [searchQuery, setSearchQuery] = useState("")
  const [refreshing, setRefreshing] = useState(false)

  const handleRefresh = async () => {
    try {
      setRefreshing(true)
      await onRefresh()
      toast.success("Wallet & transactions refreshed")
    } catch {
      toast.error("Failed to refresh wallet")
    } finally {
      setRefreshing(false)
    }
  }

  const transactions = data?.transactions || []
  const filteredTxns = useMemo(() => {
    return transactions.filter((t) => {
      if (typeFilter !== "all" && t.transaction_type !== typeFilter) return false
      if (categoryFilter !== "ALL" && t.message_category.toUpperCase() !== categoryFilter) return false
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim()
        const haystack = [
          t.template_name,
          t.recipient_phone,
          t.description,
          t.trigger_source,
          t.msg_id,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
        if (!haystack.includes(q)) return false
      }
      return true
    })
  }, [transactions, typeFilter, categoryFilter, searchQuery])

  const handleExportCsv = () => {
    if (filteredTxns.length === 0) {
      toast.error("No transactions to export")
      return
    }
    const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`
    const header = [
      "ID",
      "Timestamp (IST)",
      "Type",
      "Category",
      "Template / Trigger",
      "Recipient",
      "Amount (INR)",
      "Balance Before (INR)",
      "Balance After (INR)",
      "Status",
      "Description",
    ].join(",")
    const rows = filteredTxns.map((t) =>
      [
        esc(t.id),
        esc(
          new Date(t.created_at).toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
          }),
        ),
        esc(t.transaction_type),
        esc(t.message_category),
        esc(t.template_name || t.trigger_source || ""),
        esc(t.recipient_phone || ""),
        esc(Number(t.amount).toFixed(2)),
        esc(Number(t.balance_before).toFixed(2)),
        esc(Number(t.balance_after).toFixed(2)),
        esc(t.status),
        esc(t.description || ""),
      ].join(","),
    )
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `whatsapp-wallet-transactions-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`Exported ${filteredTxns.length} transaction(s)`)
  }

  if (loading && !data) {
    return (
      <Card className="border-slate-200 shadow-xs bg-white p-10 text-center">
        <div className="flex flex-col items-center gap-2 text-slate-500">
          <RefreshCw className="w-6 h-6 animate-spin text-emerald-600" />
          <p className="text-xs font-medium">Loading WhatsApp Credit Wallet &amp; Ledger...</p>
        </div>
      </Card>
    )
  }

  const wallet = data?.wallet
  const summary = data?.summary
  const capacity = data?.capacity

  return (
    <div className="space-y-5">
      {/* Low or Exhausted Balance Alert */}
      {data?.isExhausted ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs text-rose-950">
            <p className="font-bold text-sm">WhatsApp Wallet Credits Exhausted</p>
            <p className="text-rose-800">
              Your available balance is <strong>{formatINR(wallet?.balance || 0)}</strong>. Outbound automations, campaigns, OTPs, and live WhatsApp replies are paused until credits are added to your account.
            </p>
          </div>
        </div>
      ) : data?.isLowBalance ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs text-amber-950">
            <p className="font-bold text-sm">Low WhatsApp Wallet Balance</p>
            <p className="text-amber-800">
              Remaining balance is <strong>{formatINR(wallet?.balance || 0)}</strong> (below threshold {formatINR(wallet?.low_balance_threshold || 100)}). Contact support or top up soon to keep automated messages running uninterrupted.
            </p>
          </div>
        </div>
      ) : null}

      {/* 4 Wallet KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-emerald-200/80 bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-900 text-white shadow-sm">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-emerald-300 uppercase tracking-wider">
                Available Balance
              </span>
              <Wallet className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-2xl font-black tracking-tight tabular-nums">
              {wallet?.is_unlimited ? "Unlimited" : formatINR(wallet?.balance || 0)}
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>{data?.isExhausted ? "Paused" : data?.isLowBalance ? "Low Balance" : "Active"}</span>
              <Badge className="bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 text-[10px]">
                Pay-As-You-Send
              </Badge>
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200/90 bg-white shadow-xs">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Total Credits Provided
              </span>
              <ArrowUpCircle className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {formatINR(wallet?.total_credited || 0)}
            </div>
            <p className="text-[11px] text-slate-500 tabular-nums">
              This month: <span className="font-semibold text-emerald-700">+{formatINR(summary?.monthCredited || 0)}</span>
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200/90 bg-white shadow-xs">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Total Credits Used
              </span>
              <TrendingDown className="w-4 h-4 text-rose-500" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {formatINR(wallet?.total_debited || 0)}
            </div>
            <p className="text-[11px] text-slate-500 tabular-nums">
              {summary?.totalMessagesDebited || 0} billed message(s) delivered
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200/90 bg-white shadow-xs">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Spend (Today / Month)
              </span>
              <TrendingUp className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {formatINR(summary?.todaySpent || 0)}
            </div>
            <p className="text-[11px] text-slate-500 tabular-nums">
              Month spend: <span className="font-semibold text-slate-800">{formatINR(summary?.monthSpent || 0)}</span>
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Pricing Rate Card & Estimated Capacity */}
      <Card className="border-slate-200/90 bg-white shadow-xs">
        <CardHeader className="pb-3 border-b border-slate-100">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                <IndianRupee className="w-4 h-4 text-emerald-600" />
                Messaging Tariff &amp; Remaining Capacity
              </CardTitle>
              <CardDescription className="text-xs">
                Automatic per-message deductions apply only on delivered dispatches. Failed sends are auto-refunded instantly.
              </CardDescription>
            </div>
            <Badge variant="outline" className="text-[11px] bg-emerald-50 text-emerald-800 border-emerald-200 self-start sm:self-auto">
              <ShieldCheck className="w-3 h-3 mr-1" />
              Auto-Refund on Failures
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="pt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              title: "Normal Messages",
              rate: wallet?.normal_rate ?? 0.1,
              remaining: capacity?.normalCount ?? 0,
              desc: "24h live chat, quick buttons, media & auto-replies",
              icon: MessageSquare,
              tone: "border-slate-200 bg-slate-50/70 text-slate-800",
              badge: "bg-slate-200 text-slate-800",
            },
            {
              title: "Utility Templates",
              rate: wallet?.utility_rate ?? 0.2,
              remaining: capacity?.utilityCount ?? 0,
              desc: "Booking alerts, 24h/2h reminders, digital bills & reviews",
              icon: Clock,
              tone: "border-blue-200/80 bg-blue-50/50 text-blue-950",
              badge: "bg-blue-100 text-blue-800",
            },
            {
              title: "Customer OTP / Auth",
              rate: wallet?.otp_rate ?? 0.2,
              remaining: capacity?.otpCount ?? 0,
              desc: "Booking login verification codes & authentication templates",
              icon: KeyRound,
              tone: "border-amber-200/80 bg-amber-50/50 text-amber-950",
              badge: "bg-amber-100 text-amber-800",
            },
            {
              title: "Marketing & Campaigns",
              rate: wallet?.marketing_rate ?? 0.9,
              remaining: capacity?.marketingCount ?? 0,
              desc: "AI Smart Campaigns, promos, win-back, birthday & anniversary",
              icon: Sparkles,
              tone: "border-purple-200/80 bg-purple-50/50 text-purple-950",
              badge: "bg-purple-100 text-purple-800",
            },
          ].map((item) => {
            const Icon = item.icon
            return (
              <div key={item.title} className={`rounded-xl border p-3.5 space-y-2 ${item.tone}`}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold flex items-center gap-1.5">
                    <Icon className="w-3.5 h-3.5" />
                    {item.title}
                  </span>
                  <span className={`text-[11px] font-extrabold px-2 py-0.5 rounded-full tabular-nums ${item.badge}`}>
                    {formatINR(item.rate)}/msg
                  </span>
                </div>
                <p className="text-[11px] opacity-80 leading-snug">{item.desc}</p>
                <p className="text-[11px] font-semibold tabular-nums pt-1 border-t border-black/5">
                  Est. capacity: ~{item.remaining.toLocaleString("en-IN")} sends
                </p>
              </div>
            )
          })}
        </CardContent>
      </Card>

      {/* Category Breakdown Summary Pills */}
      {summary?.categoryBreakdown && summary.categoryBreakdown.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-600">Usage by Category:</span>
          {summary.categoryBreakdown.map((b) => (
            <Badge
              key={b.category}
              variant="outline"
              className={`text-[11px] font-semibold px-2.5 py-1 ${getCategoryBadgeClass(b.category)}`}
            >
              {formatCategoryLabel(b.category)}: {b.count} msgs ({formatINR(b.totalAmount)})
            </Badge>
          ))}
        </div>
      )}

      {/* Transaction History Ledger */}
      <Card className="border-slate-200/90 shadow-xs bg-white">
        <CardHeader className="pb-3 border-b border-slate-100">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold text-slate-900">
                Wallet Transaction History
              </CardTitle>
              <CardDescription className="text-xs">
                Real-time ledger of every credit grant, message deduction, and auto-refund ({filteredTxns.length} showing)
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <Input
                  placeholder="Search phone, template..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="text-xs h-8 pl-8 pr-7 w-44 sm:w-52 bg-slate-50"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2 top-2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                {(["all", "debit", "credit", "refund"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(t)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold capitalize transition-colors ${
                      typeFilter === t
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger className="text-xs h-8 w-36 bg-white">
                  <SelectValue placeholder="All Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Categories</SelectItem>
                  <SelectItem value="NORMAL">Normal (₹0.10)</SelectItem>
                  <SelectItem value="UTILITY">Utility (₹0.20)</SelectItem>
                  <SelectItem value="OTP">OTP (₹0.20)</SelectItem>
                  <SelectItem value="MARKETING">Marketing (₹0.90)</SelectItem>
                  <SelectItem value="INITIAL_GRANT">Initial Grant</SelectItem>
                  <SelectItem value="DB_TOPUP">Wallet Recharge</SelectItem>
                </SelectContent>
              </Select>

              <Button
                variant="outline"
                size="sm"
                onClick={handleRefresh}
                disabled={refreshing}
                className="h-8 text-xs font-semibold gap-1.5 border-slate-200"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
                Refresh
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={handleExportCsv}
                className="h-8 text-xs font-semibold gap-1.5 border-slate-200"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase font-semibold border-b border-slate-100">
                <tr>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Details / Template</th>
                  <th className="py-3 px-4">Recipient</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-right">Balance After</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTxns.length > 0 ? (
                  filteredTxns.map((txn) => {
                    const isCredit = txn.transaction_type === "credit" || txn.transaction_type === "refund"
                    return (
                      <tr key={txn.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap">
                          {txn.transaction_type === "credit" ? (
                            <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                              <ArrowUpCircle className="w-3.5 h-3.5" /> Credit
                            </span>
                          ) : txn.transaction_type === "refund" ? (
                            <span className="inline-flex items-center gap-1 font-bold text-blue-700">
                              <RotateCcw className="w-3.5 h-3.5" /> Refund
                            </span>
                          ) : txn.transaction_type === "adjustment" ? (
                            <span className="inline-flex items-center gap-1 font-bold text-amber-700">
                              <ArrowDownCircle className="w-3.5 h-3.5" /> Adjust
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-bold text-slate-700">
                              <ArrowDownCircle className="w-3.5 h-3.5 text-rose-500" /> Debit
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <Badge
                            variant="outline"
                            className={`text-[10px] font-bold ${getCategoryBadgeClass(txn.message_category)}`}
                          >
                            {txn.message_category}
                          </Badge>
                        </td>

                        <td className="py-3 px-4 max-w-xs">
                          <div className="font-semibold text-slate-900 truncate">
                            {txn.template_name || txn.description || formatCategoryLabel(txn.message_category)}
                          </div>
                          {(txn.trigger_source || txn.description) && (
                            <div className="text-[11px] text-slate-500 truncate">
                              {txn.template_name ? txn.description || txn.trigger_source : txn.trigger_source}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                          {txn.recipient_phone || "—"}
                        </td>

                        <td
                          className={`py-3 px-4 text-right font-extrabold tabular-nums whitespace-nowrap ${
                            isCredit ? "text-emerald-700" : "text-rose-600"
                          }`}
                        >
                          {isCredit ? "+" : "-"}
                          {formatINR(txn.amount)}
                        </td>

                        <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatINR(txn.balance_after)}
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          {txn.status === "refunded" ? (
                            <Badge className="bg-blue-50 text-blue-700 border border-blue-200 text-[10px] hover:bg-blue-50">
                              Refunded
                            </Badge>
                          ) : (
                            <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] gap-1 hover:bg-emerald-50">
                              <CheckCircle2 className="w-2.5 h-2.5" />
                              Completed
                            </Badge>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                          {new Date(txn.created_at).toLocaleString("en-IN", {
                            timeZone: "Asia/Kolkata",
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </td>
                      </tr>
                    )
                  })
                ) : (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500">
                      No wallet transactions match your filter.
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
