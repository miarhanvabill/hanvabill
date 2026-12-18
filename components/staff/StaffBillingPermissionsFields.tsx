"use client"

import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Percent, Receipt } from "lucide-react"

interface StaffBillingPermissionsFieldsProps {
  idPrefix?: string
  canCreateBills: boolean
  canApplyDiscounts: boolean
  maxDiscountPercent: string
  onToggleCreateBills: (checked: boolean) => void
  onToggleApplyDiscounts: (checked: boolean) => void
  onChangeMaxDiscount: (value: string) => void
}

/** Shared admin controls for per-staff Portal Self-Billing and Manual Discount limits. */
export function StaffBillingPermissionsFields({
  idPrefix = "staff",
  canCreateBills,
  canApplyDiscounts,
  maxDiscountPercent,
  onToggleCreateBills,
  onToggleApplyDiscounts,
  onChangeMaxDiscount,
}: StaffBillingPermissionsFieldsProps) {
  const billSwitchId = `${idPrefix}_can_create_bills`
  const discSwitchId = `${idPrefix}_can_apply_discounts`
  const maxDiscInputId = `${idPrefix}_max_billing_discount_percent`

  return (
    <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-4 space-y-3">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-0.5">
          <Label htmlFor={billSwitchId} className="text-sm font-semibold text-gray-900 flex items-center gap-1.5 cursor-pointer">
            <Receipt className="w-4 h-4 text-emerald-600 shrink-0" />
            Allow Self-Billing in Staff Portal
          </Label>
          <p className="text-xs text-gray-600">
            Let this staff member create customer bills &amp; collect payments (UPI, Cash, Card, Wallet, Split) from{" "}
            <span className="font-mono text-emerald-700">/bill</span>.
          </p>
        </div>
        <Switch
          id={billSwitchId}
          checked={canCreateBills}
          onCheckedChange={onToggleCreateBills}
        />
      </div>

      {canCreateBills && (
        <div className="pt-3 border-t border-emerald-200/80 space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-0.5">
              <Label htmlFor={discSwitchId} className="text-sm font-medium text-gray-900 flex items-center gap-1.5 cursor-pointer">
                <Percent className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                Allow Manual Discounts
              </Label>
              <p className="text-xs text-gray-500">
                Optional custom discount access. Active VIP memberships &amp; valid promo coupons apply automatically either way.
              </p>
            </div>
            <Switch
              id={discSwitchId}
              checked={canApplyDiscounts}
              onCheckedChange={onToggleApplyDiscounts}
            />
          </div>

          {canApplyDiscounts && (
            <div className="max-w-xs space-y-1">
              <Label htmlFor={maxDiscInputId} className="text-xs font-medium text-gray-700">
                Max Manual Discount (%)
              </Label>
              <Input
                id={maxDiscInputId}
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={maxDiscountPercent}
                onChange={(e) => {
                  const val = e.target.value
                  if (val === "") {
                    onChangeMaxDiscount("")
                    return
                  }
                  const num = Math.max(0, Math.min(100, Number(val)))
                  onChangeMaxDiscount(Number.isNaN(num) ? "" : String(num))
                }}
                placeholder="0 = store default limit"
                className="bg-white h-9 text-sm"
              />
              <p className="text-[11px] text-gray-500">
                Enter e.g. 15 for max 15% off, or 0 to use your salon&apos;s global store discount limit.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
