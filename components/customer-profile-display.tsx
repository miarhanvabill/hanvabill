// components/customer-profile-display.tsx
"use client"

import Link from "next/link"
import {
  ArrowLeft,
  Edit,
  Phone,
  Mail,
  MapPin,
  Calendar,
  IndianRupee,
  Star,
  Clock,
  User,
  CreditCard,
  Gift,
  TrendingUp,
  Crown,
  Award,
  Package,
  Wallet,
  Plus,
} from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Tabs, TabsList, TabsContent, TabsTrigger } from "@/components/ui/tabs"
import { useState } from "react"
import type { Customer } from "@/app/actions/customers"
import type { Booking, Invoice } from "@/app/actions/bookings"
import type { Staff } from "@/app/actions/staff"
import { formatCurrency } from "@/lib/currency"
import { freezeMembership, unfreezeMembership } from "@/app/actions/memberships"
import { topUpWallet } from "@/app/actions/wallet"
import { toast } from "@/hooks/use-toast"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

interface CustomerProfileDisplayProps {
  customer: Customer
  bookings: Booking[]
  invoices: Invoice[]
  activeMembership?: any
  staffList?: Staff[]
  packages?: any[]
  loyaltyData?: {
    customer_id: number
    current_points: number
    total_redeemed: number
    lifetime_spending: number
    tier?: string
    tier_name?: string
    earn_multiplier?: number
    badge_color?: string
  } | null
  walletData?: {
    customerId: number
    customerName: string
    balance: number
    totalCredited: number
    totalDebited: number
    transactionCount: number
    recentTransactions: Array<{
      id: string
      transactionType: "credit" | "debit"
      amount: number
      balanceAfter: number
      description: string
      referenceType?: string
      createdAt: string
    }>
  } | null
}

const getStatusColor = (status: string) => {
  switch (status) {
    case "vip":
      return "bg-purple-100 text-purple-800"
    case "active":
      return "bg-green-100 text-green-800"
    case "inactive":
      return "bg-red-100 text-red-800"
    default:
      return "bg-gray-100 text-gray-800"
  }
}

export function CustomerProfileDisplay({
  customer,
  bookings,
  invoices,
  activeMembership,
  staffList = [],
  packages = [],
  loyaltyData = null,
  walletData = null,
}: CustomerProfileDisplayProps) {
  const formatDate = (dateString: string) => new Date(dateString).toLocaleDateString()

  const [isFreezeDialogOpen, setIsFreezeDialogOpen] = useState(false)
  const [freezeDate, setFreezeDate] = useState("")
  const [freezeReason, setFreezeReason] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isTransferDialogOpen, setIsTransferDialogOpen] = useState(false)
  const [transferPackageId, setTransferPackageId] = useState<number | null>(null)
  const [transferToCustomerId, setTransferToCustomerId] = useState("")

  const [isTopUpDialogOpen, setIsTopUpDialogOpen] = useState(false)
  const [topUpAmount, setTopUpAmount] = useState("")
  const [topUpMethod, setTopUpMethod] = useState("cash")
  const [topUpNotes, setTopUpNotes] = useState("")
  const [isToppingUp, setIsToppingUp] = useState(false)

  const handleTopUpSubmit = async () => {
    const amt = parseFloat(topUpAmount)
    if (isNaN(amt) || amt <= 0) {
      toast({
        title: "Invalid Amount",
        description: "Please enter a valid amount greater than 0.",
        variant: "destructive",
      })
      return
    }
    setIsToppingUp(true)
    try {
      const res = await topUpWallet(customer.id, amt, topUpMethod, topUpNotes || "Manual wallet credit")
      if (res.success) {
        toast({
          title: "Wallet Top-up Successful",
          description: `Credited ${formatCurrency(amt)} to ${customer.full_name}'s wallet.`,
        })
        setIsTopUpDialogOpen(false)
        setTopUpAmount("")
        setTopUpNotes("")
        window.location.reload()
      } else {
        toast({
          title: "Top-up Failed",
          description: res.error || "Failed to top up wallet",
          variant: "destructive",
        })
      }
    } catch (err: any) {
      toast({
        title: "Top-up Failed",
        description: err.message || "An error occurred",
        variant: "destructive",
      })
    } finally {
      setIsToppingUp(false)
    }
  }

  const handleTransferPackage = async () => {
    if (!transferPackageId || !transferToCustomerId) return
    setIsSubmitting(true)
    try {
      const { transferPackage } = await import("@/app/actions/customer-packages")
      await transferPackage(transferPackageId, Number(transferToCustomerId))
      setIsTransferDialogOpen(false)
      window.location.reload()
    } catch (e) {
      console.error(e)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleFreeze = async () => {
    if (!freezeDate || !freezeReason) return
    setIsSubmitting(true)
    try {
      await freezeMembership(activeMembership.id, freezeDate, freezeReason)
      setIsFreezeDialogOpen(false)
      window.location.reload()
    } catch (e) {
      console.error(e)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleUnfreeze = async () => {
    setIsSubmitting(true)
    try {
      await unfreezeMembership(activeMembership.id)
      window.location.reload()
    } catch (e) {
      console.error(e)
    } finally {
      setIsSubmitting(false)
    }
  }

  const totalSpent = bookings.reduce(
    (sum, b) => sum + (b.status === "completed" || b.status === "confirmed" ? b.total_amount : 0),
    0,
  )
  const totalVisits = bookings.filter((b) => b.status === "completed" || b.status === "confirmed").length
  const completedBookingsWithRating = bookings.filter((b) => b.status === "completed" && b.rating !== null)
  const averageRating =
    completedBookingsWithRating.length > 0
      ? completedBookingsWithRating.reduce((sum, b) => sum + (b.rating || 0), 0) / completedBookingsWithRating.length
      : 0

  const serviceCounts: { [key: string]: number } = {}
  bookings.forEach((b) => {
    if (b.status === "completed" || b.status === "confirmed") {
      serviceCounts[b.service_name] = (serviceCounts[b.service_name] || 0) + 1
    }
  })
  const sortedServices = Object.entries(serviceCounts).sort(([, countA], [, countB]) => countB - countA)
  const preferredServices = sortedServices.slice(0, 3).map(([service]) => service)
  const preferredStaffObj = staffList.find(s => s.id === customer.preferred_staff_id)
  let preferredStaffName = preferredStaffObj?.name
  if (!preferredStaffName && bookings.length > 0) {
    const staffCounts: { [key: string]: number } = {}
    bookings.forEach((b) => {
      if (b.staff_name && (b.status === "completed" || b.status === "confirmed")) {
        staffCounts[b.staff_name] = (staffCounts[b.staff_name] || 0) + 1
      }
    })
    const mostBookedStaff = Object.entries(staffCounts).sort((a, b) => b[1] - a[1])[0]
    if (mostBookedStaff) {
      preferredStaffName = `${mostBookedStaff[0]} (Most Visited)`
    }
  }

  return (
    <div className="flex-1 flex flex-col">
      <header className="px-6 py-4 border-b bg-white">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <Link href="/customers" className="flex items-center gap-2 text-sm font-medium text-gray-600 hover:text-gray-900">
            <ArrowLeft className="h-4 w-4" />
            Back to Customers
          </Link>
          <Button asChild size="sm">
            <Link href={`/customers/${customer.id}/edit`}>
              <Edit className="h-4 w-4 mr-2" />
              Edit Profile
            </Link>
          </Button>
        </div>
      </header>

      <main className="flex-1 p-6 bg-gray-50">
        <div className="max-w-7xl mx-auto space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            <div className="lg:col-span-1 space-y-6">
              <Card className="py-0 gap-0 shadow-sm overflow-hidden">
                <div className="bg-gradient-to-b from-slate-50/90 to-white px-5 pt-6 pb-4 border-b text-center">
                  <Avatar className="h-20 w-20 mx-auto ring-4 ring-white shadow-sm">
                    <AvatarImage
                      src={`https://api.dicebear.com/7.x/initials/svg?seed=${customer.full_name || "Unknown"}`}
                      alt={customer.full_name || "Customer Avatar"}
                    />
                    <AvatarFallback className="text-xl font-semibold">
                      {customer.full_name
                        .split(" ")
                        .map((n) => n[0])
                        .join("")}
                    </AvatarFallback>
                  </Avatar>
                  <h2 className="text-lg font-bold tracking-tight text-gray-900 mt-3">{customer.full_name}</h2>
                  <div className="flex items-center justify-center gap-2 mt-1.5">
                    <Badge className={getStatusColor("active")}>Active</Badge>
                    <span className="text-xs text-muted-foreground">Joined {formatDate(customer.created_at)}</span>
                  </div>
                </div>

                <CardContent className="p-5 space-y-4">
                  <div className="space-y-2.5 text-sm">
                    <div className="flex items-center gap-2.5">
                      <Phone className="h-4 w-4 text-slate-400 shrink-0" />
                      {customer.phone_number ? (
                        <a href={`tel:${customer.phone_number}`} className="font-medium text-gray-900 hover:underline">
                          {customer.phone_number}
                        </a>
                      ) : (
                        <span className="text-gray-400 italic">No phone</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Mail className="h-4 w-4 text-slate-400 shrink-0" />
                      {customer.email ? (
                        <a href={`mailto:${customer.email}`} className="text-gray-700 hover:underline truncate">
                          {customer.email}
                        </a>
                      ) : (
                        <span className="text-gray-400 italic">No email</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5">
                      <MapPin className="h-4 w-4 text-slate-400 shrink-0" />
                      <span className={customer.address ? "text-gray-700" : "text-gray-400 italic"}>
                        {customer.address || "No address"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Calendar className="h-4 w-4 text-slate-400 shrink-0" />
                      <span className={customer.date_of_birth ? "text-gray-700" : "text-gray-400 italic"}>
                        {customer.date_of_birth ? `Born ${formatDate(customer.date_of_birth)}` : "Birthday not set"}
                      </span>
                    </div>
                  </div>

                  <div className="pt-3.5 border-t">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                      Preferred Services
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {preferredServices.length > 0 ? (
                        preferredServices.map((service, index) => (
                          <Badge key={index} variant="outline" className="text-xs font-medium bg-slate-50/70">
                            {service}
                          </Badge>
                        ))
                      ) : (
                        <p className="text-xs text-muted-foreground italic">No preferred services yet</p>
                      )}
                    </div>
                  </div>

                  <div className="pt-3.5 border-t">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                      Preferred Stylist
                    </p>
                    {preferredStaffName ? (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-xs font-medium text-slate-800">
                        <User className="h-3.5 w-3.5 text-slate-500" />
                        <span>{preferredStaffName}</span>
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground italic">None assigned</p>
                    )}
                  </div>

                  <div className="pt-3.5 border-t">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                      Tags
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {customer.tags && customer.tags.length > 0 ? (
                        customer.tags.map((tag, index) => (
                          <Badge key={index} variant="secondary" className="text-xs">
                            {tag}
                          </Badge>
                        ))
                      ) : (
                        <p className="text-xs text-muted-foreground italic">No tags</p>
                      )}
                    </div>
                  </div>

                  <div className="pt-3.5 border-t">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                      Notes
                    </p>
                    <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      {customer.notes || <span className="text-muted-foreground italic">No notes added</span>}
                    </div>
                  </div>
                </CardContent>
              </Card>

              {activeMembership ? (
                <Card className={`border-amber-200 ${activeMembership.frozen_until ? 'bg-blue-50/50' : 'bg-amber-50/50'}`}>
                  <CardHeader className="pb-2">
                    <div className="flex justify-between items-start">
                      <CardTitle className="text-base flex items-center text-amber-700">
                        <Crown className="h-5 w-5 mr-2" />
                        Active Membership
                      </CardTitle>
                      {activeMembership.frozen_until ? (
                        <Badge variant="secondary" className="bg-blue-100 text-blue-800">
                          Frozen until {formatDate(activeMembership.frozen_until)}
                        </Badge>
                      ) : null}
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      <div>
                        <div className="font-semibold text-lg text-amber-900">{activeMembership.plan_name}</div>
                        <div className="text-sm text-amber-700/80 mt-1">
                          Valid until: {formatDate(activeMembership.end_date)}
                        </div>
                        {(() => {
                          const daysRemaining = Math.ceil(
                            (new Date(activeMembership.end_date).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)
                          );
                          return (
                            <div className="text-xs font-medium text-amber-600 mt-0.5">
                              {daysRemaining > 0 ? `Expires in ${daysRemaining} days` : "Expired"}
                            </div>
                          );
                        })()}
                      </div>
                      
                      <div className="flex flex-col gap-2 pt-3 border-t border-amber-200">
                        <div className="flex justify-between text-sm">
                          <span className="text-amber-700/80">Usage</span>
                          <span className="font-medium text-amber-900">{activeMembership.bookings_used} times</span>
                        </div>
                        {activeMembership.discount_percentage > 0 && (
                          <div className="flex justify-between text-sm">
                            <span className="text-amber-700/80">Discount</span>
                            <Badge variant="secondary" className="bg-amber-100 text-amber-800 hover:bg-amber-100">
                              {activeMembership.discount_percentage}% Off
                            </Badge>
                          </div>
                        )}
                        <div className="mt-4 flex gap-2">
                          {activeMembership.frozen_until ? (
                            <Button variant="outline" size="sm" onClick={handleUnfreeze} disabled={isSubmitting}>
                              Unfreeze Membership
                            </Button>
                          ) : (
                            <Button variant="outline" size="sm" onClick={() => setIsFreezeDialogOpen(true)}>
                              Freeze Membership
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <Card className="bg-gray-50 border-dashed border-2">
                  <CardContent className="pt-6 flex flex-col items-center justify-center text-center">
                    <div className="bg-white p-3 rounded-full mb-3 shadow-sm">
                      <Award className="h-6 w-6 text-gray-400" />
                    </div>
                    <p className="text-sm text-gray-600 font-medium">No active membership</p>
                    <Button variant="link" className="text-xs text-blue-600 h-auto p-0 mt-1" asChild>
                      <Link href="/manage/memberships">View Plans</Link>
                    </Button>
                  </CardContent>
                </Card>
              )}
            </div>

            <div className="lg:col-span-2 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Card variant="neumorphic">
                <CardContent className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-green-700">Total Spent</p>
                    <p className="text-2xl font-bold tracking-tight mt-0.5">{formatCurrency(totalSpent)}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">Lifetime value</p>
                  </div>
                  <div className="h-9 w-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                    <IndianRupee className="h-4 w-4" />
                  </div>
                </CardContent>
              </Card>

              <Card variant="neumorphic">
                <CardContent className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-blue-700">Total Visits</p>
                    <p className="text-2xl font-bold tracking-tight mt-0.5">{totalVisits}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">Service appointments</p>
                  </div>
                  <div className="h-9 w-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <Calendar className="h-4 w-4" />
                  </div>
                </CardContent>
              </Card>

              <Card variant="neumorphic">
                <CardContent className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-purple-700">Digital Wallet</p>
                    <p className="text-2xl font-bold tracking-tight text-purple-900 mt-0.5">
                      {formatCurrency(walletData?.balance ?? customer.wallet_balance ?? 0)}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">Available balance</p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <div className="h-9 w-9 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
                      <Wallet className="h-4 w-4" />
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-6 px-2 text-[11px] text-purple-700 border-purple-200 bg-white/80 hover:bg-purple-50"
                      onClick={() => setIsTopUpDialogOpen(true)}
                    >
                      <Plus className="h-3 w-3 mr-1" />
                      Top-up
                    </Button>
                  </div>
                </CardContent>
              </Card>

              <Card variant="neumorphic">
                <CardContent className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-medium text-orange-700">Loyalty Points</p>
                      {loyaltyData?.tier_name && (
                        <Badge variant="secondary" className="bg-orange-100 text-orange-800 text-[10px] px-1.5 py-0">
                          {loyaltyData.tier_name}
                        </Badge>
                      )}
                    </div>
                    <p className="text-2xl font-bold tracking-tight text-orange-900 mt-0.5">
                      {loyaltyData?.current_points !== undefined ? loyaltyData.current_points : Math.floor(totalSpent / 100)}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {loyaltyData?.earn_multiplier && loyaltyData.earn_multiplier > 1
                        ? `${loyaltyData.earn_multiplier}x earn rate`
                        : "Reward points"}
                    </p>
                  </div>
                  <div className="h-9 w-9 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
                    <Gift className="h-4 w-4" />
                  </div>
                </CardContent>
              </Card>
              </div>

              <Card className="py-0 gap-0 shadow-sm">
                <CardContent className="p-4 sm:p-5">
                  <Tabs defaultValue="bookings" className="w-full">
              <TabsList className="grid w-full grid-cols-6">
                <TabsTrigger value="bookings" className="flex items-center gap-2">
                  <Calendar className="h-4 w-4" />
                  Bookings
                </TabsTrigger>
                <TabsTrigger value="invoices" className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4" />
                  Invoices
                </TabsTrigger>
                <TabsTrigger value="packages" className="flex items-center gap-2">
                  <Package className="h-4 w-4" />
                  Packages
                </TabsTrigger>
                <TabsTrigger value="wallet-loyalty" className="flex items-center gap-2">
                  <Wallet className="h-4 w-4" />
                  Wallet & Points
                </TabsTrigger>
                <TabsTrigger value="reviews" className="flex items-center gap-2">
                  <Star className="h-4 w-4" />
                  Reviews
                </TabsTrigger>
                <TabsTrigger value="analytics" className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4" />
                  Analytics
                </TabsTrigger>
              </TabsList>

              <TabsContent value="bookings" className="mt-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-semibold">Booking History</h3>
                    <Button asChild>
                      <Link href={`/bookings/create?customer=${customer.id}`}>
                        <Calendar className="h-4 w-4 mr-2" />
                        New Booking
                      </Link>
                    </Button>
                  </div>
                  <div className="space-y-3">
                    {bookings.length > 0 ? (
                      bookings.map((booking) => (
                        <Link key={booking.id} href={`/bookings/details/${booking.id}`}>
                          <Card className="hover:shadow-md transition-shadow cursor-pointer">
                            <CardContent className="p-4">
                              <div className="flex items-center justify-between">
                                <div className="flex-1">
                                  <div className="flex items-center justify-between mb-2">
                                    <h4 className="font-medium">{booking.service_name}</h4>
                                    <Badge
                                      variant={
                                        booking.status === "completed"
                                          ? "secondary"
                                          : booking.status === "confirmed"
                                            ? "default"
                                            : "outline"
                                      }
                                    >
                                      {booking.status}
                                    </Badge>
                                  </div>
                                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm text-gray-600">
                                    <div className="flex items-center">
                                      <Calendar className="h-3 w-3 mr-1" />
                                      {formatDate(booking.booking_date)}
                                    </div>
                                    <div className="flex items-center">
                                      <Clock className="h-3 w-3 mr-1" />
                                      {booking.booking_time}
                                    </div>
                                    <div className="flex items-center">
                                      <User className="h-3 w-3 mr-1" />
                                      Customer {booking.customer_id}
                                    </div>
                                    <div className="flex items-center">
                                      <IndianRupee className="h-3 w-3 mr-1" />
                                      {formatCurrency(booking.total_amount)}
                                    </div>
                                  </div>
                                  {booking.rating !== null && (
                                    <div className="flex items-center mt-2">
                                      <span className="text-sm text-gray-600 mr-2">Rating:</span>
                                      <div className="flex items-center">
                                        {[...Array(5)].map((_, i) => (
                                          <Star
                                            key={i}
                                            className={`h-3 w-3 ${
                                              i < booking.rating! ? "text-yellow-400 fill-current" : "text-gray-300"
                                            }`}
                                          />
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                  {booking.notes && <p className="text-sm text-gray-600 mt-2">{booking.notes}</p>}
                                </div>
                              </div>
                            </CardContent>
                          </Card>
                        </Link>
                      ))
                    ) : (
                      <p className="text-center text-gray-500">No bookings found for this customer.</p>
                    )}
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="packages" className="mt-6">
                <div className="space-y-4">
                  <h3 className="text-lg font-semibold">Customer Packages</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {packages.length > 0 ? (
                      packages.map((pkg) => (
                        <Card key={pkg.id}>
                          <CardContent className="p-4">
                            <div className="flex justify-between items-start mb-2">
                              <div>
                                <h4 className="font-semibold">{pkg.package_name || "Unknown Package"}</h4>
                                <p className="text-sm text-gray-500">
                                  Expires: {pkg.expires_at ? formatDate(pkg.expires_at) : "Never"}
                                </p>
                              </div>
                              {pkg.is_transferable && (
                                <Button 
                                  variant="outline" 
                                  size="sm" 
                                  onClick={() => {
                                    setTransferPackageId(pkg.id)
                                    setIsTransferDialogOpen(true)
                                  }}
                                >
                                  Transfer
                                </Button>
                              )}
                            </div>
                            <div className="mt-4">
                              <h5 className="text-sm font-medium mb-1">Services</h5>
                              <ul className="text-sm space-y-1">
                                {pkg.remaining_services?.map((rs: any, i: number) => (
                                  <li key={i} className="flex justify-between">
                                    <span>Service ID: {rs.service_id}</span>
                                    <span>{rs.quantity} remaining</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </CardContent>
                        </Card>
                      ))
                    ) : (
                      <p className="text-center text-gray-500 col-span-full">No packages found for this customer.</p>
                    )}
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="invoices" className="mt-6">
                <div className="space-y-4">
                  <h3 className="text-lg font-semibold">Invoice History</h3>
                  <div className="overflow-x-auto">
                    {invoices.length > 0 ? (
                      <table className="w-full">
                        <thead className="bg-gray-50 border-b">
                          <tr>
                            <th className="text-left p-4 font-medium">Invoice #</th>
                            <th className="text-left p-4 font-medium">Date</th>
                            <th className="text-left p-4 font-medium">Amount</th>
                            <th className="text-left p-4 font-medium">Method</th>
                            <th className="text-left p-4 font-medium">Status</th>
                            <th className="text-left p-4 font-medium">Booking ID</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {invoices.map((invoice) => (
                            <tr key={invoice.id} className="hover:bg-gray-50">
                              <td className="p-4">{invoice.invoice_number}</td>
                              <td className="p-4">{formatDate(invoice.invoice_date)}</td>
                              <td className="p-4 font-semibold text-green-600">{formatCurrency(invoice.amount)}</td>
                              <td className="p-4">{invoice.payment_method}</td>
                              <td className="p-4">
                                <Badge variant={invoice.status === "completed" || invoice.status === "paid" ? "secondary" : "outline"}>
                                  {invoice.status}
                                </Badge>
                              </td>
                              <td className="p-4">
                                <Button variant="ghost" size="sm" asChild>
                                  <Link href={`/bookings/details/${invoice.booking_id}`}>{invoice.booking_id}</Link>
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <p className="text-center text-gray-500">No invoices found for this customer.</p>
                    )}
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="wallet-loyalty" className="mt-6">
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Wallet Card */}
                    <Card className="border-purple-100 bg-purple-50/20">
                      <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <div className="flex items-center gap-2">
                          <div className="p-2 rounded-lg bg-purple-100 text-purple-700">
                            <Wallet className="h-5 w-5" />
                          </div>
                          <div>
                            <CardTitle className="text-base text-purple-950">Prepaid Wallet</CardTitle>
                            <p className="text-xs text-muted-foreground">Store credit for fast checkout</p>
                          </div>
                        </div>
                        <Button size="sm" onClick={() => setIsTopUpDialogOpen(true)}>
                          <Plus className="h-4 w-4 mr-1" />
                          Top-Up Balance
                        </Button>
                      </CardHeader>
                      <CardContent className="pt-2">
                        <div className="text-3xl font-bold text-purple-900 mb-4">
                          {formatCurrency(walletData?.balance ?? customer.wallet_balance ?? 0)}
                        </div>
                        <div className="grid grid-cols-2 gap-2 pt-3 border-t border-purple-100 text-sm">
                          <div>
                            <span className="text-xs text-gray-500">Total Credited:</span>
                            <p className="font-semibold text-green-700">{formatCurrency(walletData?.totalCredited ?? 0)}</p>
                          </div>
                          <div>
                            <span className="text-xs text-gray-500">Total Spent:</span>
                            <p className="font-semibold text-gray-800">{formatCurrency(walletData?.totalDebited ?? 0)}</p>
                          </div>
                        </div>
                      </CardContent>
                    </Card>

                    {/* Loyalty Card */}
                    <Card className="border-orange-100 bg-orange-50/20">
                      <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <div className="flex items-center gap-2">
                          <div className="p-2 rounded-lg bg-orange-100 text-orange-700">
                            <Gift className="h-5 w-5" />
                          </div>
                          <div>
                            <CardTitle className="text-base text-orange-950">Loyalty Rewards</CardTitle>
                            <p className="text-xs text-muted-foreground">Points accrued on completed visits</p>
                          </div>
                        </div>
                        {loyaltyData?.tier_name && (
                          <Badge variant="outline" className="border-orange-300 text-orange-800 bg-orange-50">
                            Tier: {loyaltyData.tier_name}
                          </Badge>
                        )}
                      </CardHeader>
                      <CardContent className="pt-2">
                        <div className="text-3xl font-bold text-orange-900 mb-4">
                          {(loyaltyData?.current_points ?? 0).toLocaleString()} <span className="text-base font-normal text-orange-700">pts</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 pt-3 border-t border-orange-100 text-sm">
                          <div>
                            <span className="text-xs text-gray-500">Lifetime Redeemed:</span>
                            <p className="font-semibold text-gray-800">{(loyaltyData?.total_redeemed ?? 0).toLocaleString()} pts</p>
                          </div>
                          <div>
                            <span className="text-xs text-gray-500">Earn Multiplier:</span>
                            <p className="font-semibold text-purple-700">{loyaltyData?.earn_multiplier ?? 1}x</p>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </div>

                  {/* Wallet Ledger Table */}
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Wallet Ledger & Transactions</CardTitle>
                    </CardHeader>
                    <CardContent>
                      {walletData?.recentTransactions && walletData.recentTransactions.length > 0 ? (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead className="bg-gray-50 border-b">
                              <tr>
                                <th className="text-left p-3 font-medium">Date</th>
                                <th className="text-left p-3 font-medium">Type</th>
                                <th className="text-left p-3 font-medium">Amount</th>
                                <th className="text-left p-3 font-medium">Balance After</th>
                                <th className="text-left p-3 font-medium">Description</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y">
                              {walletData.recentTransactions.map((tx) => (
                                <tr key={tx.id} className="hover:bg-gray-50">
                                  <td className="p-3 text-gray-600">{formatDate(tx.createdAt)}</td>
                                  <td className="p-3">
                                    <Badge variant={tx.transactionType === "credit" ? "default" : "secondary"}>
                                      {tx.transactionType === "credit" ? "+ Credit" : "- Debit"}
                                    </Badge>
                                  </td>
                                  <td className={`p-3 font-semibold ${tx.transactionType === "credit" ? "text-green-600" : "text-gray-900"}`}>
                                    {tx.transactionType === "credit" ? "+" : "-"}{formatCurrency(tx.amount)}
                                  </td>
                                  <td className="p-3 font-medium text-gray-700">{formatCurrency(tx.balanceAfter)}</td>
                                  <td className="p-3 text-gray-600">{tx.description}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="text-center py-6 text-sm text-gray-500">
                          No wallet transactions yet. Use &quot;+ Top-Up Balance&quot; above to load funds.
                        </p>
                      )}
                    </CardContent>
                  </Card>
                </div>
              </TabsContent>

              <TabsContent value="reviews" className="mt-6">
                <div className="space-y-4">
                  <h3 className="text-lg font-semibold">Customer Reviews</h3>
                  <div className="space-y-3">
                    {completedBookingsWithRating.length > 0 ? (
                      completedBookingsWithRating.map((booking) => (
                        <Card key={booking.id}>
                          <CardContent className="p-4">
                            <div className="flex items-start justify-between mb-2">
                              <div>
                                <h4 className="font-medium">{booking.service_name}</h4>
                                <p className="text-sm text-gray-600">
                                  {formatDate(booking.booking_date)} • {booking.staff_name}
                                </p>
                              </div>
                              <div className="flex items-center">
                                {[...Array(5)].map((_, i) => (
                                  <Star
                                    key={i}
                                    className={`h-4 w-4 ${
                                      i < booking.rating! ? "text-yellow-400 fill-current" : "text-gray-300"
                                    }`}
                                  />
                                ))}
                              </div>
                            </div>
                            {booking.notes && <p className="text-sm text-gray-700">{booking.notes}</p>}
                          </CardContent>
                        </Card>
                      ))
                    ) : (
                      <p className="text-center text-gray-500">No reviews found for this customer.</p>
                    )}
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="analytics" className="mt-6">
                <div className="space-y-6">
                  <h3 className="text-lg font-semibold">Customer Analytics</h3>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <Card>
                      <CardHeader>
                        <CardTitle className="text-base">Spending Pattern</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div className="space-y-3">
                          <div className="flex justify-between">
                            <span className="text-sm">Average per visit</span>
                            <span className="font-medium">
                              {totalVisits > 0 ? formatCurrency(totalSpent / totalVisits) : formatCurrency(0)}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-sm">Last visit</span>
                            <span className="font-medium">
                              {bookings.length > 0 ? formatDate(bookings[0].booking_date) : "N/A"}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-sm">Visit frequency</span>
                            <span className="font-medium">N/A</span>
                          </div>
                        </div>
                      </CardContent>
                    </Card>

                    <Card>
                      <CardHeader>
                        <CardTitle className="text-base">Service Preferences</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div className="space-y-3">
                          {sortedServices.length > 0 ? (
                            sortedServices.map(([service, count], index) => {
                              const percentage = (count / totalVisits) * 100
                              return (
                                <div key={index} className="space-y-1">
                                  <div className="flex justify-between text-sm">
                                    <span>{service}</span>
                                    <span>{count} times</span>
                                  </div>
                                  <div className="w-full bg-gray-200 rounded-full h-2">
                                    <div
                                      className="bg-blue-500 h-2 rounded-full"
                                      style={{ width: `${percentage}%` }}
                                    ></div>
                                  </div>
                                </div>
                              )
                            })
                          ) : (
                            <p className="text-sm text-gray-600">No service data available.</p>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                </div>
              </TabsContent>
                  </Tabs>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </main>

      <Dialog open={isFreezeDialogOpen} onOpenChange={setIsFreezeDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Freeze Membership</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="freezeDate">Freeze Until</Label>
              <Input
                id="freezeDate"
                type="date"
                value={freezeDate}
                onChange={(e) => setFreezeDate(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="freezeReason">Reason</Label>
              <Input
                id="freezeReason"
                type="text"
                placeholder="E.g., Traveling, Medical"
                value={freezeReason}
                onChange={(e) => setFreezeReason(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsFreezeDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleFreeze} disabled={isSubmitting || !freezeDate || !freezeReason}>
              Confirm Freeze
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isTransferDialogOpen} onOpenChange={setIsTransferDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Transfer Package</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="transferToCustomerId">Transfer to Customer ID</Label>
              <Input
                id="transferToCustomerId"
                type="number"
                placeholder="Enter Customer ID"
                value={transferToCustomerId}
                onChange={(e) => setTransferToCustomerId(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsTransferDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleTransferPackage} disabled={isSubmitting || !transferToCustomerId}>
              Transfer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isTopUpDialogOpen} onOpenChange={setIsTopUpDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Top-Up Customer Wallet</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="topUpAmount">Amount (₹) *</Label>
              <Input
                id="topUpAmount"
                type="number"
                min="1"
                step="any"
                placeholder="e.g. 1000"
                value={topUpAmount}
                onChange={(e) => setTopUpAmount(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="topUpMethod">Payment Method</Label>
              <Select value={topUpMethod} onValueChange={setTopUpMethod}>
                <SelectTrigger id="topUpMethod">
                  <SelectValue placeholder="Select payment method" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="upi">UPI / QR Code</SelectItem>
                  <SelectItem value="card">Debit / Credit Card</SelectItem>
                  <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                  <SelectItem value="bonus">Store Promotional Credit</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="topUpNotes">Notes / Description (Optional)</Label>
              <Input
                id="topUpNotes"
                type="text"
                placeholder="e.g. In-store cash top-up or festival offer"
                value={topUpNotes}
                onChange={(e) => setTopUpNotes(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsTopUpDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleTopUpSubmit} disabled={isToppingUp || !topUpAmount}>
              {isToppingUp ? "Processing..." : "Confirm Top-Up"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
