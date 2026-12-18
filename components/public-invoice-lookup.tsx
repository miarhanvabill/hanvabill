"use client"

import React, { useState } from "react"
import { useRouter } from "next/navigation"
import { Receipt, Phone, FileText, ArrowRight, Loader2, AlertCircle, ShieldCheck } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { lookupPublicInvoiceByNumberAndPhone } from "@/app/actions/invoices"

interface PublicInvoiceLookupProps {
  invalidToken?: string
}

export function PublicInvoiceLookup({ invalidToken }: PublicInvoiceLookupProps) {
  const router = useRouter()
  const decodedToken = (() => {
    try {
      return decodeURIComponent(String(invalidToken || "")).trim()
    } catch {
      return String(invalidToken || "").trim()
    }
  })()

  const prefillInvoice = /^#?inv[-_0-9a-z]+$/i.test(decodedToken) ? decodedToken.replace(/^#+/, "") : ""

  const [invoiceNumber, setInvoiceNumber] = useState(prefillInvoice)
  const [phoneNumber, setPhoneNumber] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setIsLoading(true)
    try {
      const res = await lookupPublicInvoiceByNumberAndPhone(invoiceNumber, phoneNumber)
      if (res.success && res.share_token) {
        router.push(`/inv/${encodeURIComponent(res.share_token)}`)
        return
      }
      setErrorMsg(res.message || "Could not find a matching receipt.")
    } catch {
      setErrorMsg("Unable to look up receipt right now. Please try again.")
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-slate-100 flex items-center justify-center p-4">
      <Card className="w-full max-w-md border-slate-200/80 shadow-xl bg-white rounded-2xl overflow-hidden">
        <CardHeader className="bg-slate-900 text-white px-6 py-6 space-y-2">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <CardTitle className="text-lg font-bold tracking-tight">View Digital Bill</CardTitle>
              <CardDescription className="text-slate-300 text-xs">
                Access your itemized GST receipt & download PDF
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-6 space-y-5">
          {invalidToken && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="block">
                  That direct receipt link could not be loaded automatically. Enter your invoice number and mobile number below to open your bill.
                </span>
                {decodedToken && (
                  <span className="inline-block font-mono text-[11px] bg-amber-100/80 px-1.5 py-0.5 rounded text-amber-800 break-all">
                    Ref: {decodedToken.slice(0, 48)}
                  </span>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="inv-num" className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-slate-400" />
                Invoice Number
              </Label>
              <Input
                id="inv-num"
                placeholder="e.g. INV-1797574118381-8190"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                required
                className="h-11 rounded-xl border-slate-200 focus-visible:ring-slate-900 font-mono text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cust-phone" className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-slate-400" />
                Registered Mobile Number
              </Label>
              <Input
                id="cust-phone"
                type="tel"
                inputMode="numeric"
                placeholder="10-digit mobile number"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                required
                className="h-11 rounded-xl border-slate-200 focus-visible:ring-slate-900 text-sm"
              />
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {errorMsg}
              </div>
            )}

            <Button
              type="submit"
              disabled={isLoading}
              className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold gap-2"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Finding Receipt...
                </>
              ) : (
                <>
                  Open Digital Bill
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </Button>
          </form>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            <span>Verified receipt lookup by Hanva Billing</span>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
