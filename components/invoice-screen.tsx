"use client"

import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { CheckCircle, Download, Printer as Print, Share, Plus, User, CreditCard, MessageCircle } from "lucide-react"
import { toast } from "sonner"
import { downloadInvoicePDF, printInvoice } from "@/lib/invoice-actions"
import { getBusinessSettings } from "@/app/actions/settings"
import { InvoiceTemplate } from "@/components/invoice-template"
import { useEffect } from "react"

export interface Customer {
  id: number
  name: string
  email: string
  phone: string
  address?: string
}

interface CartItem {
  id: number
  name: string
  price: number
  quantity: number
  type: "service" | "product" | "package" | "membership"
  staff_id?: number
  staff_name?: string
  duration?: number
  validityDays?: number
}

export interface Invoice {
  id: number
  customer: Customer
  items: CartItem[]
  subtotal: number
  discount: number
  gst: number
  total: number
  taxInclusive?: boolean
  taxRate?: number
  couponCode?: string
  couponDiscount?: number
  loyaltyDiscount?: number
  giftCardDiscount?: number
  share_token?: string
  loyaltyPointsAvailable?: number
  loyaltyPointsEarned?: number
  payment_method: string
  notes?: string
  created_at: string
}

interface InvoiceScreenProps {
  invoice: Invoice
  onStartNewSale: () => void
}

export function InvoiceScreen({ invoice, onStartNewSale }: InvoiceScreenProps) {
  const [downloading, setDownloading] = useState(false)
  const [printing, setPrinting] = useState(false)
  const [bizSettings, setBizSettings] = useState<any>(null)

  useEffect(() => {
    getBusinessSettings().then(setBizSettings).catch(console.error)
  }, [])

  const bizProfile = bizSettings?.profile || {}
  const bizOps = bizSettings?.business || {}

  const isTaxInclusive = invoice.taxInclusive !== undefined 
    ? Boolean(invoice.taxInclusive)
    : (bizSettings?.payments?.taxInclusive !== undefined ? Boolean(bizSettings.payments.taxInclusive) : true)

  const currentTaxRate = invoice.taxRate !== undefined
    ? Number(invoice.taxRate)
    : (bizOps?.taxRate !== undefined ? Number(bizOps.taxRate) : 18)

  const handleDownload = async () => {
    setDownloading(true)
    try {
      const invoiceData = {
        invoiceNumber: invoice.id.toString(),
        invoiceDate: invoice.created_at,
        dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(), // 30 days from now
        customerName: invoice.customer.name,
        customerAddress: invoice.customer.address,
        customerPhone: invoice.customer.phone,
        customerEmail: invoice.customer.email,
        items: invoice.items.map((item, index) => ({
          id: index + 1,
          description: item.name,
          quantity: Number(item.quantity),
                  rate: Number(item.price),
                  amount: Number(item.price) * Number(item.quantity),
        })),
        subtotal: invoice.subtotal,
                discount: invoice.discount,
                couponCode: invoice.couponCode,
                couponDiscount: invoice.couponDiscount,
                loyaltyDiscount: invoice.loyaltyDiscount,
                giftCardDiscount: invoice.giftCardDiscount,
                loyaltyPointsAvailable: invoice.loyaltyPointsAvailable,
                loyaltyPointsEarned: invoice.loyaltyPointsEarned,
                gstRate: currentTaxRate,
                gstAmount: Number(invoice.gst),
                totalAmount: Number(invoice.total),
                taxInclusive: isTaxInclusive,
        placeOfSupply: "Karnataka",
      }


      // Capture the invoice template DOM element
      // Use native print dialog which has a "Save as PDF" option and supports modern CSS
      window.print();

    } catch (error) {
      console.error("Error downloading invoice:", error)
      toast.error("Couldn't download the invoice. Please try again.")
    } finally {
      setDownloading(false)
    }
  }

  const handlePrint = async () => {
    setPrinting(true)
    try {
      printInvoice("invoice-template-wrapper", `Invoice #${invoice.id}`)
    } catch (error) {
      console.error("Error printing invoice:", error)
      window.print()
    } finally {
      setPrinting(false)
    }
  }

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Invoice #${invoice.id}`,
          text: `Invoice for ${invoice.customer.name} - Total: ₹${Number(invoice.total).toFixed(2)}`,
          url: invoice.share_token ? `${window.location.origin}/inv/${invoice.share_token}` : window.location.href,
        })
      } catch (error) {
        console.error("Error sharing:", error)
      }
    } else {
      // Fallback for browsers that don't support Web Share API
      const urlToShare = invoice.share_token ? `${window.location.origin}/inv/${invoice.share_token}` : window.location.href;
      navigator.clipboard.writeText(urlToShare)
      toast.success("Invoice link copied")
    }
  }

  const handleWhatsAppShare = () => {
    const rawPhone = (invoice.customer.phone || "").replace(/\D/g, "")
    const cleanPhone = rawPhone.length === 10 ? `91${rawPhone}` : rawPhone
    const invoiceUrl = invoice.share_token ? `${window.location.origin}/inv/${invoice.share_token}` : window.location.href
    const salon = bizProfile.salonName || "Hanva Salon"
    const text = `Hi ${invoice.customer.name || "Customer"}, thank you for visiting ${salon}! 🌸\n\nYour Invoice #${invoice.id} for ₹${Number(invoice.total).toFixed(2)} is ready.\nView & download your bill here:\n${invoiceUrl}\n\nWe look forward to seeing you again!`
    const isWalkIn = !rawPhone || rawPhone === "0000000000" || rawPhone.endsWith("0000000000")
    const url = !isWalkIn
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`
    window.open(url, "_blank")
  }

  const generateInvoiceText = () => {
    return `
INVOICE #${invoice.id}
Date: ${new Date(invoice.created_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}

CUSTOMER:
${invoice.customer.name}
${invoice.customer.phone}
${invoice.customer.email}

ITEMS:
${invoice.items
  .map((item) => `${item.name} x${item.quantity} - ₹${(Number(item.price) * Number(item.quantity)).toFixed(2)}`)
  .join("\n")}

SUMMARY:
Subtotal: ₹${Number(invoice.subtotal).toFixed(2)}
Discount: ₹${Number(invoice.discount).toFixed(2)}
GST: ₹${Number(invoice.gst).toFixed(2)}
Total: ₹${Number(invoice.total).toFixed(2)}

Payment Method: ${invoice.payment_method.toUpperCase()}
${invoice.notes ? `Notes: ${invoice.notes}` : ""}

Thank you for your business!
    `.trim()
  }

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 2,
    }).format(amount)
  }

  const getPaymentMethodIcon = (method: string) => {
    switch (method.toLowerCase()) {
      case "card":
        return <CreditCard className="w-4 h-4" />
      case "cash":
        return <span className="w-4 h-4 text-center">💵</span>
      case "upi":
        return <span className="w-4 h-4 text-center">📱</span>
      default:
        return <CreditCard className="w-4 h-4" />
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Success Header */}
      <Card className="border-green-200 bg-green-50 print:hidden">
        <CardContent className="p-6 text-center">
          <CheckCircle className="w-16 h-16 text-green-600 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-green-800 mb-2">Payment Successful!</h1>
          <p className="text-green-700">Invoice #{invoice.id} has been generated successfully</p>
        </CardContent>
      </Card>

      {/* Invoice Details */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Invoice Content */}
        <div className="lg:col-span-2 overflow-x-auto print:col-span-3">
          <div className="w-full" id="invoice-template-wrapper">
            <InvoiceTemplate 
              data={{
                invoiceNumber: `${invoice.id}`,
                invoiceDate: invoice.created_at,
                dueDate: invoice.created_at,
                customerName: invoice.customer.name || "Walk-in Customer",
                customerAddress: invoice.customer.address || "",
                customerPhone: invoice.customer.phone || "",
                customerEmail: invoice.customer.email || "",
                items: invoice.items.map((item, index) => ({
                  id: index + 1,
                  description: item.name,
                  quantity: item.quantity,
                  rate: item.price,
                  amount: item.price * item.quantity,
                  staffName: item.staff_name,
                })),
                subtotal: Number(invoice.subtotal),
                discount: Number(invoice.discount),
                couponDiscount: Number(invoice.couponDiscount || 0),
                loyaltyDiscount: Number(invoice.loyaltyDiscount || 0),
                giftCardDiscount: Number(invoice.giftCardDiscount || 0),
                loyaltyPointsAvailable: invoice.loyaltyPointsAvailable,
                loyaltyPointsEarned: invoice.loyaltyPointsEarned,
                gstRate: currentTaxRate,
                gstAmount: Number(invoice.gst),
                total: Number(invoice.total),
                taxInclusive: isTaxInclusive,
                isInterState: false,
                placeOfSupply: "Karnataka",
                businessLogo: bizProfile.logo || "",
                businessName: bizProfile.salonName || "Hanva Salon",
                businessAddress: bizProfile.address || "Business Address",
                businessPhone: bizProfile.phone || "",
                businessEmail: bizProfile.email || "",
                businessGSTIN: bizProfile.gstNumber || "",
                businessPAN: "",
                sacCode: "999599"
              }} 
            />
          </div>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {/* Bill Summary */}
          <Card className="print:hidden">
            <CardHeader>
              <CardTitle>Bill Summary</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span>Subtotal:</span>
                  <span>{formatCurrency(invoice.subtotal)}</span>
                </div>

                {invoice.discount > 0 && (
                  <div className="flex justify-between text-green-600">
                    <span>Manual Discount:</span>
                    <span>-{formatCurrency(invoice.discount)}</span>
                  </div>
                )}
                {(invoice.couponDiscount || 0) > 0 && (
                  <div className="flex justify-between text-emerald-600">
                    <span>Coupon {invoice.couponCode ? `(${invoice.couponCode})` : ''}:</span>
                    <span>-{formatCurrency(invoice.couponDiscount!)}</span>
                  </div>
                )}
                {(invoice.loyaltyDiscount || 0) > 0 && (
                  <div className="flex justify-between text-emerald-600">
                    <span>Loyalty Redeemed:</span>
                    <span>-{formatCurrency(invoice.loyaltyDiscount!)}</span>
                  </div>
                )}
                {(invoice.giftCardDiscount || 0) > 0 && (
                  <div className="flex justify-between text-purple-600">
                    <span>Gift Card:</span>
                    <span>-{formatCurrency(invoice.giftCardDiscount!)}</span>
                  </div>
                )}

                <div className="flex justify-between">
                  <span>GST ({currentTaxRate}%{isTaxInclusive ? " included" : ""}):</span>
                  <span>{formatCurrency(invoice.gst)}</span>
                </div>

                <Separator />

                <div className="flex justify-between text-lg font-semibold">
                  <span>Total Paid:</span>
                  <span>{formatCurrency(invoice.total)}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Actions */}
          <Card className="print:hidden">
            <CardHeader>
              <CardTitle>Actions</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button onClick={handleDownload} disabled={downloading} className="w-full gap-2">
                <Download className="w-4 h-4" />
                {downloading ? "Preparing..." : "Print / Save PDF"}
              </Button>

              <Button
                onClick={handlePrint}
                disabled={printing}
                variant="outline"
                className="w-full gap-2 bg-transparent"
              >
                <Print className="w-4 h-4" />
                {printing ? "Preparing..." : "Print Invoice"}
              </Button>

              <Button
                onClick={handleWhatsAppShare}
                variant="outline"
                className="w-full gap-2 border-emerald-300 text-emerald-800 hover:bg-emerald-50 bg-emerald-50/50"
              >
                <MessageCircle className="w-4 h-4 text-emerald-600" />
                Send via WhatsApp
              </Button>

              <Button onClick={handleShare} variant="outline" className="w-full gap-2 bg-transparent">
                <Share className="w-4 h-4" />
                Share Invoice
              </Button>

              <Separator />

              <Button onClick={onStartNewSale} className="w-full gap-2 bg-green-600 hover:bg-green-700">
                <Plus className="w-4 h-4" />
                Start New Sale
              </Button>
            </CardContent>
          </Card>

          {/* Quick Stats */}
          <Card>
            <CardHeader>
              <CardTitle>Transaction Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-600">Invoice ID:</span>
                <span className="font-mono">#{invoice.id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Items Count:</span>
                <span>{invoice.items.reduce((sum, item) => sum + item.quantity, 0)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Payment Method:</span>
                <span className="capitalize">{invoice.payment_method}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Transaction Time:</span>
                <span>{new Date(invoice.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" })}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
