"use client"

import { useState, useEffect, useCallback } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/hooks/use-toast"
import {
  Plus,
  Edit,
  Trash2,
  Percent,
  IndianRupee,
  Calendar,
  Search,
  Ticket,
  RefreshCw,
  Wifi,
  WifiOff,
  ArrowLeft,
  Download,
  CheckCircle2,
} from "lucide-react"
import { formatCurrency } from "@/lib/currency"
import Link from "next/link"
import { PageLoader } from "@/components/ui/page-loader"

interface Coupon {
  id: number
  code: string
  name: string
  description: string
  discount_type: "percentage" | "fixed"
  discount_value: number
  min_order_amount: number
  max_discount?: number
  valid_from: string
  valid_until: string
  usage_limit?: number
  used_count: number
  is_active: boolean
  created_at: string
  updated_at?: string
}

export default function CouponsManagePage() {
  const [coupons, setCoupons] = useState<Coupon[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState("")
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive" | "expired">("all")
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false)
  const [editingCoupon, setEditingCoupon] = useState<Coupon | null>(null)
  const getTodayStr = () => new Date().toISOString().split("T")[0]
  const get90DaysStr = () => new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]

  const [formData, setFormData] = useState({
    code: "",
    name: "",
    description: "",
    discount_type: "percentage" as "percentage" | "fixed",
    discount_value: "",
    min_order_amount: "0",
    max_discount: "",
    valid_from: getTodayStr(),
    valid_until: get90DaysStr(),
    usage_limit: "",
    is_active: true,
  })

  const [isOnline, setIsOnline] = useState(true)
  const [lastFetch, setLastFetch] = useState<Date | null>(null)
  const [connectionStatus, setConnectionStatus] = useState<"connected" | "disconnected" | "connecting">("connecting")

  const fetchCoupons = useCallback(async () => {
    try {
      setConnectionStatus("connecting")
      const response = await fetch("/api/coupons")
      const data = await response.json()

      if (data.success && Array.isArray(data.coupons)) {
        setCoupons(data.coupons)
        setConnectionStatus("connected")
        setLastFetch(new Date())
      } else {
        throw new Error(data.error || "Failed to fetch coupons")
      }
    } catch (error) {
      console.error("Error fetching coupons:", error)
      setConnectionStatus("disconnected")
      toast({
        title: "Connection Error",
        description: "Could not load coupons from server. Please refresh.",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }, [])


  // Online/offline detection
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true)
      fetchCoupons()
    }
    const handleOffline = () => {
      setIsOnline(false)
      setConnectionStatus("disconnected")
    }

    window.addEventListener("online", handleOnline)
    window.addEventListener("offline", handleOffline)

    return () => {
      window.removeEventListener("online", handleOnline)
      window.removeEventListener("offline", handleOffline)
    }
  }, [fetchCoupons])

  // Initial fetch and polling
  useEffect(() => {
    fetchCoupons()

    // Poll every 30 seconds for real-time updates
    const interval = setInterval(() => {
      if (isOnline) {
        fetchCoupons()
      }
    }, 30000)

    return () => clearInterval(interval)
  }, [fetchCoupons, isOnline])

  const handleAddCoupon = async () => {
    const code = formData.code.trim().toUpperCase()
    const discountVal = Number.parseFloat(formData.discount_value)

    if (!code) {
      toast({
        title: "Validation Error",
        description: "Please enter a coupon code (e.g. SAVE20)",
        variant: "destructive",
      })
      return
    }

    if (isNaN(discountVal) || discountVal <= 0) {
      toast({
        title: "Validation Error",
        description: "Please enter a valid discount value greater than 0",
        variant: "destructive",
      })
      return
    }

    const todayStr = getTodayStr()
    const ninetyDaysStr = get90DaysStr()

    try {
      const couponData = {
        code,
        name: formData.name.trim() || code,
        description: formData.description.trim() || `${code} Special Offer`,
        discount_type: formData.discount_type,
        discount_value: discountVal,
        min_order_amount: formData.min_order_amount ? Number.parseFloat(formData.min_order_amount) || 0 : 0,
        max_discount: formData.max_discount ? Number.parseFloat(formData.max_discount) : undefined,
        valid_from: formData.valid_from ? formData.valid_from.slice(0, 10) : todayStr,
        valid_until: formData.valid_until ? formData.valid_until.slice(0, 10) : ninetyDaysStr,
        usage_limit: formData.usage_limit ? Number.parseInt(formData.usage_limit) : undefined,
        is_active: formData.is_active,
      }

      const response = await fetch("/api/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(couponData),
      })

      const data = await response.json()
      if (data.success) {
        await fetchCoupons() // Refresh the list
        resetForm()
        setIsAddDialogOpen(false)
        toast({
          title: "Success",
          description: "Coupon created successfully!",
        })
      } else {
        throw new Error(data.error || "Failed to create coupon")
      }
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to create coupon",
        variant: "destructive",
      })
    }
  }

  const handleEditCoupon = (coupon: Coupon) => {
    setEditingCoupon(coupon)
    const todayStr = getTodayStr()
    const ninetyDaysStr = get90DaysStr()
    setFormData({
      code: coupon.code,
      name: coupon.name || coupon.code,
      description: coupon.description || "",
      discount_type: coupon.discount_type,
      discount_value: coupon.discount_value.toString(),
      min_order_amount: coupon.min_order_amount?.toString() || "0",
      max_discount: coupon.max_discount?.toString() || "",
      valid_from: coupon.valid_from ? coupon.valid_from.toString().slice(0, 10) : todayStr,
      valid_until: coupon.valid_until ? coupon.valid_until.toString().slice(0, 10) : ninetyDaysStr,
      usage_limit: coupon.usage_limit?.toString() || "",
      is_active: coupon.is_active,
    })
    setIsAddDialogOpen(true)
  }

  const handleUpdateCoupon = async () => {
    if (!editingCoupon) return

    const code = formData.code.trim().toUpperCase()
    const discountVal = Number.parseFloat(formData.discount_value)

    if (!code) {
      toast({
        title: "Validation Error",
        description: "Please enter a coupon code",
        variant: "destructive",
      })
      return
    }

    if (isNaN(discountVal) || discountVal <= 0) {
      toast({
        title: "Validation Error",
        description: "Please enter a valid discount value greater than 0",
        variant: "destructive",
      })
      return
    }

    const todayStr = getTodayStr()
    const ninetyDaysStr = get90DaysStr()

    try {
      const couponData = {
        id: editingCoupon.id,
        code,
        name: formData.name.trim() || code,
        description: formData.description.trim() || `${code} Special Offer`,
        discount_type: formData.discount_type,
        discount_value: discountVal,
        min_order_amount: formData.min_order_amount ? Number.parseFloat(formData.min_order_amount) || 0 : 0,
        max_discount: formData.max_discount ? Number.parseFloat(formData.max_discount) : undefined,
        valid_from: formData.valid_from ? formData.valid_from.slice(0, 10) : todayStr,
        valid_until: formData.valid_until ? formData.valid_until.slice(0, 10) : ninetyDaysStr,
        usage_limit: formData.usage_limit ? Number.parseInt(formData.usage_limit) : undefined,
        is_active: formData.is_active,
      }

      const response = await fetch("/api/coupons", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(couponData),
      })

      const data = await response.json()
      if (data.success) {
        await fetchCoupons() // Refresh the list
        setEditingCoupon(null)
        resetForm()
        setIsAddDialogOpen(false)
        toast({
          title: "Success",
          description: "Coupon updated successfully!",
        })
      } else {
        throw new Error(data.error || "Failed to update coupon")
      }
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to update coupon",
        variant: "destructive",
      })
    }
  }

  const handleDeleteCoupon = async (couponId: number) => {
    try {
      const response = await fetch(`/api/coupons?id=${couponId}`, {
        method: "DELETE",
      })

      const data = await response.json()
      if (data.success) {
        await fetchCoupons() // Refresh the list
        toast({
          title: "Success",
          description: "Coupon deleted successfully!",
        })
      } else {
        throw new Error(data.error || "Failed to delete coupon")
      }
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to delete coupon",
        variant: "destructive",
      })
    }
  }

  const handleToggleActive = async (couponId: number, newActive: boolean) => {
    // Optimistic update
    setCoupons((prev) => prev.map((c) => (c.id === couponId ? { ...c, is_active: newActive } : c)))
    try {
      const response = await fetch("/api/coupons", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: couponId, is_active: newActive }),
      })
      const data = await response.json()
      if (!data.success) {
        throw new Error(data.error || "Failed to update coupon")
      }
      toast({
        title: "Success",
        description: `Coupon ${newActive ? "activated" : "deactivated"} successfully!`,
      })
    } catch (error: any) {
      // Revert optimistic update
      setCoupons((prev) => prev.map((c) => (c.id === couponId ? { ...c, is_active: !newActive } : c)))
      toast({
        title: "Error",
        description: error.message || "Failed to toggle coupon status",
        variant: "destructive",
      })
    }
  }

  const resetForm = () => {
    setFormData({
      code: "",
      name: "",
      description: "",
      discount_type: "percentage",
      discount_value: "",
      min_order_amount: "0",
      max_discount: "",
      valid_from: getTodayStr(),
      valid_until: get90DaysStr(),
      usage_limit: "",
      is_active: true,
    })
  }

  const isExpired = (validUntil: string) => new Date(validUntil) < new Date()

  const filteredCoupons = coupons.filter((coupon) => {
    const q = searchTerm.toLowerCase()
    const matchesSearch =
      !q ||
      coupon.code.toLowerCase().includes(q) ||
      (coupon.name || "").toLowerCase().includes(q) ||
      (coupon.description || "").toLowerCase().includes(q)
    const expired = isExpired(coupon.valid_until)
    const matchesStatus =
      statusFilter === "all" ||
      (statusFilter === "active" && coupon.is_active && !expired) ||
      (statusFilter === "inactive" && !coupon.is_active) ||
      (statusFilter === "expired" && expired)
    return matchesSearch && matchesStatus
  })

  const exportCsv = () => {
    const headers = ["Code", "Name", "Type", "Value", "Min Order", "Used", "Limit", "Valid Until", "Status"]
    const rows = filteredCoupons.map((c) => [
      c.code,
      `"${(c.name || "").replace(/"/g, '""')}"`,
      c.discount_type,
      c.discount_value,
      c.min_order_amount,
      c.used_count,
      c.usage_limit || "Unlimited",
      c.valid_until,
      c.is_active ? "Active" : "Inactive",
    ])
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n")
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `coupons-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (loading) {
    return <PageLoader fullScreen label="Loading coupons..." />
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
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Coupons & Promo Codes</h1>
            <p className="text-sm text-muted-foreground">
              Create and manage discount coupons to boost sales and attract more clients
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-xs font-medium text-slate-700">
            {connectionStatus === "connected" ? (
              <Wifi className="w-3.5 h-3.5 text-emerald-600" />
            ) : connectionStatus === "connecting" ? (
              <RefreshCw className="w-3.5 h-3.5 text-blue-600 animate-spin" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-rose-600" />
            )}
            <span>{coupons.length} coupons</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={fetchCoupons}
            disabled={connectionStatus === "connecting"}
            className="h-9 gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${connectionStatus === "connecting" ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={exportCsv}>
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
          <Button
            size="sm"
            className="h-9 gap-1.5"
            onClick={() => {
              resetForm()
              setEditingCoupon(null)
              setIsAddDialogOpen(true)
            }}
          >
            <Plus className="w-4 h-4" />
            Add Coupon
          </Button>
        </div>
      </div>

      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
              <DialogContent className="max-w-2xl">
                <DialogHeader>
                  <DialogTitle>{editingCoupon ? "Edit Coupon" : "Add New Coupon"}</DialogTitle>
                </DialogHeader>
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="code">Coupon Code *</Label>
                      <Input
                        id="code"
                        value={formData.code}
                        onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                        placeholder="WELCOME20"
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="name">Coupon Name (Optional)</Label>
                      <Input
                        id="name"
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        placeholder="Welcome Offer"
                      />
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="description">Description (Optional)</Label>
                    <Textarea
                      id="description"
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      placeholder="Describe the coupon offer (e.g. 20% off on all services)"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <Label htmlFor="discount_type">Discount Type *</Label>
                      <Select
                        value={formData.discount_type}
                        onValueChange={(value: "percentage" | "fixed") =>
                          setFormData({ ...formData, discount_type: value })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="percentage">Percentage (%)</SelectItem>
                          <SelectItem value="fixed">Fixed Amount (₹)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="discount_value">
                        Discount {formData.discount_type === "percentage" ? "(%)" : "(₹)"} *
                      </Label>
                      <Input
                        id="discount_value"
                        type="number"
                        value={formData.discount_value}
                        onChange={(e) => setFormData({ ...formData, discount_value: e.target.value })}
                        placeholder={formData.discount_type === "percentage" ? "20" : "500"}
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="min_order_amount">Minimum Spend (₹)</Label>
                      <Input
                        id="min_order_amount"
                        type="number"
                        value={formData.min_order_amount}
                        onChange={(e) => setFormData({ ...formData, min_order_amount: e.target.value })}
                        placeholder="0"
                      />
                    </div>
                  </div>

                  {formData.discount_type === "percentage" && (
                    <div>
                      <Label htmlFor="max_discount">Max Discount (₹)</Label>
                      <Input
                        id="max_discount"
                        type="number"
                        value={formData.max_discount}
                        onChange={(e) => setFormData({ ...formData, max_discount: e.target.value })}
                        placeholder="500"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="valid_from">Valid From</Label>
                      <Input
                        id="valid_from"
                        type="date"
                        value={formData.valid_from}
                        onChange={(e) => setFormData({ ...formData, valid_from: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label htmlFor="valid_until">Valid Until</Label>
                      <Input
                        id="valid_until"
                        type="date"
                        value={formData.valid_until}
                        onChange={(e) => setFormData({ ...formData, valid_until: e.target.value })}
                      />
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="usage_limit">Usage Limit</Label>
                    <Input
                      id="usage_limit"
                      type="number"
                      value={formData.usage_limit}
                      onChange={(e) => setFormData({ ...formData, usage_limit: e.target.value })}
                      placeholder="100"
                    />
                  </div>

                  <div className="flex items-center space-x-2">
                    <Switch
                      id="active"
                      checked={formData.is_active}
                      onCheckedChange={(checked) => setFormData({ ...formData, is_active: checked })}
                    />
                    <Label htmlFor="active">Active Coupon</Label>
                  </div>

                  <div className="flex space-x-2">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setIsAddDialogOpen(false)
                        setEditingCoupon(null)
                        resetForm()
                      }}
                      className="flex-1"
                    >
                      Cancel
                    </Button>
                    <Button onClick={editingCoupon ? handleUpdateCoupon : handleAddCoupon} className="flex-1">
                      {editingCoupon ? "Update" : "Create"} Coupon
                    </Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Coupons</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">{coupons.length}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Ticket className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Active Coupons</p>
              <p className="text-2xl font-bold tracking-tight text-emerald-600 mt-0.5">
                {coupons.filter((c) => c.is_active).length}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Redemptions</p>
              <p className="text-2xl font-bold tracking-tight text-purple-600 mt-0.5">
                {coupons.reduce((sum, c) => sum + c.used_count, 0)}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
              <IndianRupee className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Expired</p>
              <p className="text-2xl font-bold tracking-tight text-rose-600 mt-0.5">
                {coupons.filter((c) => isExpired(c.valid_until)).length}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <Calendar className="h-5 w-5" />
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
                { key: "all", label: `All (${coupons.length})` },
                { key: "active", label: "Active" },
                { key: "inactive", label: "Inactive" },
                { key: "expired", label: "Expired" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  statusFilter === tab.key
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
              placeholder="Search coupon code or name..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 h-9"
            />
          </div>
        </div>
      </Card>

          {/* Coupons Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredCoupons.map((coupon) => (
              <Card key={coupon.id} className="hover:shadow-lg transition-shadow">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <CardTitle className="text-lg font-bold text-blue-600">{coupon.code}</CardTitle>
                      <p className="text-sm text-gray-600 mt-1">{coupon.name}</p>
                      <div className="flex items-center gap-2 mt-2">
                        <Badge variant={coupon.is_active ? "default" : "secondary"}>
                          {coupon.is_active ? "Active" : "Inactive"}
                        </Badge>
                        {isExpired(coupon.valid_until) && <Badge variant="destructive">Expired</Badge>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={coupon.is_active}
                        onCheckedChange={(checked) => handleToggleActive(coupon.id, checked)}
                        aria-label={coupon.is_active ? "Deactivate coupon" : "Activate coupon"}
                      />
                      <Button variant="ghost" size="sm" onClick={() => handleEditCoupon(coupon)}>
                        <Edit className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteCoupon(coupon.id)}
                        className="text-red-600 hover:text-red-700"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-gray-600 mb-4">{coupon.description}</p>

                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-gray-600">Discount</span>
                      <div className="flex items-center gap-1">
                        {coupon.discount_type === "percentage" ? (
                          <Percent className="w-3 h-3 text-green-600" />
                        ) : (
                          <IndianRupee className="w-3 h-3 text-green-600" />
                        )}
                        <span className="font-semibold text-green-600">
                          {coupon.discount_type === "percentage"
                            ? `${coupon.discount_value}%`
                            : formatCurrency(coupon.discount_value)}
                        </span>
                      </div>
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-sm text-gray-600">Min Amount</span>
                      <span className="text-sm font-medium">{formatCurrency(coupon.min_order_amount)}</span>
                    </div>

                    {coupon.max_discount && (
                      <div className="flex justify-between items-center">
                        <span className="text-sm text-gray-600">Max Discount</span>
                        <span className="text-sm font-medium">{formatCurrency(coupon.max_discount)}</span>
                      </div>
                    )}

                    <div className="flex justify-between items-center">
                      <span className="text-sm text-gray-600">Usage</span>
                      <span className="text-sm font-medium">
                        {coupon.used_count}/{coupon.usage_limit || "∞"}
                      </span>
                    </div>

                    {coupon.valid_from && coupon.valid_until && (
                      <div className="space-y-1">
                        <div className="flex justify-between items-center text-xs text-gray-500">
                          <span>Valid From:</span>
                          <span>{new Date(coupon.valid_from).toLocaleDateString()}</span>
                        </div>
                        <div className="flex justify-between items-center text-xs text-gray-500">
                          <span>Valid Until:</span>
                          <span>{new Date(coupon.valid_until).toLocaleDateString()}</span>
                        </div>
                      </div>
                    )}

                    {/* Usage Progress */}
                    {coupon.usage_limit && coupon.usage_limit > 0 && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs text-gray-500">
                          <span>Usage Progress</span>
                          <span>{Math.round((coupon.used_count / coupon.usage_limit) * 100)}%</span>
                        </div>
                        <div className="w-full bg-gray-200 rounded-full h-2">
                          <div
                            className="bg-blue-500 h-2 rounded-full transition-all duration-300"
                            style={{ width: `${Math.min((coupon.used_count / coupon.usage_limit) * 100, 100)}%` }}
                          ></div>
                        </div>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {filteredCoupons.length === 0 && (
            <Card className="py-0 gap-0 shadow-sm">
              <CardContent className="p-12 text-center">
                <div className="h-12 w-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
                  <Ticket className="h-6 w-6" />
                </div>
                <h3 className="text-sm font-semibold text-slate-900 mb-1">No Coupons Found</h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto mb-4">
                  {coupons.length === 0
                    ? "Create your first promo code or seasonal discount to boost repeat bookings."
                    : "No coupons match your search or status filter."}
                </p>
                <Button
                  size="sm"
                  onClick={() => {
                    resetForm()
                    setEditingCoupon(null)
                    setIsAddDialogOpen(true)
                  }}
                >
                  <Plus className="w-4 h-4 mr-1.5" />
                  Create First Coupon
                </Button>
              </CardContent>
            </Card>
          )}
    </div>
  )
}
