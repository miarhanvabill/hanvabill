"use client"

import type React from "react"

import { useState, useEffect } from "react"
import { useParams, useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { getBookingById, getBookingServices, updateBooking } from "@/app/actions/bookings"
import { getCustomers } from "@/app/actions/customers"
import { getStaff } from "@/app/actions/staff"
import { getServices } from "@/app/actions/services"
import { ArrowLeft, Save, Calendar, User, Scissors } from "lucide-react"
import { toast } from "sonner"

function toDateInputValue(value: unknown): string {
  if (!value) return ""
  const str = String(value).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str
  const parsed = new Date(str)
  if (Number.isNaN(parsed.getTime())) return ""
  return parsed.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
}

interface BookingDetails {
  id: number
  booking_number: string
  customer_id: number
  staff_id: number | null
  service_name: string
  staff_name: string
  booking_date: string
  booking_time: string
  total_amount: number
  status: "completed" | "confirmed" | "cancelled" | "pending"
  notes?: string | null
}

export default function EditBookingPage() {
  const params = useParams()
  const router = useRouter()
  const [booking, setBooking] = useState<BookingDetails | null>(null)
  const [customers, setCustomers] = useState<any[]>([])
  const [staff, setStaff] = useState<any[]>([])
  const [services, setServices] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  // Form state
  const [formData, setFormData] = useState({
    customer_id: "",
    staff_id: "",
    service_id: "",
    booking_date: "",
    booking_time: "",
    total_amount: "",
    status: "",
    notes: "",
  })

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [bookingData, customersData, staffData, servicesData, bookingServicesData] = await Promise.all([
          getBookingById(params.id as string),
          getCustomers(),
          getStaff(),
          getServices(),
          getBookingServices(params.id as string),
        ])

        if (!bookingData) {
          toast.error("Booking not found")
          router.push("/bookings")
          return
        }

        setBooking(bookingData)
        setCustomers(customersData)
        setStaff(staffData)
        setServices(servicesData)

        const initialServiceId = bookingServicesData.length > 0 ? bookingServicesData[0].service_id.toString() : ""

        // Set form data
        setFormData({
          customer_id: bookingData.customer_id.toString(),
          staff_id: bookingData.staff_id ? bookingData.staff_id.toString() : "",
          service_id: initialServiceId,
          booking_date: toDateInputValue(bookingData.booking_date),
          booking_time: (bookingData.booking_time || "").slice(0, 5),
          total_amount: bookingData.total_amount.toString(),
          status: bookingData.status,
          notes: bookingData.notes || "",
        })
      } catch (error) {
        console.error("Error fetching data:", error)
        toast.error("Failed to load booking data")
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [params.id, router])

  const handleInputChange = (field: string, value: string) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!booking) return

    setSaving(true)
    try {
      if (!formData.customer_id || !formData.booking_date || !formData.booking_time) {
        toast.error("Please fill in all required fields")
        return
      }

      const result = await updateBooking({
        bookingId: booking.id,
        customerId: Number(formData.customer_id),
        staffId: formData.staff_id ? Number(formData.staff_id) : null,
        bookingDate: formData.booking_date,
        bookingTime: formData.booking_time,
        totalAmount: parseFloat(formData.total_amount) || 0,
        status: formData.status as any,
        notes: formData.notes,
        serviceIds: formData.service_id ? [Number(formData.service_id)] : undefined,
      })

      if (result.success) {
        toast.success(result.message || "Booking updated successfully!")
        router.push(`/bookings/details/${booking.id}`)
      } else {
        toast.error(result.message)
      }
    } catch (error) {
      console.error("Error updating booking:", error)
      toast.error("Failed to update booking")
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-900 mx-auto"></div>
          <p className="mt-2 text-gray-600">Loading booking details...</p>
        </div>
      </div>
    )
  }

  if (!booking) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-screen">
        <div className="text-center">
          <p className="text-gray-500">Booking not found</p>
          <Button onClick={() => router.back()} className="mt-4">
            Go Back
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 flex flex-col min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-gray-900 truncate">
              Edit Booking {booking.booking_number}
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Modify booking details and appointment information
            </p>
          </div>
          <Button variant="outline" onClick={() => router.back()} className="shrink-0">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
        </div>
      </header>

      <main className="flex-1 p-6">
        <div className="max-w-7xl mx-auto">
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Customer and Booking Details */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
              <Card className="h-full flex flex-col shadow-sm">
                <CardHeader className="pb-4">
                  <CardTitle className="flex items-center text-base font-semibold">
                    <User className="h-4 w-4 mr-2 text-gray-500" />
                    Customer Details
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 flex-1">
                  <div className="space-y-1.5">
                    <Label htmlFor="customer">Customer *</Label>
                    <Select
                      value={formData.customer_id}
                      onValueChange={(value) => handleInputChange("customer_id", value)}
                    >
                      <SelectTrigger id="customer" className="w-full">
                        <SelectValue placeholder="Select customer" />
                      </SelectTrigger>
                      <SelectContent>
                        {customers.map((customer) => (
                          <SelectItem key={customer.id} value={customer.id.toString()}>
                            {customer.full_name} - {customer.phone_number}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="staff">Assigned Staff</Label>
                    <Select
                      value={formData.staff_id || "unassigned"}
                      onValueChange={(value) => handleInputChange("staff_id", value === "unassigned" ? "" : value)}
                    >
                      <SelectTrigger id="staff" className="w-full">
                        <SelectValue placeholder="Select staff member" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="unassigned">Unassigned (Any Staff)</SelectItem>
                        {staff.map((member) => (
                          <SelectItem key={member.id} value={member.id.toString()}>
                            {member.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </CardContent>
              </Card>

              <Card className="h-full flex flex-col shadow-sm">
                <CardHeader className="pb-4">
                  <CardTitle className="flex items-center text-base font-semibold">
                    <Calendar className="h-4 w-4 mr-2 text-gray-500" />
                    Booking Details
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 flex-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="booking_date">Date *</Label>
                      <Input
                        id="booking_date"
                        type="date"
                        value={formData.booking_date}
                        onChange={(e) => handleInputChange("booking_date", e.target.value)}
                        required
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="booking_time">Time *</Label>
                      <Input
                        id="booking_time"
                        type="time"
                        value={formData.booking_time}
                        onChange={(e) => handleInputChange("booking_time", e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="status">Status</Label>
                    <Select value={formData.status} onValueChange={(value) => handleInputChange("status", value)}>
                      <SelectTrigger id="status" className="w-full">
                        <SelectValue placeholder="Select status" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pending">Pending</SelectItem>
                        <SelectItem value="confirmed">Confirmed</SelectItem>
                        <SelectItem value="completed">Completed</SelectItem>
                        <SelectItem value="cancelled">Cancelled</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Service and Payment Details */}
            <Card className="shadow-sm">
              <CardHeader className="pb-4">
                <CardTitle className="flex items-center text-base font-semibold">
                  <Scissors className="h-4 w-4 mr-2 text-gray-500" />
                  Service & Payment Details
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="service">Service</Label>
                    <Select
                      value={formData.service_id || "none"}
                      onValueChange={(value) => {
                        const sId = value === "none" ? "" : value
                        handleInputChange("service_id", sId)
                        const s = services.find((srv) => srv.id.toString() === sId)
                        if (s) {
                          handleInputChange("total_amount", s.price?.toString() || "0")
                        }
                      }}
                    >
                      <SelectTrigger id="service" className="w-full">
                        <SelectValue placeholder="Select service" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No specific service</SelectItem>
                        {services.map((service) => (
                          <SelectItem key={service.id} value={service.id.toString()}>
                            {service.name} (₹{service.price})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="total_amount">Total Amount (₹)</Label>
                    <Input
                      id="total_amount"
                      type="number"
                      step="0.01"
                      value={formData.total_amount}
                      onChange={(e) => handleInputChange("total_amount", e.target.value)}
                      placeholder="0.00"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="notes">Special Notes</Label>
                  <Textarea
                    id="notes"
                    value={formData.notes}
                    onChange={(e) => handleInputChange("notes", e.target.value)}
                    placeholder="Add any special instructions or notes..."
                    rows={3}
                  />
                </div>
              </CardContent>
            </Card>

            {/* Action Bar */}
            <Card className="shadow-sm">
              <CardContent className="px-6 py-4 flex items-center justify-end gap-3">
                <Button type="button" variant="outline" onClick={() => router.back()}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  <Save className="h-4 w-4 mr-2" />
                  {saving ? "Saving..." : "Save Changes"}
                </Button>
              </CardContent>
            </Card>
          </form>
        </div>
      </main>
    </div>
  )
}
