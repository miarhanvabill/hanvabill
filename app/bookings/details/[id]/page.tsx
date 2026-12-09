"use client"

import { useState, useEffect } from "react"
import { useParams, useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageLoader } from "@/components/ui/page-loader"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { formatCurrency } from "@/lib/currency"
import { getBookingById, updateBookingStatus, getBookingServices } from "@/app/actions/bookings"
import { getCustomerById } from "@/app/actions/customers"
import { getStaffById } from "@/app/actions/staff"
import { CheckoutScreen } from "@/components/checkout-screen"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { InvoiceTemplate } from "@/components/invoice-template"
import { getBusinessSettings } from "@/app/actions/settings"
import { generateAndDownloadInvoicePDF } from "@/lib/invoice-pdf"
import { printInvoice } from "@/lib/invoice-actions"
import { Printer as Print, Download } from "lucide-react"
import {
  ArrowLeft,
  Edit,
  Phone,
  Mail,
  Calendar,
  Clock,
  User,
  IndianRupee,
  CreditCard,
  FileText,
  MessageSquare,
  CheckCircle,
  XCircle,
  AlertCircle,
} from "lucide-react"
import Link from "next/link"
import { toast } from "sonner"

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
  invoice_status?: string | null
  invoice_number?: string | null
  payment_method?: string | null
  rating?: number | null
  notes?: string | null
  created_at: string
}

interface CustomerDetails {
  id: number
  full_name: string
  email?: string | null
  phone_number: string
  avatar?: string | null
  [key: string]: any
}

interface StaffDetails {
  id: number
  name: string
  email?: string | null
  phone?: string | null
  role?: string | null
  specialization?: string | null
  avatar?: string | null
  [key: string]: any
}

interface BookingService {
  service_id: number
  service_name: string
  price: number
  quantity: number
}

export default function BookingDetailsPage() {
  const params = useParams()
  const router = useRouter()
  const [booking, setBooking] = useState<BookingDetails | null>(null)
  const [customer, setCustomer] = useState<CustomerDetails | null>(null)
  const [staff, setStaff] = useState<StaffDetails | null>(null)
  const [bookingServices, setBookingServices] = useState<BookingService[]>([])
  const [loading, setLoading] = useState(true)
  const [updating, setUpdating] = useState(false)
  const [showCheckout, setShowCheckout] = useState(false)
  const [showInvoiceModal, setShowInvoiceModal] = useState(false)
  const [bizSettings, setBizSettings] = useState<any>(null)

  useEffect(() => {
    const fetchBookingData = async () => {
      try {
        const bookingId = params.id as string

        const [bookingData, services, settingsData] = await Promise.all([
          getBookingById(bookingId),
          getBookingServices(bookingId).catch(() => []),
          getBusinessSettings().catch(() => null),
        ])

        if (!bookingData) {
          toast.error("Booking not found")
          router.push("/bookings")
          return
        }

        setBooking(bookingData)
        setBookingServices(services)
        if (settingsData) {
          setBizSettings(settingsData)
        }

        // Render immediately using customer/staff fields from getBookingById
        if (bookingData.customer_id) {
          setCustomer({
            id: bookingData.customer_id,
            full_name: (bookingData as any).customer_name || "Customer",
            phone_number: (bookingData as any).customer_phone || "",
          })
        }
        if (bookingData.staff_id) {
          setStaff({
            id: bookingData.staff_id,
            name: (bookingData as any).staff_name || "Staff",
          })
        }
        setLoading(false)

        // Enrich optional details (email, avatar, specialization) without blocking initial render
        Promise.all([
          getCustomerById(bookingData.customer_id.toString()).catch(() => null),
          bookingData.staff_id ? getStaffById(Number(bookingData.staff_id)).catch(() => null) : Promise.resolve(null),
        ]).then(([customerData, staffData]) => {
          if (customerData) setCustomer(customerData)
          if (staffData) setStaff(staffData)
        })
      } catch (error) {
        console.error("[v0] Error fetching booking data:", error)
        toast.error("Failed to load booking details")
        router.push("/bookings")
      } finally {
        setLoading(false)
      }
    }

    fetchBookingData()
  }, [params.id, router])

  const handleStatusUpdate = async (newStatus: string) => {
    if (!booking) return

    setUpdating(true)
    try {
      const result = await updateBookingStatus(booking.id, newStatus)
      if (result.success) {
        setBooking({ ...booking, status: newStatus as any })
        toast.success(result.message)
      } else {
        toast.error(result.message)
      }
    } catch (error) {
      toast.error("Failed to update booking status")
    } finally {
      setUpdating(false)
    }
  }

  const handleCheckout = () => {
    setShowCheckout(true)
  }

  const handleCheckoutComplete = async (invoice: any) => {
    try {
      await handleStatusUpdate("completed")
      setBooking((prev) =>
        prev
          ? {
              ...prev,
              status: "completed",
              invoice_status: "paid",
              invoice_number: invoice?.invoice_number || prev.invoice_number || null,
              payment_method: invoice?.payment_method || prev.payment_method || null,
            }
          : prev
      )
      setShowCheckout(false)
      toast.success("Payment completed successfully!")
    } catch (error) {
      toast.error("Failed to update booking status after payment")
    }
  }

  const handleCheckoutBack = () => {
    setShowCheckout(false)
  }

  const handleSendMessage = () => {
    if (!customer || !booking) return
    const message = `Hi ${customer.full_name}, this is regarding your booking ${booking.booking_number} scheduled for ${new Date(booking.booking_date).toLocaleDateString()} at ${booking.booking_time}.`
    const whatsappUrl = `https://wa.me/${customer.phone_number.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`
    window.open(whatsappUrl, "_blank")
    toast.success("Opening WhatsApp...")
  }

  const handleCallCustomer = () => {
    if (!customer) return
    window.open(`tel:${customer.phone_number}`, "_self")
    toast.success("Initiating call...")
  }

  const handleReschedule = () => {
    if (!booking) return
    router.push(`/bookings/details/${booking.id}/edit`)
    toast.info("Redirecting to edit booking...")
  }

  const taxRate = bizSettings?.business?.taxRate !== undefined ? Number(bizSettings.business.taxRate) : 18;
  const tax = Math.round((booking?.total_amount || 0) * (taxRate / 100));
  const servicePrice = (booking?.total_amount || 0) - tax;

  const handleGenerateInvoice = async () => {
    if (!booking) return

    // Parse notes to extract discount breakdown if present
    let couponCode: string | undefined = undefined;
    let couponDiscount = 0;
    let loyaltyDiscount = 0;
    let giftCardDiscount = 0;

    if (booking.notes) {
      const noteParts = booking.notes.split(' | ');
      for (const part of noteParts) {
        if (part.startsWith('Coupon: ')) {
          const match = part.match(/Coupon:\s*(.*?)\s*\(-(\d+(?:\.\d+)?)\)/);
          if (match) {
            couponCode = match[1];
            couponDiscount = parseFloat(match[2] || '0');
          } else {
            couponCode = part.replace('Coupon: ', '');
          }
        } else if (part.startsWith('Manual Discount: -')) {
          couponDiscount += parseFloat(part.replace('Manual Discount: -', '')) || 0;
        } else if (part.startsWith('Loyalty Redeemed: ₹')) {
          loyaltyDiscount = parseFloat(part.replace('Loyalty Redeemed: ₹', '')) || 0;
        } else if (part.startsWith('Gift Card Redeemed: ₹')) {
          giftCardDiscount = parseFloat(part.replace('Gift Card Redeemed: ₹', '')) || 0;
        }
      }
    }

    // Build items list from bookingServices or fallback to booking service_name
    const items = (bookingServices && bookingServices.length > 0)
      ? bookingServices.map((bs, i) => ({
          id: i + 1,
          description: bs.service_name,
          quantity: Number(bs.quantity) || 1,
          rate: Number(bs.price) || 0,
          amount: (Number(bs.price) || 0) * (Number(bs.quantity) || 1),
          staffName: staff?.name,
        }))
      : [
          {
            id: 1,
            description: booking.service_name || "Salon Service",
            quantity: 1,
            rate: servicePrice,
            amount: servicePrice,
            staffName: staff?.name || booking.staff_name,
          }
        ];

    const subtotal = items.reduce((acc, curr) => acc + curr.amount, 0);
    const totalDiscount = couponDiscount + loyaltyDiscount + giftCardDiscount;
    const computedGst = Math.round((subtotal - totalDiscount) * (taxRate / 100));
    const grandTotal = Number(booking.total_amount) || (subtotal - totalDiscount + computedGst);

    try {
      toast.loading("Generating PDF invoice...", { id: "invoice-pdf" })
      await generateAndDownloadInvoicePDF({
        invoiceNumber: booking.booking_number,
        bookingNumber: booking.booking_number,
        date: new Date(booking.booking_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
        time: booking.booking_time,
        customerName: customer?.full_name || "Walk-in Customer",
        customerPhone: customer?.phone_number || "",
        customerEmail: customer?.email || "",
        items: items,
        subtotal: subtotal,
        discount: totalDiscount,
        couponCode: couponCode,
        couponDiscount: couponDiscount,
        loyaltyDiscount: loyaltyDiscount,
        giftCardDiscount: giftCardDiscount,
        gstRate: taxRate,
        gstAmount: computedGst,
        totalAmount: grandTotal,
        paymentMethod: (booking as any).payment_method || "Cash",
        staffName: staff?.name || booking.staff_name,
        notes: booking.notes || undefined,
        businessName: bizSettings?.profile?.salonName || "Hanva Salon",
        businessAddress: bizSettings?.profile?.address || "",
        businessPhone: bizSettings?.profile?.phone || "",
        businessEmail: bizSettings?.profile?.email || "",
        businessGSTIN: bizSettings?.profile?.gstNumber || bizSettings?.profile?.gstin || "",
      })
      toast.success("Invoice PDF downloaded successfully!", { id: "invoice-pdf" })
    } catch (error) {
      console.error("Failed to generate PDF invoice:", error)
      toast.error("Failed to generate PDF invoice. Please try again.", { id: "invoice-pdf" })
    }
  }

  if (showCheckout && booking && customer && bookingServices.length > 0) {
    const checkoutCustomer = {
      id: customer.id,
      name: customer.full_name,
      email: customer.email || "",
      phone: customer.phone_number,
      address: "",
    }

    const cartItems = bookingServices.map((service) => ({
      id: service.service_id, // Use actual service ID, not booking ID
      name: service.service_name,
      price: service.price,
      quantity: service.quantity,
      type: "service" as const,
      staff_id: booking.staff_id || undefined,
      staff_name: booking.staff_name || undefined,
    }))

    return (
      <div className="flex-1 flex flex-col min-h-screen">
        <div className="bg-white border-b px-6 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold">Checkout - Booking {booking.booking_number}</h1>
              <p className="text-gray-600">Complete payment for your booking</p>
            </div>
          </div>
        </div>
        <main className="flex-1 p-6 bg-gray-50">
          <div className="max-w-7xl mx-auto">
            <CheckoutScreen
              customer={checkoutCustomer}
              cartItems={cartItems}
              onComplete={handleCheckoutComplete}
              onBack={handleCheckoutBack}
            />
          </div>
        </main>
      </div>
    )
  }

  if (loading) {
    return <PageLoader fullScreen label="Loading booking details..." sublabel="Fetching services, staff & payment info" />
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

  const getStatusColor = (status: string) => {
    switch (status) {
      case "completed":
        return "bg-green-100 text-green-800"
      case "confirmed":
        return "bg-blue-100 text-blue-800"
      case "pending":
        return "bg-orange-100 text-orange-800"
      case "cancelled":
        return "bg-red-100 text-red-800"
      default:
        return "bg-gray-100 text-gray-800"
    }
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "completed":
        return <CheckCircle className="h-4 w-4" />
      case "confirmed":
        return <CheckCircle className="h-4 w-4" />
      case "pending":
        return <AlertCircle className="h-4 w-4" />
      case "cancelled":
        return <XCircle className="h-4 w-4" />
      default:
        return <AlertCircle className="h-4 w-4" />
    }
  }


  const isPaid =
    booking.invoice_status === "paid" ||
    booking.invoice_status === "completed" ||
    booking.status === "completed"

  const formatTime12h = (timeStr?: string | null) => {
    if (!timeStr) return ""
    const [hStr, mStr = "00"] = String(timeStr).split(":")
    const h = Number(hStr)
    if (Number.isNaN(h)) return String(timeStr).slice(0, 5)
    const ampm = h >= 12 ? "pm" : "am"
    const h12 = h % 12 || 12
    return `${h12}:${mStr.slice(0, 2)} ${ampm}`
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="bg-white border rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <Button variant="outline" size="sm" onClick={() => router.back()} className="shrink-0 gap-1.5">
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-gray-900 truncate">
                Booking {booking.booking_number}
              </h1>
              <Badge className={`${getStatusColor(booking.status)} capitalize text-xs`}>
                {booking.status.replace("-", " ")}
              </Badge>
              {isPaid && (
                <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 text-xs">
                  Paid
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Created {new Date(booking.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button variant="outline" size="sm" onClick={() => setShowInvoiceModal(true)} className="gap-1.5">
            <FileText className="h-4 w-4" />
            View Invoice
          </Button>
          <Link href={`/bookings/details/${booking.id}/edit`}>
            <Button size="sm" className="gap-1.5">
              <Edit className="h-4 w-4" />
              Edit Booking
            </Button>
          </Link>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* Left 2 Columns */}
        <div className="lg:col-span-2 space-y-5">
          {/* Service & Schedule Card */}
          <Card className="py-0 gap-0 shadow-sm">
            <CardHeader className="px-5 py-3.5 border-b flex flex-row items-center justify-between">
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                Appointment &amp; Service Details
              </CardTitle>
              <span className="text-xs font-medium text-muted-foreground">
                {new Date(booking.booking_date).toLocaleDateString("en-IN", {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}{" "}
                • {formatTime12h(booking.booking_time)}
              </span>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Service</p>
                  <h3 className="text-lg font-semibold text-gray-900 mt-0.5">{booking.service_name}</h3>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Amount</p>
                  <p className="text-lg font-bold tabular-nums text-gray-900 mt-0.5">
                    {formatCurrency(booking.total_amount)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3 border-t text-sm">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Calendar className="h-4 w-4 shrink-0" />
                  <span>{new Date(booking.booking_date).toLocaleDateString("en-IN")}</span>
                </div>
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Clock className="h-4 w-4 shrink-0" />
                  <span>{formatTime12h(booking.booking_time)}</span>
                </div>
                <div className="flex items-center gap-2 text-muted-foreground">
                  {getStatusIcon(booking.status)}
                  <span className="capitalize">{booking.status.replace("-", " ")}</span>
                </div>
              </div>

              {booking.notes && (
                <div className="pt-3 border-t">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
                    Special Notes
                  </p>
                  <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    {booking.notes}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Customer & Assigned Staff */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <Card className="py-0 gap-0 shadow-sm">
              <CardHeader className="px-5 py-3.5 border-b flex flex-row items-center justify-between">
                <CardTitle className="text-base font-semibold flex items-center gap-2">
                  <User className="h-4 w-4 text-muted-foreground" />
                  Customer
                </CardTitle>
                {customer && (
                  <Link href={`/customers/${customer.id}`} className="text-xs font-medium text-muted-foreground hover:text-foreground">
                    View Profile →
                  </Link>
                )}
              </CardHeader>
              <CardContent className="p-5">
                {customer ? (
                  <div className="flex items-center gap-3.5">
                    <Avatar className="h-12 w-12 shrink-0 border">
                      {customer.avatar && <AvatarImage src={customer.avatar} alt={customer.full_name} />}
                      <AvatarFallback className="bg-slate-100 text-slate-700 font-semibold">
                        {customer.full_name
                          .split(" ")
                          .map((n) => n[0])
                          .join("")
                          .slice(0, 2)
                          .toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <Link href={`/customers/${customer.id}`} className="font-semibold text-sm text-gray-900 hover:underline block truncate">
                        {customer.full_name}
                      </Link>
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-0.5">
                        <Phone className="h-3 w-3 shrink-0" />
                        <span>{customer.phone_number}</span>
                      </div>
                      {customer.email && (
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-0.5 truncate">
                          <Mail className="h-3 w-3 shrink-0" />
                          <span className="truncate">{customer.email}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No customer information</p>
                )}
              </CardContent>
            </Card>

            <Card className="py-0 gap-0 shadow-sm">
              <CardHeader className="px-5 py-3.5 border-b flex flex-row items-center justify-between">
                <CardTitle className="text-base font-semibold flex items-center gap-2">
                  <User className="h-4 w-4 text-muted-foreground" />
                  Assigned Staff
                </CardTitle>
                {staff && (
                  <Link href={`/staff/${staff.id}`} className="text-xs font-medium text-muted-foreground hover:text-foreground">
                    View Profile →
                  </Link>
                )}
              </CardHeader>
              <CardContent className="p-5">
                {staff ? (
                  <div className="flex items-center gap-3.5">
                    <Avatar className="h-12 w-12 shrink-0 border">
                      {staff.avatar && <AvatarImage src={staff.avatar} alt={staff.name} />}
                      <AvatarFallback className="bg-slate-100 text-slate-700 font-semibold">
                        {staff.name
                          .split(" ")
                          .map((n) => n[0])
                          .join("")
                          .slice(0, 2)
                          .toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <Link href={`/staff/${staff.id}`} className="font-semibold text-sm text-gray-900 hover:underline block truncate">
                        {staff.name}
                      </Link>
                      <p className="text-xs text-muted-foreground mt-0.5 capitalize">
                        {staff.specialization || "Salon Staff"}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No staff assigned</p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Right Column: Payment Summary & Quick Actions */}
        <div className="space-y-5">
          <Card className="py-0 gap-0 shadow-sm">
            <CardHeader className="px-5 py-3.5 border-b">
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-muted-foreground" />
                Payment Summary
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              <div className="space-y-2 text-sm">
                <div className="flex justify-between text-muted-foreground">
                  <span>Service Price</span>
                  <span className="tabular-nums text-foreground">{formatCurrency(servicePrice)}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Tax ({taxRate}%)</span>
                  <span className="tabular-nums text-foreground">{formatCurrency(tax)}</span>
                </div>
                <div className="border-t pt-2.5 flex justify-between font-bold text-base">
                  <span>Total Amount</span>
                  <span className="tabular-nums">{formatCurrency(booking.total_amount)}</span>
                </div>
              </div>

              <div className="pt-2 border-t space-y-2">
                {booking.status === "pending" ? (
                  <Button className="w-full" onClick={handleCheckout}>
                    <CreditCard className="h-4 w-4 mr-2" />
                    Proceed to Checkout
                  </Button>
                ) : booking.status === "confirmed" ? (
                  <Button className="w-full" onClick={() => handleStatusUpdate("completed")} disabled={updating}>
                    <CheckCircle className="h-4 w-4 mr-2" />
                    Mark as Completed
                  </Button>
                ) : (
                  <div className="w-full rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold py-2 px-3 text-center">
                    {booking.status === "completed" ? "✓ Service Completed & Paid" : "Booking Cancelled"}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="py-0 gap-0 shadow-sm">
            <CardHeader className="px-5 py-3.5 border-b">
              <CardTitle className="text-base font-semibold">Actions</CardTitle>
            </CardHeader>
            <CardContent className="p-4 grid grid-cols-2 gap-2">
              <Button variant="outline" size="sm" onClick={handleSendMessage} className="justify-start gap-2 text-xs">
                <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                Message
              </Button>
              <Button variant="outline" size="sm" onClick={handleCallCustomer} className="justify-start gap-2 text-xs">
                <Phone className="h-3.5 w-3.5 shrink-0" />
                Call
              </Button>
              <Button variant="outline" size="sm" onClick={handleReschedule} className="justify-start gap-2 text-xs">
                <Calendar className="h-3.5 w-3.5 shrink-0" />
                Reschedule
              </Button>
              <Button variant="outline" size="sm" onClick={handleGenerateInvoice} className="justify-start gap-2 text-xs">
                <Download className="h-3.5 w-3.5 shrink-0" />
                Download PDF
              </Button>
              {booking.status !== "cancelled" && (
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => handleStatusUpdate("cancelled")}
                  disabled={updating}
                  className="col-span-2 justify-center gap-2 text-xs mt-1"
                >
                  <XCircle className="h-3.5 w-3.5 shrink-0" />
                  Cancel Booking
                </Button>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      <Dialog open={showInvoiceModal} onOpenChange={setShowInvoiceModal}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto p-6 md:p-8 print:w-full print:max-w-none print:m-0 print:p-0 print:border-none print:shadow-none bg-slate-50">
          <div className="flex justify-end mb-4 print:hidden gap-2">
            <Button variant="outline" onClick={() => setShowInvoiceModal(false)}>Cancel</Button>
            <Button onClick={handleGenerateInvoice} className="gap-2">
              <Download className="w-4 h-4" />
              Download PDF
            </Button>
            <Button onClick={() => printInvoice("invoice-template-wrapper-booking")} className="gap-2">
              <Print className="w-4 h-4" />
              Print
            </Button>
          </div>
          {booking && customer && (() => {
            
                  // Parse notes to extract discount breakdown
                  let couponCode = undefined;
                  let couponDiscount = 0;
                  let loyaltyDiscount = 0;
                  let giftCardDiscount = 0;
                  let loyaltyPointsEarned = undefined;
                  let loyaltyPointsAvailable = undefined;
                  
                  if (booking.notes) {
                    const noteParts = booking.notes.split(' | ');
                    for (const part of noteParts) {
                      if (part.startsWith('Coupon: ')) {
                        const match = part.match(/Coupon:\s*(.*?)\s*\(-(\d+(?:\.\d+)?)\)/);
                        if (match) {
                          couponCode = match[1];
                          couponDiscount = parseFloat(match[2] || '0');
                        } else {
                          couponCode = part.replace('Coupon: ', '');
                        }
                      } else if (part.startsWith('Manual Discount: -')) {
                        couponDiscount += parseFloat(part.replace('Manual Discount: -', '')) || 0;
                      } else if (part.startsWith('Loyalty Redeemed: ₹')) {
                        loyaltyDiscount = parseFloat(part.replace('Loyalty Redeemed: ₹', '')) || 0;
                      } else if (part.startsWith('Gift Card Redeemed: ₹')) {
                        giftCardDiscount = parseFloat(part.replace('Gift Card Redeemed: ₹', '')) || 0;
                      } else if (part.startsWith('Points Earned: ')) {
                        loyaltyPointsEarned = parseInt(part.replace('Points Earned: ', ''), 10) || undefined;
                      } else if (part.startsWith('Points Balance: ')) {
                        loyaltyPointsAvailable = parseInt(part.replace('Points Balance: ', ''), 10) || undefined;
                      }
                    }
                  }

                  const genericDiscount = Math.max(0, bookingServices.reduce((acc, curr) => acc + (curr.price * curr.quantity), 0) - (booking.total_amount / 1.18) - couponDiscount - loyaltyDiscount - giftCardDiscount);

            return (
            <div className="print:block w-full bg-white shadow-xl rounded-xl border border-slate-100 overflow-hidden" id="invoice-template-wrapper-booking">
              <InvoiceTemplate 
                data={{
                  invoiceNumber: booking.booking_number,
                  invoiceDate: booking.created_at,
                  dueDate: booking.created_at,
                  customerName: customer.full_name || "Walk-in Customer",
                  customerPhone: customer.phone_number || "",
                  customerEmail: customer.email || "",
                  items: bookingServices.length > 0 ? bookingServices.map((bs, i) => ({
                    id: i + 1,
                    description: bs.service_name,
                    quantity: Number(bs.quantity) || 1,
                    rate: Number(bs.price) || 0,
                    amount: (Number(bs.price) || 0) * (Number(bs.quantity) || 1),
                    staffName: staff?.name || booking.staff_name,
                  })) : [{
                    id: 1,
                    description: booking.service_name || "Salon Service",
                    quantity: 1,
                    rate: servicePrice,
                    amount: servicePrice,
                    staffName: staff?.name || booking.staff_name,
                  }],
                  subtotal: bookingServices.length > 0
                    ? bookingServices.reduce((acc, curr) => acc + (Number(curr.price) * Number(curr.quantity)), 0)
                    : servicePrice,
                  discount: genericDiscount,
                  couponCode,
                  couponDiscount,
                  loyaltyDiscount,
                  giftCardDiscount,
                  loyaltyPointsEarned,
                  loyaltyPointsAvailable,
                  gstRate: taxRate,
                  isInterState: false,
                  placeOfSupply: "Karnataka",
                  businessLogo: bizSettings?.profile?.logo || "",
                  businessName: bizSettings?.profile?.salonName || "Hanva Salon",
                  businessAddress: bizSettings?.profile?.address || "",
                  businessPhone: bizSettings?.profile?.phone || "",
                  businessEmail: bizSettings?.profile?.email || "",
                  businessGSTIN: bizSettings?.profile?.gstNumber || bizSettings?.profile?.gstin || "",
                  businessPAN: "",
                  sacCode: "999599"
                }}
                className="shadow-none border-none rounded-none"
              />
            </div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  )
}