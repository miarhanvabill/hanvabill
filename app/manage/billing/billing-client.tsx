"use client"

import { useState } from "react"
import Link from "next/link"
import { Check, CreditCard, Download, Loader2, Wallet, ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { upgradePlan, type TenantSubscription, type BillingHistory } from "@/app/actions/tenant-billing"
import type { WhatsAppWalletSummary } from "@/app/actions/whatsapp-credits"
import { useToast } from "@/components/ui/use-toast"
import { PageHeader } from "@/components/page-header"

const PLANS = [
  {
    name: "Free",
    price: "₹0",
    description: "Perfect for getting started",
    features: ["Up to 50 appointments/mo", "Basic reporting", "Email support"],
  },
  {
    name: "Pro",
    price: "₹49",
    description: "Best for growing salons",
    features: ["Unlimited appointments", "Advanced analytics", "Priority support", "SMS reminders"],
  },
  {
    name: "Enterprise",
    price: "₹149",
    description: "For large or multi-location salons",
    features: ["Everything in Pro", "Multi-location support", "Dedicated account manager", "Custom integrations"],
  }
]

export function BillingClient({
  subscription,
  history,
  whatsappWallet,
}: {
  subscription: TenantSubscription | null
  history: BillingHistory[]
  whatsappWallet?: WhatsAppWalletSummary | null
}) {
  const { toast } = useToast()
  const [isUpgrading, setIsUpgrading] = useState<string | null>(null)
  
  const currentPlan = subscription?.plan_name || "Free"
  
  const handleUpgrade = async (planName: string) => {
    try {
      setIsUpgrading(planName)
      await upgradePlan(planName)
      toast({
        title: "Plan updated",
        description: `You have successfully switched to the ${planName} plan.`,
      })
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Upgrade failed",
        description: "There was an error updating your plan.",
      })
    } finally {
      setIsUpgrading(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Plans & Billing"
        subtitle="Manage your subscription, billing history, and payment methods."
        showBackButton
        backHref="/manage"
      />

      <Tabs defaultValue="plans" className="space-y-4">
        <TabsList>
          <TabsTrigger value="plans">Subscription Plans</TabsTrigger>
          <TabsTrigger value="history">Billing History</TabsTrigger>
        </TabsList>
        
        <TabsContent value="plans" className="space-y-6">
          {/* Current Plan Summary */}
          <Card>
            <CardHeader>
              <CardTitle>Current Subscription</CardTitle>
              <CardDescription>
                You are currently on the <strong className="text-foreground">{currentPlan}</strong> plan.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col space-y-2 sm:flex-row sm:space-x-8 sm:space-y-0">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Status</p>
                  <div className="mt-1 flex items-center">
                    <Badge variant={subscription?.status === 'active' || !subscription ? "default" : "destructive"}>
                      {subscription?.status || 'active'}
                    </Badge>
                  </div>
                </div>
                {subscription?.current_period_end && (
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Current Period Ends</p>
                    <p className="mt-1 text-sm">
                      {new Date(subscription.current_period_end).toLocaleDateString()}
                    </p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Pricing Tiers */}
          <div className="grid gap-6 md:grid-cols-3">
            {PLANS.map((plan) => (
              <Card key={plan.name} className={currentPlan === plan.name ? "border-primary" : ""}>
                <CardHeader>
                  <CardTitle>{plan.name}</CardTitle>
                  <CardDescription>{plan.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="text-3xl font-bold">
                    {plan.price}
                    <span className="text-sm font-normal text-muted-foreground">/mo</span>
                  </div>
                  <ul className="space-y-2 text-sm">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-center">
                        <Check className="mr-2 h-4 w-4 text-primary" />
                        {feature}
                      </li>
                    ))}
                  </ul>
                </CardContent>
                <CardFooter>
                  <Button
                    className="w-full"
                    variant={currentPlan === plan.name ? "outline" : "default"}
                    disabled={currentPlan === plan.name || isUpgrading !== null}
                    onClick={() => handleUpgrade(plan.name)}
                  >
                    {isUpgrading === plan.name && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {currentPlan === plan.name ? "Current Plan" : "Upgrade"}
                  </Button>
                </CardFooter>
              </Card>
            ))}
          </div>

          {whatsappWallet && (
            <Card className="border-emerald-200/90 bg-emerald-50/30">
              <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 border border-emerald-200 flex items-center justify-center shrink-0">
                    <Wallet className="w-5 h-5 text-emerald-700" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-base">WhatsApp Messaging Credits</CardTitle>
                      <Badge
                        variant={whatsappWallet.isExhausted ? "destructive" : "outline"}
                        className={
                          whatsappWallet.isExhausted
                            ? ""
                            : whatsappWallet.isLowBalance
                            ? "bg-amber-100 text-amber-900 border-amber-300"
                            : "bg-emerald-100 text-emerald-800 border-emerald-300"
                        }
                      >
                        {whatsappWallet.isExhausted
                          ? "Exhausted"
                          : whatsappWallet.isLowBalance
                          ? "Low Balance"
                          : "Active Wallet"}
                      </Badge>
                    </div>
                    <CardDescription className="text-xs mt-0.5">
                      Per-message wallet billed automatically across chat replies, utility receipts, OTPs, and marketing campaigns.
                    </CardDescription>
                  </div>
                </div>
                <Button asChild size="sm" variant="outline" className="bg-white shrink-0">
                  <Link href="/manage/whatsapp-config?tab=credits">
                    Open Wallet &amp; Ledger
                    <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1">
                <div className="rounded-lg bg-white border border-emerald-200/70 p-3">
                  <div className="text-[11px] text-muted-foreground">Available Balance</div>
                  <div className="text-lg font-bold text-emerald-700 tabular-nums">
                    ₹{whatsappWallet.balance.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="rounded-lg bg-white border p-3">
                  <div className="text-[11px] text-muted-foreground">Normal Chat</div>
                  <div className="text-sm font-semibold tabular-nums">
                    ₹{whatsappWallet.normal_rate.toFixed(2)}/msg
                  </div>
                  <div className="text-[11px] text-muted-foreground tabular-nums">
                    ~{whatsappWallet.capacity.normalCount.toLocaleString("en-IN")} msgs left
                  </div>
                </div>
                <div className="rounded-lg bg-white border p-3">
                  <div className="text-[11px] text-muted-foreground">Utility Template</div>
                  <div className="text-sm font-semibold tabular-nums">
                    ₹{whatsappWallet.utility_rate.toFixed(2)}/msg
                  </div>
                  <div className="text-[11px] text-muted-foreground tabular-nums">
                    ~{whatsappWallet.capacity.utilityCount.toLocaleString("en-IN")} msgs left
                  </div>
                </div>
                <div className="rounded-lg bg-white border p-3">
                  <div className="text-[11px] text-muted-foreground">Auth / OTP</div>
                  <div className="text-sm font-semibold tabular-nums">
                    ₹{whatsappWallet.otp_rate.toFixed(2)}/msg
                  </div>
                  <div className="text-[11px] text-muted-foreground tabular-nums">
                    ~{whatsappWallet.capacity.otpCount.toLocaleString("en-IN")} OTPs left
                  </div>
                </div>
                <div className="rounded-lg bg-white border p-3">
                  <div className="text-[11px] text-muted-foreground">Marketing</div>
                  <div className="text-sm font-semibold tabular-nums">
                    ₹{whatsappWallet.marketing_rate.toFixed(2)}/msg
                  </div>
                  <div className="text-[11px] text-muted-foreground tabular-nums">
                    ~{whatsappWallet.capacity.marketingCount.toLocaleString("en-IN")} msgs left
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="history">
          <Card>
            <CardHeader>
              <CardTitle>Payment History</CardTitle>
              <CardDescription>
                View your recent invoices and payment history.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {history.length === 0 ? (
                <div className="flex flex-col items-center justify-center space-y-3 py-10 text-center">
                  <CreditCard className="h-10 w-10 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">No billing history available.</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Invoice</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {history.map((invoice) => (
                      <TableRow key={invoice.id}>
                        <TableCell>
                          {new Date(invoice.created_at).toLocaleDateString()}
                        </TableCell>
                        <TableCell>
                          ₹{Number(invoice.amount).toFixed(2)} {invoice.currency.toUpperCase()}
                        </TableCell>
                        <TableCell>
                          <Badge variant={invoice.status === 'paid' ? 'default' : 'secondary'}>
                            {invoice.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          {invoice.invoice_pdf ? (
                            <Button variant="ghost" size="sm" asChild>
                              <a href={invoice.invoice_pdf} target="_blank" rel="noreferrer">
                                <Download className="h-4 w-4 mr-2" />
                                PDF
                              </a>
                            </Button>
                          ) : (
                            <span className="text-sm text-muted-foreground">N/A</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
