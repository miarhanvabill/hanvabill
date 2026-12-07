"use client"

import React, { Fragment, useState, useEffect, useTransition } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Calendar, Clock, Phone, IndianRupee, Filter, Plus, Search, CheckCircle, CheckCircle2, XCircle, Upload, Sparkles, Loader2, Activity, User, UserPlus } from "lucide-react"
import Link from "next/link"
import { createBooking, bulkUploadBookings, updateBookingStatus } from "@/app/actions/bookings"
import { getBookingsPageData, type BookingsPageData } from "@/app/actions/bookings-paginated"
import { toast } from "@/hooks/use-toast"
import { useRouter, useSearchParams } from "next/navigation"
import { BulkUploadModal } from "@/components/bulk-upload-modal"
import { bookingTemplate } from "@/lib/csv-templates"
import { useCustomerLookup } from "@/hooks/use-customer-lookup"
import { getISTDateParts } from "@/lib/report-dates"

function QuickBookModal({ onBookingCreated }: { onBookingCreated?: () => void }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [dbServices, setDbServices] = useState<{ id: number; name: string; price: number; duration_minutes: number }[]>([])
  const [formData, setFormData] = useState({
    customerId: null as number | null,
    customerName: "",
    customerPhone: "",
    customerEmail: "",
    selectedServiceId: "",
    bookingDate: getISTDateParts().iso,
    bookingTime: "",
    totalAmount: "",
    status: "pending",
    notes: "",
  })

  const customerLookup = useCustomerLookup({
    onCustomerFound: (cust) => {
      setFormData((prev) => ({
        ...prev,
        customerId: cust.id,
        customerName: cust.full_name || prev.customerName,
        customerPhone: cust.phone_number || prev.customerPhone,
        customerEmail: cust.email || prev.customerEmail,
      }))
    },
    onClear: () => {
      setFormData((prev) => ({
        ...prev,
        customerId: null,
      }))
    },
  })

  // Fetch services when modal opens
  useEffect(() => {
    if (!open) return
    fetch("/api/services")
      .then((r) => r.json())
      .then((data) => {
        const list = Array.isArray(data) ? data : data?.services || []
        setDbServices(list)
      })
      .catch(() => {})
  }, [open])

  const timeSlots = [
    "09:00","09:30","10:00","10:30","11:00","11:30","12:00","12:30",
    "13:00","13:30","14:00","14:30","15:00","15:30","16:00","16:30",
    "17:00","17:30","18:00","18:30","19:00","19:30","20:00",
  ]

  const handleServiceChange = (serviceId: string) => {
    const service = dbServices.find((s) => s.id.toString() === serviceId)
    setFormData({
      ...formData,
      selectedServiceId: serviceId,
      totalAmount: service ? service.price.toString() : formData.totalAmount,
    })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!formData.customerName || !formData.customerPhone || !formData.selectedServiceId || !formData.bookingTime) {
      toast({
        title: "Missing Information",
        description: "Please fill in all required fields",
        variant: "destructive",
      })
      return
    }

    setIsSubmitting(true)
    try {
      const submitFormData = new FormData()
      if (formData.customerId) {
        submitFormData.append("customerId", formData.customerId.toString())
      }
      submitFormData.append("customerName", formData.customerName)
      submitFormData.append("customerPhone", formData.customerPhone)
      submitFormData.append("customerEmail", formData.customerEmail)
      submitFormData.append("serviceIds", formData.selectedServiceId)
      const selectedService = dbServices.find((s) => s.id.toString() === formData.selectedServiceId)
      if (selectedService) {
        submitFormData.append("serviceNames", selectedService.name)
      }
      submitFormData.append("bookingDate", formData.bookingDate)
      submitFormData.append("bookingTime", formData.bookingTime)
      submitFormData.append("totalAmount", formData.totalAmount)
      submitFormData.append("status", formData.status)
      submitFormData.append("notes", formData.notes)

      const result = await createBooking(submitFormData)

      if (result.success) {
        toast({
          title: "Appointment Booked!",
          description: "The appointment has been created successfully.",
        })
        setOpen(false)
        customerLookup.clearCustomer()
        setFormData({
          customerId: null,
          customerName: "",
          customerPhone: "",
          customerEmail: "",
          selectedServiceId: "",
          bookingDate: getISTDateParts().iso,
          bookingTime: "",
          totalAmount: "",
          status: "pending",
          notes: "",
        })
        if (onBookingCreated) {
          onBookingCreated()
        } else {
          router.refresh()
        }
      } else {
        throw new Error((result as any).message || (result as any).error || "Failed to create booking")
      }
    } catch (error: any) {
      console.error("Booking error:", error)
      toast({
        title: "Error",
        description: error?.message || "Failed to create booking. Please try again.",
        variant: "destructive",
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-2 bg-transparent">
          <Plus className="w-4 h-4" />
          Quick Book Appointment
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-muted-foreground" />
            Quick Book Appointment
          </DialogTitle>
          <DialogDescription>
            Create an appointment quickly with client details.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2 relative">
            <Label htmlFor="customerName">Customer Name *</Label>
            <Input
              id="customerName"
              value={formData.customerName}
              onChange={(e) => {
                const val = e.target.value
                setFormData((prev) => ({ ...prev, customerName: val }))
                customerLookup.handleNameChange(val)
              }}
              onBlur={customerLookup.handleNameBlur}
              placeholder="e.g. Priya Sharma"
              required
            />
            {/* Name suggestions */}
            {customerLookup.showNameSuggestions && customerLookup.suggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-popover border border-border rounded-lg shadow-xl overflow-hidden max-h-52 overflow-y-auto">
                <div className="p-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground bg-muted/50 border-b">
                  Matching Customers ({customerLookup.suggestions.length})
                </div>
                {customerLookup.suggestions.map((cust) => (
                  <button
                    key={cust.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault()
                      customerLookup.selectCustomer(cust)
                    }}
                    className="w-full text-left p-2.5 hover:bg-accent/60 flex items-center justify-between gap-2 border-b last:border-0 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-xs text-foreground flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-primary" />
                        <span>{cust.full_name}</span>
                      </div>
                      <div className="text-[11px] text-muted-foreground flex items-center gap-2 mt-0.5">
                        <span className="font-mono">{cust.phone_number}</span>
                        {cust.email && <span className="truncate max-w-[120px]">• {cust.email}</span>}
                      </div>
                    </div>
                    <span className="text-[10px] bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 px-1.5 py-0.5 rounded font-medium border border-emerald-200 dark:border-emerald-800 shrink-0">
                      {cust.total_bookings ? `${cust.total_bookings} visits` : "Found"}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2 relative">
            <div className="flex items-center justify-between">
              <Label htmlFor="customerPhone">Phone Number *</Label>
              {customerLookup.isSearching && (
                <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin text-primary" />
                  Searching...
                </span>
              )}
            </div>
            <div className="relative">
              <Input
                id="customerPhone"
                value={formData.customerPhone}
                onChange={(e) => {
                  const val = e.target.value
                  setFormData((prev) => ({ ...prev, customerPhone: val }))
                  customerLookup.handlePhoneChange(val)
                }}
                onBlur={() => customerLookup.handlePhoneBlur(formData.customerPhone)}
                placeholder="e.g. 9876543210"
                className="pr-8"
                required
              />
              <div className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
                {customerLookup.isSearching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                ) : customerLookup.lookupStatus === "found" ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                ) : null}
              </div>
            </div>

            {/* Phone suggestions */}
            {customerLookup.showPhoneSuggestions && customerLookup.suggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-popover border border-border rounded-lg shadow-xl overflow-hidden max-h-52 overflow-y-auto">
                <div className="p-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground bg-muted/50 border-b">
                  Matching Customers ({customerLookup.suggestions.length})
                </div>
                {customerLookup.suggestions.map((cust) => (
                  <button
                    key={cust.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault()
                      customerLookup.selectCustomer(cust)
                    }}
                    className="w-full text-left p-2.5 hover:bg-accent/60 flex items-center justify-between gap-2 border-b last:border-0 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-xs text-foreground flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-primary" />
                        <span>{cust.full_name}</span>
                      </div>
                      <div className="text-[11px] text-muted-foreground flex items-center gap-2 mt-0.5">
                        <span className="font-mono font-medium text-foreground">{cust.phone_number}</span>
                        {cust.email && <span className="truncate max-w-[120px]">• {cust.email}</span>}
                      </div>
                    </div>
                    <span className="text-[10px] bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 px-1.5 py-0.5 rounded font-medium border border-emerald-200 dark:border-emerald-800 shrink-0">
                      {cust.total_bookings ? `${cust.total_bookings} visits` : "Found"}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Status banner */}
          {customerLookup.lookupStatus === "found" && customerLookup.matchedCustomer && (
            <div className="flex items-center justify-between p-2 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300">
              <div className="flex items-center gap-1.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="truncate">
                  Existing Customer: <strong className="font-semibold">{customerLookup.matchedCustomer.full_name}</strong>
                  {customerLookup.matchedCustomer.total_bookings ? ` (${customerLookup.matchedCustomer.total_bookings} visits)` : ""}
                </span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={customerLookup.clearCustomer}
                className="h-6 px-1.5 text-[10px] text-muted-foreground hover:text-foreground"
              >
                Clear
              </Button>
            </div>
          )}

          {customerLookup.lookupStatus === "not_found" && (
            <div className="flex items-center gap-1.5 text-[11px] text-blue-600 dark:text-blue-400">
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>New customer detected — details will be registered on booking</span>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="customerEmail">Email (Optional)</Label>
            <Input
              id="customerEmail"
              type="email"
              value={formData.customerEmail}
              onChange={(e) => setFormData({ ...formData, customerEmail: e.target.value })}
              placeholder="e.g. priya@example.com"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="service">Service *</Label>
            <Select value={formData.selectedServiceId} onValueChange={handleServiceChange} required>
              <SelectTrigger>
                <SelectValue placeholder="Select a service" />
              </SelectTrigger>
              <SelectContent>
                {dbServices.map((service) => (
                  <SelectItem key={service.id} value={service.id.toString()}>
                    {service.name} (₹{service.price}) • {service.duration_minutes}m
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="bookingDate">Date *</Label>
              <Input
                id="bookingDate"
                type="date"
                value={formData.bookingDate}
                onChange={(e) => setFormData({ ...formData, bookingDate: e.target.value })}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="bookingTime">Time Slot *</Label>
              <Select
                value={formData.bookingTime}
                onValueChange={(val) => setFormData({ ...formData, bookingTime: val })}
                required
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select time" />
                </SelectTrigger>
                <SelectContent>
                  {timeSlots.map((time) => (
                    <SelectItem key={time} value={time}>
                      {time}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="status">Status</Label>
              <Select
                value={formData.status}
                onValueChange={(val) => setFormData({ ...formData, status: val })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="confirmed">Confirmed</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="totalAmount">Total Amount (₹) *</Label>
              <Input
                id="totalAmount"
                type="number"
                value={formData.totalAmount}
                onChange={(e) => setFormData({ ...formData, totalAmount: e.target.value })}
                placeholder="0"
                min="0"
                step="0.01"
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="notes">Notes (Optional)</Label>
            <Textarea
              id="notes"
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              placeholder="Any special requirements or instructions..."
              rows={2}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Booking..." : "Book Appointment"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function AppointmentsSection({
  bookings,
  onStatusUpdate,
  onBookingCreated,
}: {
  bookings: any[]
  onStatusUpdate: (id: number, status: string) => void
  onBookingCreated?: () => void
}) {
  const todayStr = getISTDateParts().iso
  const pendingAppointments = bookings.filter((b) => b.status === "pending")
  const confirmedAppointments = bookings.filter((b) => b.status === "confirmed")
  const todayAppointments = bookings.filter((b) => b.booking_date === todayStr)

  const getStatusColor = (status: string) => {
    switch (status) {
      case "confirmed":
        return "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400"
      case "pending":
        return "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-400"
      case "completed":
        return "bg-muted text-foreground"
      case "cancelled":
        return "bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-400"
      default:
        return "bg-muted text-muted-foreground"
    }
  }

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 0,
    }).format(amount)
  }

  const formatTime = (time: string) => {
    if (!time) return "Not set"
    try {
      return new Date(`2000-01-01T${time}`).toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      })
    } catch {
      return time
    }
  }

  return (
    <div className="space-y-4">
      {/* Compact Today Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <Card className="py-0 gap-0 shadow-sm">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Pending Confirmations</p>
              <p className="text-2xl font-bold tracking-tight text-amber-600 dark:text-amber-400 mt-0.5">
                {pendingAppointments.length}
              </p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 shadow-sm">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Confirmed Today</p>
              <p className="text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400 mt-0.5">
                {confirmedAppointments.length}
              </p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <CheckCircle className="w-4 h-4" />
            </div>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 shadow-sm">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Today&apos;s Revenue</p>
              <p className="text-2xl font-bold tracking-tight text-foreground mt-0.5">
                {formatCurrency(todayAppointments.reduce((sum, apt) => sum + (Number(apt.total_amount) || 0), 0))}
              </p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
              <IndianRupee className="w-4 h-4" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Pending Confirmations */}
      {pendingAppointments.length > 0 && (
        <Card className="py-0 gap-0 shadow-sm">
          <CardHeader className="py-3.5 px-4 sm:px-5 border-b">
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <Clock className="w-4 h-4 text-amber-600" />
              Pending Confirmations ({pendingAppointments.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y">
              {pendingAppointments.slice(0, 5).map((appointment) => (
                <div
                  key={appointment.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3 bg-amber-50/40 dark:bg-amber-950/10"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm truncate">{appointment.customer_name}</span>
                      <Badge className={getStatusColor(appointment.status)}>{appointment.status}</Badge>
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5 truncate">
                      {appointment.service_names || appointment.service_name || "General Service"} •{" "}
                      {formatTime(appointment.booking_time)} • {formatCurrency(appointment.total_amount)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button size="sm" className="h-7 px-2.5 text-xs" onClick={() => onStatusUpdate(appointment.id, "confirmed")}>
                      <CheckCircle className="w-3.5 h-3.5 mr-1" />
                      Confirm
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs" onClick={() => onStatusUpdate(appointment.id, "cancelled")}>
                      <XCircle className="w-3.5 h-3.5 mr-1" />
                      Cancel
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Today&apos;s Schedule */}
      <Card className="py-0 gap-0 shadow-sm">
        <CardHeader className="py-3.5 px-4 sm:px-5 border-b">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <CardTitle className="text-base font-semibold">
              Today&apos;s Schedule ({todayAppointments.length})
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/bookings/customer-schedule">
                <Button size="sm" className="h-8 text-xs gap-1.5">
                  <Plus className="w-3.5 h-3.5" />
                  Customer Booking Portal
                </Button>
              </Link>
              <QuickBookModal onBookingCreated={onBookingCreated} />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {todayAppointments.length === 0 ? (
            <div className="text-center py-10 px-4">
              <Calendar className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">No appointments scheduled for today</p>
              <div className="flex flex-wrap gap-2 justify-center mt-4">
                <Link href="/bookings/customer-schedule">
                  <Button size="sm">Customer Booking Portal</Button>
                </Link>
                <QuickBookModal onBookingCreated={onBookingCreated} />
              </div>
            </div>
          ) : (
            <div className="divide-y">
              {[...todayAppointments]
                .sort((a, b) => (a.booking_time || "").localeCompare(b.booking_time || ""))
                .map((appointment) => {
                  const isPaid =
                    appointment.invoice_status === "paid" ||
                    appointment.invoice_status === "completed" ||
                    appointment.status === "completed"
                  return (
                    <div
                      key={appointment.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4 px-4 sm:px-5 py-3 hover:bg-muted/30 transition-colors"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <div className="w-20 shrink-0 font-semibold text-sm tabular-nums text-foreground">
                          {formatTime(appointment.booking_time)}
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-sm text-foreground truncate">
                            {appointment.customer_name || "Guest Customer"}
                          </div>
                          <div className="text-xs text-muted-foreground truncate">
                            {appointment.service_names || appointment.service_name || "Service"} • Staff:{" "}
                            {appointment.staff_names || appointment.staff_name || "Unassigned"}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 pl-24 sm:pl-0">
                        <div className="flex items-center gap-1.5">
                          <Badge className={getStatusColor(appointment.status)}>{appointment.status}</Badge>
                          {isPaid && (
                            <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400">
                              Paid
                            </Badge>
                          )}
                        </div>
                        <span className="font-semibold text-sm tabular-nums min-w-[64px] text-right">
                          {formatCurrency(appointment.total_amount)}
                        </span>
                        <Link href={`/bookings/details/${appointment.id}`}>
                          <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs">
                            View
                          </Button>
                        </Link>
                      </div>
                    </div>
                  )
                })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function StatusFilterButtons({ currentStatus, onStatusChange }: { currentStatus: string; onStatusChange: (status: string) => void }) {
  const statusOptions = [
    { value: "all", label: "All Status" },
    { value: "paid", label: "Paid" },
    { value: "pending", label: "Pending" },
    { value: "confirmed", label: "Confirmed" },
    { value: "completed", label: "Completed" },
    { value: "cancelled", label: "Cancelled" },
  ]

  return (
    <div className="flex flex-wrap gap-2 mb-6">
      {statusOptions.map((option) => (
        <Button
          key={option.value}
          variant={currentStatus === option.value ? "default" : "outline"}
          size="sm"
          onClick={() => onStatusChange(option.value)}
          className={currentStatus === option.value ? "bg-primary text-primary-foreground" : "hover:bg-muted"}
        >
          {option.label}
        </Button>
      ))}
    </div>
  )
}

export default function BookingsClient({
  initialData,
  searchParams,
}: {
  initialData: BookingsPageData
  searchParams: { [key: string]: string | undefined }
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const [bookings, setBookings] = useState<any[]>(initialData?.bookings || [])
  const [totalBookings, setTotalBookings] = useState(initialData?.total || 0)
  const [stats, setStats] = useState(
    initialData?.stats || { total: 0, today: 0, pending: 0, confirmed: 0, completed: 0, cancelled: 0, revenue: 0 }
  )
  const [loading, setLoading] = useState(false)
  const [pageSize, setPageSize] = useState(50)
  const [currentPage, setCurrentPage] = useState(1)
  const [showBulkUpload, setShowBulkUpload] = useState(false)

  // Default date range (current month in IST)
  const istNow = getISTDateParts()
  const pad2 = (n: number) => String(n).padStart(2, "0")
  const lastDayOfMonth = new Date(Date.UTC(istNow.year, istNow.month, 0)).getUTCDate()
  const currentMonthStart = `${istNow.year}-${pad2(istNow.month)}-01`
  const currentMonthEnd = `${istNow.year}-${pad2(istNow.month)}-${pad2(lastDayOfMonth)}`

  const [currentStartDate, setCurrentStartDate] = useState(searchParams.startDate || currentMonthStart)
  const [currentEndDate, setCurrentEndDate] = useState(searchParams.endDate || currentMonthEnd)
  const [currentSearch, setCurrentSearch] = useState(searchParams.search || "")
  const [currentStatus, setCurrentStatus] = useState(searchParams.status || "all")

  // Sync state if initialData changes (e.g. on navigation)
  useEffect(() => {
    if (initialData) {
      setBookings(initialData.bookings || [])
      setTotalBookings(initialData.total || 0)
      if (initialData.stats) setStats(initialData.stats)
    }
  }, [initialData])

  const loadData = async (page: number, size: number, status = currentStatus, search = currentSearch, start = currentStartDate, end = currentEndDate) => {
    try {
      setLoading(true)
      const offset = (page - 1) * size
      const result = await getBookingsPageData({
        startDate: start,
        endDate: end,
        status: status === "all" ? undefined : status,
        search: search.trim() ? search.trim() : undefined,
        offset,
        limit: size,
      })

      setBookings(result.bookings)
      setTotalBookings(result.total)
      if (result.stats) setStats(result.stats)
    } catch (error) {
      console.error("Error fetching data:", error)
      toast({
        title: "Error",
        description: "Failed to load bookings data",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  const handleStatusFilter = (status: string) => {
    setCurrentStatus(status)
    setCurrentPage(1)
    loadData(1, pageSize, status, currentSearch, currentStartDate, currentEndDate)
  }

  const handleFilterSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setCurrentPage(1)
    loadData(1, pageSize, currentStatus, currentSearch, currentStartDate, currentEndDate)
  }

  const handlePageChange = (page: number) => {
    setCurrentPage(page)
    loadData(page, pageSize, currentStatus, currentSearch, currentStartDate, currentEndDate)
  }

  const handleBulkUpload = async (file: File) => {
    const result = await bulkUploadBookings(file)
    if (result.success) {
      loadData(currentPage, pageSize)
    }
    return result
  }

  const handleStatusUpdate = async (id: number, status: string) => {
    try {
      const res = await updateBookingStatus(id, status)
      if (res.success) {
        toast({ title: "Status Updated", description: `Booking marked as ${status}.` })
        loadData(currentPage, pageSize)
      } else {
        toast({ title: "Error", description: "Failed to update booking status", variant: "destructive" })
      }
    } catch (err: any) {
      toast({ title: "Error", description: err?.message || "Failed to update status", variant: "destructive" })
    }
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case "confirmed":
        return "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400"
      case "pending":
        return "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-400"
      case "completed":
        return "bg-muted text-foreground"
      case "cancelled":
        return "bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-400"
      default:
        return "bg-muted text-muted-foreground"
    }
  }

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 0,
    }).format(amount)
  }

  const formatTime = (time: string) => {
    if (!time) return "Not set"
    try {
      return new Date(`2000-01-01T${time}`).toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      })
    } catch {
      return time
    }
  }

  const formatDate = (date: string) => {
    if (!date) return "Not set"
    try {
      return new Date(date).toLocaleDateString("en-IN", {
        weekday: "short",
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    } catch {
      return date
    }
  }

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-5">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Bookings</h1>
          <p className="text-sm text-muted-foreground">Manage your salon bookings and schedule</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/bookings/customer-schedule">
            <Button variant="outline" size="sm" className="gap-1.5">
              <Calendar className="w-4 h-4" />
              Customer View
            </Button>
          </Link>
          <Button onClick={() => setShowBulkUpload(true)} variant="outline" size="sm" className="gap-1.5">
            <Upload className="w-4 h-4" />
            Bulk Upload
          </Button>
          <Link href="/bookings/create">
            <Button size="sm" className="gap-1.5">
              <Plus className="w-4 h-4" />
              Create Booking
            </Button>
          </Link>
        </div>
      </div>

      {/* Bulk Upload Modal */}
      <BulkUploadModal
        isOpen={showBulkUpload}
        onClose={() => setShowBulkUpload(false)}
        title="Bulk Upload Bookings"
        description="Upload multiple bookings at once using a CSV file. Download the sample template to get started."
        sampleHeaders={bookingTemplate.headers}
        onUpload={handleBulkUpload}
        entityType="bookings"
      />

      <div className="space-y-4">
        {/* Compact Stats Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <Card className="py-0 gap-0 shadow-sm">
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Total Bookings</p>
                <p className="text-2xl font-bold tracking-tight mt-0.5">{stats.total}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">All time</p>
              </div>
              <div className="h-9 w-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                <Calendar className="h-4 w-4" />
              </div>
            </CardContent>
          </Card>

          <Card className="py-0 gap-0 shadow-sm">
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Today&apos;s Bookings</p>
                <p className="text-2xl font-bold tracking-tight mt-0.5">{stats.today}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">Scheduled today</p>
              </div>
              <div className="h-9 w-9 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Clock className="h-4 w-4" />
              </div>
            </CardContent>
          </Card>

          <Card className="py-0 gap-0 shadow-sm">
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Pending</p>
                <p className="text-2xl font-bold tracking-tight mt-0.5">{stats.pending}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">Awaiting confirm</p>
              </div>
              <div className="h-9 w-9 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Filter className="h-4 w-4" />
              </div>
            </CardContent>
          </Card>

          <Card className="py-0 gap-0 shadow-sm">
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Revenue</p>
                <p className="text-2xl font-bold tracking-tight mt-0.5">{formatCurrency(stats.revenue)}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">Completed</p>
              </div>
              <div className="h-9 w-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <IndianRupee className="h-4 w-4" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Tabs */}
        <Tabs defaultValue={searchParams.tab || "overview"} className="space-y-4">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="appointments">Appointments</TabsTrigger>
            <Link href="/bookings/calendar" className="flex-1">
              <div className="inline-flex items-center justify-center whitespace-nowrap rounded-sm px-3 py-1.5 text-sm font-medium transition-all hover:bg-muted w-full h-full gap-1.5">
                <Activity className="w-3.5 h-3.5 text-emerald-500 animate-pulse" />
                LivePulse
              </div>
            </Link>
            <Link href="/bookings/waitlist" className="flex-1">
              <div className="inline-flex items-center justify-center whitespace-nowrap rounded-sm px-3 py-1.5 text-sm font-medium transition-all hover:bg-muted w-full h-full">
                Waitlist
              </div>
            </Link>
          </TabsList>

          <TabsContent value="overview" className="space-y-4">
            <Card className="py-0 gap-0 shadow-sm">
              <CardContent className="p-4 sm:p-5 space-y-4">
                {/* Status Pills + Loading Indicator */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <StatusFilterButtons currentStatus={currentStatus} onStatusChange={handleStatusFilter} />
                  {loading && (
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Updating...
                    </div>
                  )}
                </div>

                {/* Filter Form */}
                <form onSubmit={handleFilterSubmit} className="flex flex-col sm:flex-row gap-3">
                  <div className="flex-1">
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground h-4 w-4" />
                      <Input
                        placeholder="Search customers, phone numbers, booking ID..."
                        className="pl-9 h-9"
                        value={currentSearch}
                        onChange={(e) => setCurrentSearch(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      type="date"
                      value={currentStartDate}
                      onChange={(e) => setCurrentStartDate(e.target.value)}
                      className="w-full sm:w-[140px] h-9"
                      title="Start Date"
                    />
                    <span className="text-muted-foreground text-xs">to</span>
                    <Input
                      type="date"
                      value={currentEndDate}
                      onChange={(e) => setCurrentEndDate(e.target.value)}
                      className="w-full sm:w-[140px] h-9"
                      title="End Date"
                    />
                  </div>
                  <Button type="submit" size="sm" className="h-9 px-4" disabled={loading}>
                    {loading ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : null}
                    Apply Filters
                  </Button>
                </form>

                {/* Bookings Table / List */}
                {bookings.length > 0 ? (
                  <>
                    {/* Desktop Table */}
                    <div className="hidden md:block rounded-lg border overflow-hidden bg-white dark:bg-card">
                      <table className="w-full text-sm">
                        <thead className="bg-muted/50 border-b text-xs text-muted-foreground">
                          <tr>
                            <th className="text-left font-medium px-4 py-2.5">Customer</th>
                            <th className="text-left font-medium px-4 py-2.5">Services &amp; Staff</th>
                            <th className="text-left font-medium px-4 py-2.5">Date &amp; Time</th>
                            <th className="text-left font-medium px-4 py-2.5">Status</th>
                            <th className="text-right font-medium px-4 py-2.5">Amount</th>
                            <th className="text-right font-medium px-4 py-2.5">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {bookings.map((booking) => {
                            const isPaid =
                              booking.invoice_status === "paid" ||
                              booking.invoice_status === "completed" ||
                              booking.status === "completed"
                            return (
                              <tr key={booking.id} className="hover:bg-muted/30 transition-colors">
                                <td className="px-4 py-3 align-top">
                                  <div className="font-medium text-foreground">
                                    {booking.customer_name || "Guest Customer"}
                                  </div>
                                  <div className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                                    <Phone className="h-3 w-3 shrink-0" />
                                    {booking.customer_phone || "No phone"}
                                  </div>
                                  {booking.notes && (
                                    <div
                                      className="text-[11px] text-muted-foreground mt-0.5 truncate max-w-[200px] italic"
                                      title={booking.notes}
                                    >
                                      {booking.notes}
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-3 align-top max-w-[260px]">
                                  <div
                                    className="text-foreground truncate"
                                    title={booking.service_names || booking.service_name || "General Service"}
                                  >
                                    {booking.service_names || booking.service_name || "General Service"}
                                  </div>
                                  <div className="text-xs text-muted-foreground mt-0.5">
                                    Staff: {booking.staff_names || booking.staff_name || "Unassigned"}
                                  </div>
                                </td>
                                <td className="px-4 py-3 align-top whitespace-nowrap">
                                  <div className="text-foreground">{formatDate(booking.booking_date)}</div>
                                  <div className="text-xs text-muted-foreground mt-0.5">
                                    {formatTime(booking.booking_time)}
                                  </div>
                                </td>
                                <td className="px-4 py-3 align-top">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Badge className={getStatusColor(booking.status)}>{booking.status}</Badge>
                                    {isPaid && (
                                      <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400">
                                        Paid{booking.payment_method ? ` • ${String(booking.payment_method).toUpperCase()}` : ""}
                                      </Badge>
                                    )}
                                  </div>
                                  {booking.invoice_number && (
                                    <div className="text-[11px] text-muted-foreground font-mono mt-1">
                                      #{booking.invoice_number}
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-3 align-top text-right font-semibold whitespace-nowrap">
                                  {formatCurrency(booking.total_amount)}
                                </td>
                                <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    <Link href={`/bookings/details/${booking.id}`}>
                                      <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs">
                                        View
                                      </Button>
                                    </Link>
                                    <Link href={`/bookings/details/${booking.id}/edit`}>
                                      <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs">
                                        Edit
                                      </Button>
                                    </Link>
                                  </div>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Compact List */}
                    <div className="md:hidden divide-y rounded-lg border bg-white dark:bg-card">
                      {bookings.map((booking) => {
                        const isPaid =
                          booking.invoice_status === "paid" ||
                          booking.invoice_status === "completed" ||
                          booking.status === "completed"
                        return (
                          <div key={booking.id} className="p-3.5 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-semibold text-sm truncate">
                                  {booking.customer_name || "Guest Customer"}
                                </div>
                                <div className="text-xs text-muted-foreground">
                                  {booking.customer_phone || "No phone"} • {formatDate(booking.booking_date)}{" "}
                                  {formatTime(booking.booking_time)}
                                </div>
                              </div>
                              <div className="font-semibold text-sm shrink-0">
                                {formatCurrency(booking.total_amount)}
                              </div>
                            </div>
                            <div className="text-xs text-muted-foreground truncate">
                              {booking.service_names || booking.service_name || "General Service"} •{" "}
                              {booking.staff_names || booking.staff_name || "Unassigned"}
                            </div>
                            <div className="flex items-center justify-between gap-2 pt-1">
                              <div className="flex flex-wrap items-center gap-1">
                                <Badge className={getStatusColor(booking.status)}>{booking.status}</Badge>
                                {isPaid && (
                                  <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400">
                                    Paid{booking.payment_method ? ` • ${String(booking.payment_method).toUpperCase()}` : ""}
                                  </Badge>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <Link href={`/bookings/details/${booking.id}`}>
                                  <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs">
                                    View
                                  </Button>
                                </Link>
                                <Link href={`/bookings/details/${booking.id}/edit`}>
                                  <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs">
                                    Edit
                                  </Button>
                                </Link>
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </>
                ) : (
                  <div className="text-center py-10 border rounded-lg">
                    <Calendar className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
                    <h3 className="text-base font-semibold mb-1">No bookings found</h3>
                    <p className="text-sm text-muted-foreground mb-4">
                      {currentSearch || currentStatus !== "all"
                        ? "Try adjusting your filters or search term to see more results."
                        : "Get started by creating your first booking."}
                    </p>
                    <div className="flex justify-center gap-3">
                      <QuickBookModal onBookingCreated={() => loadData(1, pageSize)} />
                      <Link href="/bookings/create">
                        <Button>Create Booking</Button>
                      </Link>
                    </div>
                  </div>
                )}

                {/* Pagination */}
                {totalBookings > 0 && (
                  <div className="flex flex-col sm:flex-row items-center justify-between border-t pt-4 text-sm text-muted-foreground">
                    <div className="mb-3 sm:mb-0 text-center sm:text-left">
                      Showing {(currentPage - 1) * pageSize + 1}-
                      {Math.min(currentPage * pageSize, totalBookings)} of {totalBookings} bookings
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-4">
                      <div className="flex items-center gap-2">
                        <select
                          className="border rounded px-2 py-1 bg-background text-foreground"
                          value={pageSize}
                          onChange={(e) => {
                            const newSize = Number(e.target.value)
                            setPageSize(newSize)
                            setCurrentPage(1)
                            loadData(1, newSize)
                          }}
                        >
                          <option value={10}>10</option>
                          <option value={20}>20</option>
                          <option value={50}>50</option>
                          <option value={100}>100</option>
                        </select>
                        <span>per page</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handlePageChange(currentPage - 1)}
                          disabled={currentPage === 1 || loading}
                        >
                          {"<"}
                        </Button>
                        <div className="flex items-center gap-1 mx-2 overflow-x-auto max-w-[200px] sm:max-w-none">
                          {Array.from({ length: Math.ceil(totalBookings / pageSize) }, (_, i) => i + 1)
                            .filter(
                              (p) =>
                                p === 1 ||
                                p === Math.ceil(totalBookings / pageSize) ||
                                Math.abs(p - currentPage) <= 1
                            )
                            .map((p, i, arr) => (
                              <Fragment key={p}>
                                {i > 0 && arr[i - 1] !== p - 1 && <span className="px-2">...</span>}
                                <Button
                                  variant={p === currentPage ? "default" : "outline"}
                                  size="sm"
                                  onClick={() => handlePageChange(p)}
                                  disabled={loading}
                                >
                                  {p}
                                </Button>
                              </Fragment>
                            ))}
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handlePageChange(currentPage + 1)}
                          disabled={currentPage >= Math.ceil(totalBookings / pageSize) || loading}
                        >
                          {">"}
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="appointments" className="space-y-4">
            <AppointmentsSection
              bookings={bookings}
              onStatusUpdate={handleStatusUpdate}
              onBookingCreated={() => loadData(currentPage, pageSize)}
            />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}
