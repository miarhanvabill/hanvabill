"use client"

import type React from "react"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { CustomerSelectionModal } from "@/components/customer-selection-modal"
import { ServiceSelectionModal, type SelectedService } from "@/components/service-selection-modal"
import { ArrowLeft, User, Calendar, IndianRupee , Clock } from "lucide-react"
import { createBooking, getBookings } from "@/app/actions/bookings"
import { getStaff, type Staff } from "@/app/actions/staff"
import { toast } from "@/hooks/use-toast"
import { CUSTOMER_REQUIRED_MESSAGE, isUnknownCustomerName } from "@/lib/customer-validation"
import Link from "next/link"

interface Customer {
  id: number
  full_name: string
  phone_number: string
  email?: string | null
  address?: string | null
  gender?: string | null
  date_of_birth?: string | null
  created_at: string
  updated_at: string
  total_bookings?: number
  total_spent?: number
}

export default function CreateBookingPage() {
  const router = useRouter()
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [staff, setStaff] = useState<Staff[]>([])
  const [selectedServices, setSelectedServices] = useState<SelectedService[]>([])
  const [showCustomerModal, setShowCustomerModal] = useState(false)
  const [showServiceModal, setShowServiceModal] = useState(false)
  const [loading, setLoading] = useState(false)

  const getDefaultISTDateTime = () => {
    const now = new Date()
    const istDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now)
    const istTimeParts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(now).split(":")
    const h = Number(istTimeParts[0]) || 10
    const m = Number(istTimeParts[1]) || 0
    const roundedM = Math.ceil(m / 15) * 15
    const finalH = roundedM === 60 ? (h + 1) % 24 : h
    const finalM = roundedM === 60 ? 0 : roundedM
    const pad = (n: number) => String(n).padStart(2, "0")
    return { date: istDate, time: `${pad(finalH)}:${pad(finalM)}` }
  }

  const defaultDT = getDefaultISTDateTime()

  const [formData, setFormData] = useState({
    booking_date: defaultDT.date,
    booking_time: defaultDT.time,
    staff_id: "",
    notes: "",
    status: "pending",
  })

  const [bookedSlots, setBookedSlots] = useState<string[]>([])
  const [loadingSlots, setLoadingSlots] = useState(false)

  useEffect(() => {
    loadStaff()
  }, [])

  useEffect(() => {
    if (!formData.booking_date) {
      setBookedSlots([])
      return
    }
    setLoadingSlots(true)
    getBookings(formData.booking_date, formData.booking_date)
      .then((bList) => {
        const slots: string[] = []
        bList.forEach((b) => {
          if (b.status !== "cancelled" && b.booking_time) {
            const time = String(b.booking_time).slice(0, 5)
            if (formData.staff_id) {
              if (b.staff_id && String(b.staff_id) !== formData.staff_id) {
                return
              }
            }
            slots.push(time)
          }
        })
        setBookedSlots(Array.from(new Set(slots)).sort())
      })
      .catch(() => setBookedSlots([]))
      .finally(() => setLoadingSlots(false))
  }, [formData.booking_date, formData.staff_id])

  const loadStaff = async () => {
    try {
      const staffData = await getStaff()
      setStaff(staffData.filter((s) => s.is_active))
    } catch (error) {
      console.error("Error loading staff:", error)
      toast({
        title: "Error",
        description: "Failed to load staff members",
        variant: "destructive",
      })
    }
  }

  const handleCustomerSelect = (selectedCustomer: Customer) => {
    setCustomer(selectedCustomer)
    setShowCustomerModal(false)
  }

  const handleServicesApply = (services: SelectedService[]) => {
    setSelectedServices(services)
    setShowServiceModal(false)
  }

  const calculateTotal = () => {
    return selectedServices.reduce((total, service) => total + service.price * service.quantity, 0)
  }

  const calculateDuration = () => {
    return selectedServices.reduce((total, service) => total + 30 * service.quantity, 0) // Assuming 30 min per service
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!customer || !customer.id || Number(customer.id) <= 0 || isUnknownCustomerName(customer.full_name)) {
      toast({
        title: "Customer Required",
        description: CUSTOMER_REQUIRED_MESSAGE,
        variant: "destructive",
      })
      setShowCustomerModal(true)
      return
    }

    if (selectedServices.length === 0) {
      toast({
        title: "Error",
        description: "Please select at least one service",
        variant: "destructive",
      })
      return
    }

    if (!formData.booking_date || !formData.booking_time) {
      toast({
        title: "Error",
        description: "Please select date and time",
        variant: "destructive",
      })
      return
    }

    if (formData.booking_time && bookedSlots.includes(formData.booking_time.slice(0, 5))) {
      toast({
        title: "Time Slot Unavailable",
        description: `The time slot ${formData.booking_time.slice(0, 5)} is already booked on this date. Please choose another time.`,
        variant: "destructive",
      })
      return
    }

    setLoading(true)

    try {
      console.log("[v0] Creating booking with data:", {
        customer,
        selectedServices,
        formData,
      })

      const bookingData = new FormData()
      bookingData.append("customerId", customer.id.toString())
      bookingData.append("customerName", customer.full_name)
      bookingData.append("customerPhone", customer.phone_number)
      bookingData.append("customerEmail", customer.email || "")

      const serviceIds = selectedServices.map((s) => s.id).join(",")
      bookingData.append("serviceIds", serviceIds)
      bookingData.append("serviceNames", selectedServices.map((s) => s.name).join(", "))

      bookingData.append("bookingDate", formData.booking_date)
      bookingData.append("bookingTime", formData.booking_time)
      bookingData.append("totalAmount", calculateTotal().toString())
      bookingData.append("status", formData.status)
      bookingData.append("notes", formData.notes)
      if (formData.staff_id) {
        bookingData.append("staffId", formData.staff_id)
      }

      console.log("[v0] FormData prepared, calling createBooking...")
      const result = await createBooking(bookingData)
      console.log("[v0] CreateBooking result:", result)

      if (result.success) {
        toast({
          title: "Success",
          description: result.message || "Booking created successfully!",
        })
        router.push("/bookings")
        router.refresh()
      } else {
        throw new Error(result.message || "Failed to create booking")
      }
    } catch (error) {
      console.error("[v0] Error creating booking:", error)
      const errorMessage = error instanceof Error ? error.message : "Failed to create booking. Please try again."
      toast({
        title: "Error",
        description: errorMessage,
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 0,
    }).format(amount)
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-6">
      {/* Header */}
      <div className="bg-white border rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3.5 min-w-0">
          <Link href="/bookings" className="shrink-0">
            <Button variant="outline" size="sm" className="gap-1.5">
              <ArrowLeft className="w-4 h-4" />
              Back
            </Button>
          </Link>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-gray-900 truncate">
              Create New Booking
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Schedule an appointment with customer, services &amp; staff
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link href="/bookings">
            <Button type="button" variant="outline" size="sm">
              Cancel
            </Button>
          </Link>
          <Button
            type="submit"
            form="create-booking-form"
            size="sm"
            disabled={loading || !customer || selectedServices.length === 0}
          >
            {loading ? "Creating..." : "Create Booking"}
          </Button>
        </div>
      </div>

      <form id="create-booking-form" onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          {/* Left 2 Columns */}
          <div className="lg:col-span-2 space-y-5">
            {/* Customer & Services */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-stretch">
              <Card className="py-0 gap-0 h-full flex flex-col shadow-sm">
                <CardHeader className="px-5 py-3.5 border-b flex flex-row items-center justify-between">
                  <CardTitle className="flex items-center gap-2 text-base font-semibold">
                    <User className="w-4 h-4 text-muted-foreground" />
                    Customer *
                  </CardTitle>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2.5 text-xs"
                    onClick={() => setShowCustomerModal(true)}
                  >
                    {customer ? "Change" : "Select"}
                  </Button>
                </CardHeader>
                <CardContent className="p-5 flex-1 flex flex-col justify-center">
                  {customer ? (
                    <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-lg">
                      <h3 className="font-semibold text-sm text-gray-900">{customer.full_name}</h3>
                      <p className="text-xs text-gray-600 mt-0.5">{customer.phone_number}</p>
                      {customer.email && <p className="text-xs text-gray-500 mt-0.5 truncate">{customer.email}</p>}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowCustomerModal(true)}
                      className="w-full py-5 border-2 border-dashed rounded-lg text-center hover:border-slate-400 hover:bg-slate-50/60 transition-colors"
                    >
                      <User className="w-6 h-6 text-muted-foreground mx-auto mb-1.5" />
                      <p className="text-xs font-medium text-gray-700">Click to select customer</p>
                    </button>
                  )}
                </CardContent>
              </Card>

              <Card className="py-0 gap-0 h-full flex flex-col shadow-sm">
                <CardHeader className="px-5 py-3.5 border-b flex flex-row items-center justify-between">
                  <CardTitle className="flex items-center gap-2 text-base font-semibold">
                    <Calendar className="w-4 h-4 text-muted-foreground" />
                    Services *
                  </CardTitle>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2.5 text-xs"
                    onClick={() => setShowServiceModal(true)}
                  >
                    {selectedServices.length > 0 ? "Modify" : "Select"}
                  </Button>
                </CardHeader>
                <CardContent className="p-5 flex-1 flex flex-col justify-center">
                  {selectedServices.length > 0 ? (
                    <div className="space-y-2 max-h-40 overflow-y-auto">
                      {selectedServices.map((service) => (
                        <div key={service.id} className="flex justify-between items-center text-xs p-2 bg-slate-50 rounded-md">
                          <div className="min-w-0 pr-2">
                            <span className="font-medium text-gray-900 truncate block">{service.name}</span>
                            <span className="text-muted-foreground">Qty {service.quantity}</span>
                          </div>
                          <span className="font-semibold tabular-nums shrink-0">
                            {formatCurrency(service.price * service.quantity)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowServiceModal(true)}
                      className="w-full py-5 border-2 border-dashed rounded-lg text-center hover:border-slate-400 hover:bg-slate-50/60 transition-colors"
                    >
                      <Calendar className="w-6 h-6 text-muted-foreground mx-auto mb-1.5" />
                      <p className="text-xs font-medium text-gray-700">Click to select services</p>
                    </button>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Booking Details */}
            <Card className="py-0 gap-0 shadow-sm">
              <CardHeader className="px-5 py-3.5 border-b">
                <CardTitle className="flex items-center gap-2 text-base font-semibold">
                  <Clock className="w-4 h-4 text-muted-foreground" />
                  Schedule &amp; Assignment
                </CardTitle>
              </CardHeader>
              <CardContent className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="booking_date">Date *</Label>
                    <Input
                      id="booking_date"
                      type="date"
                      value={formData.booking_date}
                      onChange={(e) => setFormData({ ...formData, booking_date: e.target.value })}
                      min={defaultDT.date}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="booking_time">Time *</Label>
                    <Input
                      id="booking_time"
                      type="time"
                      value={formData.booking_time}
                      onChange={(e) => setFormData({ ...formData, booking_time: e.target.value })}
                      className={
                        formData.booking_time && bookedSlots.includes(formData.booking_time.slice(0, 5))
                          ? "border-red-500 focus-visible:ring-red-500 bg-red-50/40"
                          : ""
                      }
                      required
                    />
                    {formData.booking_time && bookedSlots.includes(formData.booking_time.slice(0, 5)) && (
                      <p className="text-xs text-red-600 font-semibold">
                        ⚠️ {formData.booking_time.slice(0, 5)} is already booked.
                      </p>
                    )}
                  </div>
                </div>

                {bookedSlots.length > 0 && (
                  <div className="p-2.5 bg-slate-50 border border-slate-200/70 rounded-lg text-xs text-gray-600">
                    <span className="font-semibold text-gray-800">Booked slots on this date: </span>
                    <span className="text-red-600 font-medium">{bookedSlots.join(", ")}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="staff_id">Assign Staff (Optional)</Label>
                    <Select
                      value={formData.staff_id}
                      onValueChange={(value) => setFormData({ ...formData, staff_id: value })}
                    >
                      <SelectTrigger id="staff_id" className="w-full">
                        <SelectValue placeholder="Select staff member" />
                      </SelectTrigger>
                      <SelectContent>
                        {staff.map((member) => (
                          <SelectItem key={member.id} value={member.id.toString()}>
                            <div className="flex items-center gap-2">
                              <span>{member.name} - {member.role}</span>
                              {member.attendance_status === "present" && !member.check_out_time && (
                                <span className="w-2 h-2 rounded-full bg-green-500" title="Checked In Today" />
                              )}
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="status">Status</Label>
                    <Select value={formData.status} onValueChange={(value) => setFormData({ ...formData, status: value })}>
                      <SelectTrigger id="status" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pending">Pending</SelectItem>
                        <SelectItem value="confirmed">Confirmed</SelectItem>
                        <SelectItem value="completed">Completed</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="notes">Notes (Optional)</Label>
                  <Textarea
                    id="notes"
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    placeholder="Any special requirements or notes..."
                    rows={2}
                  />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Right Column: Booking Summary */}
          <div>
            <Card className="py-0 gap-0 shadow-sm lg:sticky lg:top-4">
              <CardHeader className="px-5 py-3.5 border-b">
                <CardTitle className="flex items-center gap-2 text-base font-semibold">
                  <IndianRupee className="w-4 h-4 text-muted-foreground" />
                  Booking Summary
                </CardTitle>
              </CardHeader>
              <CardContent className="p-5 space-y-4">
                <div className="space-y-2.5 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Customer</span>
                    <span className="font-medium truncate max-w-[160px]">
                      {customer ? customer.full_name : "Not selected"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Date &amp; Time</span>
                    <span className="font-medium tabular-nums">
                      {formData.booking_date || "—"} {formData.booking_time ? `• ${formData.booking_time}` : ""}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Total Services</span>
                    <span className="font-medium tabular-nums">
                      {selectedServices.reduce((sum, s) => sum + s.quantity, 0)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Est. Duration</span>
                    <span className="font-medium tabular-nums">{calculateDuration()} min</span>
                  </div>
                  <div className="border-t pt-3 flex justify-between items-baseline">
                    <span className="font-semibold">Total Amount</span>
                    <span className="text-xl font-bold tabular-nums">{formatCurrency(calculateTotal())}</span>
                  </div>
                </div>

                <Button
                  type="submit"
                  className="w-full"
                  disabled={loading || !customer || selectedServices.length === 0}
                >
                  {loading ? "Creating..." : "Create Booking"}
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </form>

      {/* Modals */}
      <CustomerSelectionModal
        isOpen={showCustomerModal}
        onClose={() => setShowCustomerModal(false)}
        onSelect={handleCustomerSelect}
      />

      <ServiceSelectionModal
        open={showServiceModal}
        onClose={() => setShowServiceModal(false)}
        onApply={handleServicesApply}
        selectedServices={selectedServices}
      />
    </div>
  )
}
