"use client"

import { useState, useEffect, useCallback } from "react"
import Link from "next/link"
import { PageLoader } from "@/components/ui/page-loader"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { toast } from "@/hooks/use-toast"
import { Plus, Search, Wallet, TrendingUp, Users, Gift, Eye, History, ArrowLeft, RefreshCw, Download, Star, Share2 } from "lucide-react"
import { formatCurrency } from "@/lib/currency"
import { getCustomerWallets, getWalletTransactions, addWalletPoints, topUpWallet } from "@/app/actions/wallet"
interface WalletTransaction {
  id: string
  customerId: string
  customerName: string
  type: "earned" | "redeemed" | "bonus" | "refund"
  points: number
  amount: number
  description: string
  createdAt: string
}

interface CustomerWallet {
  id: string
  customerId: string
  customerName: string
  customerPhone: string
  walletBalance?: number
  totalPoints: number
  lifetimeEarned: number
  lifetimeRedeemed: number
  tier: "bronze" | "silver" | "gold" | "platinum" | string
  lastActivity: string
}

export default function WalletManagePage() {
  const [wallets, setWallets] = useState<CustomerWallet[]>([])
  const [transactions, setTransactions] = useState<WalletTransaction[]>([])
  const [loading, setLoading] = useState(true)
  const [isOnline, setIsOnline] = useState(true)
  const [lastFetch, setLastFetch] = useState<Date | null>(null)
  const [searchTerm, setSearchTerm] = useState("")
  const [tierFilter, setTierFilter] = useState<string>("all")
  const [selectedWallet, setSelectedWallet] = useState<CustomerWallet | null>(null)
  const [isAddPointsDialogOpen, setIsAddPointsDialogOpen] = useState(false)
  const [isTransactionHistoryOpen, setIsTransactionHistoryOpen] = useState(false)
  const [isTopUpDialogOpen, setIsTopUpDialogOpen] = useState(false)
  const [topUpAmount, setTopUpAmount] = useState("")
  const [topUpMethod, setTopUpMethod] = useState("cash")
  const [topUpNotes, setTopUpNotes] = useState("")
  const [isToppingUp, setIsToppingUp] = useState(false)
  const [formData, setFormData] = useState({
    points: "",
    type: "bonus" as "bonus" | "refund",
    description: "",
  })

  const fetchWalletData = useCallback(async () => {
    try {
      const [walletsData, transactionsData] = await Promise.all([
        getCustomerWallets(),
        getWalletTransactions(),
      ])

      setWallets(walletsData)
      setTransactions(transactionsData)
      setLastFetch(new Date())
      setIsOnline(true)
    } catch (error) {
      console.error("Failed to fetch wallet data:", error)
      setIsOnline(false)
      toast({
        title: "Error loading wallet data",
        description: error instanceof Error ? error.message : "Could not connect to the database. Check the console for details.",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchWalletData()
    const interval = setInterval(fetchWalletData, 30000)
    return () => clearInterval(interval)
  }, [fetchWalletData])

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true)
      fetchWalletData()
    }
    const handleOffline = () => setIsOnline(false)

    window.addEventListener("online", handleOnline)
    window.addEventListener("offline", handleOffline)

    return () => {
      window.removeEventListener("online", handleOnline)
      window.removeEventListener("offline", handleOffline)
    }
  }, [fetchWalletData])

  const handleAddPoints = async () => {
    if (!selectedWallet || !formData.points || !formData.description) {
      toast({
        title: "Validation Error",
        description: "Please fill in all required fields",
        variant: "destructive",
      })
      return
    }

    try {
      const result = await addWalletPoints(
        selectedWallet.customerId,
        Number(formData.points),
        formData.type,
        formData.description
      )

      if (result.success) {
        // Refresh data
        await fetchWalletData()

        // Reset form
        setFormData({
          points: "",
          type: "bonus",
          description: "",
        })
        setIsAddPointsDialogOpen(false)
        setSelectedWallet(null)

        toast({
          title: "Success",
          description: `${formData.points} points added to ${selectedWallet.customerName}'s wallet!`,
        })
      } else {
        throw new Error(result.error || "Failed to add points")
      }
    } catch (error) {
      console.error("Error adding points:", error)
      toast({
        title: "Error",
        description: "Failed to add points. Please try again.",
        variant: "destructive",
      })
    }
  }

  const handleTopUpSubmit = async () => {
    if (!selectedWallet) return
    const amt = parseFloat(topUpAmount)
    if (isNaN(amt) || amt <= 0) {
      toast({
        title: "Validation Error",
        description: "Please enter a valid amount greater than 0.",
        variant: "destructive",
      })
      return
    }

    setIsToppingUp(true)
    try {
      const res = await topUpWallet(
        Number(selectedWallet.customerId),
        amt,
        topUpMethod,
        topUpNotes || "Manual wallet balance top-up"
      )

      if (res.success) {
        await fetchWalletData()
        setIsTopUpDialogOpen(false)
        setTopUpAmount("")
        setTopUpNotes("")
        setSelectedWallet(null)
        toast({
          title: "Wallet Top-up Successful",
          description: `Credited ${formatCurrency(amt)} to ${selectedWallet.customerName}'s wallet!`,
        })
      } else {
        throw new Error(res.error || "Failed to top up wallet")
      }
    } catch (err: any) {
      toast({
        title: "Top-up Error",
        description: err.message || "Failed to top up wallet balance",
        variant: "destructive",
      })
    } finally {
      setIsToppingUp(false)
    }
  }

  const filteredWallets = wallets.filter((wallet) => {
    const matchesSearch =
      wallet.customerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      wallet.customerPhone.includes(searchTerm)
    const matchesTier = tierFilter === "all" || String(wallet.tier || "").toLowerCase() === tierFilter
    return matchesSearch && matchesTier
  })

  const exportWalletsCsv = () => {
    const headers = ["Customer", "Phone", "Tier", "Prepaid Balance", "Reward Points", "Lifetime Earned", "Lifetime Redeemed"]
    const rows = filteredWallets.map((w) => [
      `"${(w.customerName || "").replace(/"/g, '""')}"`,
      `"${w.customerPhone || ""}"`,
      w.tier,
      w.walletBalance || 0,
      w.totalPoints,
      w.lifetimeEarned,
      w.lifetimeRedeemed,
    ])
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n")
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `customer-wallets-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const getTierColor = (tier: string) => {
    switch (tier) {
      case "bronze":
        return "bg-orange-100 text-orange-800"
      case "silver":
        return "bg-gray-100 text-gray-800"
      case "gold":
        return "bg-yellow-100 text-yellow-800"
      case "platinum":
        return "bg-purple-100 text-purple-800"
      default:
        return "bg-gray-100 text-gray-800"
    }
  }

  const totalWalletBalance = wallets.reduce((sum, wallet) => sum + (Number(wallet.walletBalance) || 0), 0)
  const totalPoints = wallets.reduce((sum, wallet) => sum + wallet.totalPoints, 0)
  const totalCustomers = wallets.length
  const averagePoints = totalCustomers > 0 ? Math.round(totalPoints / totalCustomers) : 0

  if (loading) {
    return <PageLoader fullScreen label="Loading wallet & loyalty balances..." />
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/manage">
            <Button variant="outline" size="sm" className="h-9 gap-1.5">
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Customer Wallets</h1>
            <p className="text-sm text-muted-foreground">
              Manage prepaid wallet balances (₹), store credits, and reward points
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-xs font-medium text-slate-700">
            <span className={`w-2 h-2 rounded-full ${isOnline ? "bg-emerald-500" : "bg-rose-500"}`} />
            <span>{wallets.length} wallets</span>
          </div>
          <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={fetchWalletData} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={exportWalletsCsv}>
            <Download className="w-4 h-4" />
            Export CSV
          </Button>
          <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={() => setIsTransactionHistoryOpen(true)}>
            <History className="w-4 h-4" />
            Transaction History
          </Button>
        </div>
      </div>

      {/* Quick Cross-Navigation Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/manage/loyalty">
          <Button variant="outline" size="sm" className="h-8 rounded-full text-xs">
            Loyalty Settings &amp; Tiers
          </Button>
        </Link>
        <Link href="/manage/loyalty-transactions">
          <Button variant="outline" size="sm" className="h-8 rounded-full text-xs">
            Loyalty Transactions
          </Button>
        </Link>
        <Link href="/manage/referral-program">
          <Button variant="outline" size="sm" className="h-8 rounded-full text-xs gap-1.5">
            <Share2 className="w-3.5 h-3.5" />
            Refer &amp; Earn Program
          </Button>
        </Link>
        <Button size="sm" className="h-8 rounded-full text-xs bg-slate-900 text-white hover:bg-slate-800 gap-1.5">
          <Wallet className="w-3.5 h-3.5" />
          Customer Wallets
        </Button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Prepaid Balance</p>
              <p className="text-2xl font-bold tracking-tight text-emerald-600 mt-0.5">
                {formatCurrency(totalWalletBalance)}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Wallet className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Reward Points</p>
              <p className="text-2xl font-bold tracking-tight text-purple-600 mt-0.5">
                {totalPoints.toLocaleString()} pts
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
              <Gift className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Active Wallets</p>
              <p className="text-2xl font-bold tracking-tight text-blue-600 mt-0.5">{totalCustomers}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Users className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Gold+ Members</p>
              <p className="text-2xl font-bold tracking-tight text-amber-600 mt-0.5">
                {wallets.filter((w) => w.tier === "gold" || w.tier === "platinum").length}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Star className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filter Toolbar */}
      <Card className="py-0 gap-0 shadow-sm">
        <div className="px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: "all", label: `All (${wallets.length})` },
                { key: "bronze", label: "Bronze" },
                { key: "silver", label: "Silver" },
                { key: "gold", label: "Gold" },
                { key: "platinum", label: "Platinum" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setTierFilter(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  tierFilter === tab.key
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="relative w-full lg:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search customer name or phone..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 h-9"
            />
          </div>
        </div>
      </Card>

          {/* Wallets Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredWallets.map((wallet) => (
              <Card key={wallet.id} className="hover:shadow-lg transition-shadow">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <CardTitle className="text-lg font-semibold">{wallet.customerName}</CardTitle>
                      <p className="text-sm text-gray-600">{wallet.customerPhone}</p>
                      <Badge className={`mt-2 ${getTierColor(wallet.tier)} capitalize`}>{wallet.tier}</Badge>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        title="View Transactions"
                        onClick={() => {
                          setSelectedWallet(wallet)
                          setIsTransactionHistoryOpen(true)
                        }}
                      >
                        <Eye className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-purple-600 border-purple-200 hover:bg-purple-50 text-xs px-2"
                        onClick={() => {
                          setSelectedWallet(wallet)
                          setIsAddPointsDialogOpen(true)
                        }}
                      >
                        + Pts
                      </Button>
                      <Button
                        variant="default"
                        size="sm"
                        className="bg-green-600 hover:bg-green-700 text-xs px-2"
                        onClick={() => {
                          setSelectedWallet(wallet)
                          setIsTopUpDialogOpen(true)
                        }}
                      >
                        + Top-up ₹
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-2 text-center">
                      <div className="p-3 bg-green-50/80 border border-green-100 rounded-lg">
                        <p className="text-xs text-gray-500 font-medium">Prepaid Balance</p>
                        <p className="text-xl font-bold text-green-700">{formatCurrency(wallet.walletBalance || 0)}</p>
                        <p className="text-[10px] text-green-600">Store Credit</p>
                      </div>
                      <div className="p-3 bg-purple-50/80 border border-purple-100 rounded-lg">
                        <p className="text-xs text-gray-500 font-medium">Loyalty Points</p>
                        <p className="text-xl font-bold text-purple-700">{wallet.totalPoints}</p>
                        <p className="text-[10px] text-purple-600">Reward Pts</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <p className="text-gray-600">Lifetime Earned</p>
                        <p className="font-semibold text-green-600">{wallet.lifetimeEarned} pts</p>
                      </div>
                      <div>
                        <p className="text-gray-600">Lifetime Redeemed</p>
                        <p className="font-semibold text-red-600">{wallet.lifetimeRedeemed} pts</p>
                      </div>
                    </div>

                    <div className="text-xs text-gray-500">
                      <p>Last Activity: {new Date(wallet.lastActivity).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}</p>
                    </div>

                    {/* Points Progress Bar */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-gray-500">
                        <span>Tier Progress</span>
                        <span>
                          {wallet.tier === "bronze" && "Bronze"}
                          {wallet.tier === "silver" && "Silver"}
                          {wallet.tier === "gold" && "Gold"}
                          {wallet.tier === "platinum" && "Platinum"}
                        </span>
                      </div>
                      <div className="w-full bg-gray-200 rounded-full h-2">
                        <div
                          className={`h-2 rounded-full transition-all duration-300 ${
                            wallet.tier === "bronze"
                              ? "bg-orange-500"
                              : wallet.tier === "silver"
                                ? "bg-gray-500"
                                : wallet.tier === "gold"
                                  ? "bg-yellow-500"
                                  : "bg-purple-500"
                          }`}
                          style={{
                            width: `${
                              wallet.tier === "bronze"
                                ? Math.min((wallet.lifetimeEarned / 1000) * 100, 100)
                                : wallet.tier === "silver"
                                  ? Math.min(((wallet.lifetimeEarned - 1000) / 2000) * 100, 100)
                                  : wallet.tier === "gold"
                                    ? Math.min(((wallet.lifetimeEarned - 3000) / 2000) * 100, 100)
                                    : 100
                            }%`,
                          }}
                        ></div>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {filteredWallets.length === 0 && (
            <Card className="py-0 gap-0 shadow-sm">
              <CardContent className="p-12 text-center">
                <div className="h-12 w-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
                  <Wallet className="h-6 w-6" />
                </div>
                <h3 className="text-sm font-semibold text-slate-900 mb-1">No Customer Wallets Found</h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto mb-4">
                  {wallets.length === 0
                    ? "Customer wallets are created automatically when clients earn loyalty points or top up store credit."
                    : "No wallets match your search or tier filter."}
                </p>
                <Link href="/customers">
                  <Button size="sm" variant="outline">
                    <Users className="w-4 h-4 mr-1.5" />
                    Browse Customers
                  </Button>
                </Link>
              </CardContent>
            </Card>
          )}

      {/* Add Points Dialog */}
      <Dialog open={isAddPointsDialogOpen} onOpenChange={setIsAddPointsDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Points to Wallet</DialogTitle>
          </DialogHeader>
          {selectedWallet && (
            <div className="space-y-4">
              <div className="p-4 bg-gray-50 rounded-lg">
                <p className="font-medium">{selectedWallet.customerName}</p>
                <p className="text-sm text-gray-600">{selectedWallet.customerPhone}</p>
                <p className="text-sm text-purple-600">Current Balance: {selectedWallet.totalPoints} points</p>
              </div>

              <div>
                <Label htmlFor="points">Points to Add *</Label>
                <Input
                  id="points"
                  type="number"
                  value={formData.points}
                  onChange={(e) => setFormData({ ...formData, points: e.target.value })}
                  placeholder="100"
                  required
                />
              </div>

              <div>
                <Label htmlFor="type">Transaction Type *</Label>
                <Select
                  value={formData.type}
                  onValueChange={(value: "bonus" | "refund") => setFormData({ ...formData, type: value })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="bonus">Bonus Points</SelectItem>
                    <SelectItem value="refund">Refund Points</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="description">Description *</Label>
                <Textarea
                  id="description"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Reason for adding points..."
                  required
                />
              </div>

              <div className="flex space-x-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    setIsAddPointsDialogOpen(false)
                    setSelectedWallet(null)
                    setFormData({ points: "", type: "bonus", description: "" })
                  }}
                  className="flex-1"
                >
                  Cancel
                </Button>
                <Button onClick={handleAddPoints} className="flex-1">
                  Add Points
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Transaction History Dialog */}
      <Dialog open={isTransactionHistoryOpen} onOpenChange={setIsTransactionHistoryOpen}>
        <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {selectedWallet ? `${selectedWallet.customerName}'s Transaction History` : "All Transactions"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {transactions
              .filter((t) => !selectedWallet || t.customerId === selectedWallet.customerId)
              .map((transaction) => (
                <div key={transaction.id} className="flex items-center justify-between p-4 border rounded-lg">
                  <div className="flex-1">
                    <div className="flex items-center gap-3">
                      <Badge
                        className={
                          transaction.type === "earned"
                            ? "bg-green-100 text-green-800"
                            : transaction.type === "redeemed"
                              ? "bg-red-100 text-red-800"
                              : transaction.type === "bonus"
                                ? "bg-blue-100 text-blue-800"
                                : "bg-purple-100 text-purple-800"
                        }
                      >
                        {transaction.type}
                      </Badge>
                      <span className="font-medium">{transaction.customerName}</span>
                    </div>
                    <p className="text-sm text-gray-600 mt-1">{transaction.description}</p>
                    <p className="text-xs text-gray-500 mt-1">
                      {new Date(transaction.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                    </p>
                  </div>
                  <div className="text-right">
                    <p
                      className={`font-semibold ${transaction.type === "redeemed" ? "text-red-600" : "text-green-600"}`}
                    >
                      {transaction.type === "redeemed" ? "-" : "+"}
                      {transaction.points} points
                    </p>
                    {transaction.amount > 0 && (
                      <p className="text-sm text-gray-600">{formatCurrency(transaction.amount)}</p>
                    )}
                  </div>
                </div>
              ))}

            {transactions.filter((t) => !selectedWallet || t.customerId === selectedWallet.customerId).length === 0 && (
              <div className="text-center py-8">
                <p className="text-gray-500">No transactions found.</p>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Top-up Prepaid Wallet Dialog */}
      <Dialog open={isTopUpDialogOpen} onOpenChange={setIsTopUpDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Top-Up Customer Wallet Balance</DialogTitle>
          </DialogHeader>
          {selectedWallet && (
            <div className="space-y-4">
              <div className="p-4 bg-gray-50 rounded-lg">
                <p className="font-medium">{selectedWallet.customerName}</p>
                <p className="text-sm text-gray-600">{selectedWallet.customerPhone}</p>
                <p className="text-sm text-green-700 font-semibold mt-1">
                  Current Balance: {formatCurrency(selectedWallet.walletBalance || 0)}
                </p>
              </div>

              <div>
                <Label htmlFor="topUpAmount">Top-up Amount (₹) *</Label>
                <Input
                  id="topUpAmount"
                  type="number"
                  min="1"
                  step="any"
                  value={topUpAmount}
                  onChange={(e) => setTopUpAmount(e.target.value)}
                  placeholder="e.g. 1000"
                  required
                />
              </div>

              <div>
                <Label htmlFor="topUpMethod">Payment Method *</Label>
                <Select value={topUpMethod} onValueChange={setTopUpMethod}>
                  <SelectTrigger id="topUpMethod">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="upi">UPI / QR</SelectItem>
                    <SelectItem value="card">Debit / Credit Card</SelectItem>
                    <SelectItem value="bonus">Promotional Credit</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="topUpNotes">Description / Notes</Label>
                <Textarea
                  id="topUpNotes"
                  value={topUpNotes}
                  onChange={(e) => setTopUpNotes(e.target.value)}
                  placeholder="e.g. Advance deposit for festival package..."
                />
              </div>

              <div className="flex space-x-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    setIsTopUpDialogOpen(false)
                    setSelectedWallet(null)
                    setTopUpAmount("")
                    setTopUpNotes("")
                  }}
                  className="flex-1"
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleTopUpSubmit}
                  disabled={isToppingUp || !topUpAmount}
                  className="flex-1 bg-green-600 hover:bg-green-700 text-white"
                >
                  {isToppingUp ? "Processing..." : "Confirm Top-Up"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
