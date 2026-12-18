export const revalidate = 0;
export const fetchCache = 'force-no-store';
export const dynamic = 'force-dynamic';

import { PublicInvoiceLookup } from "@/components/public-invoice-lookup"
import { getInvoiceByShareToken } from "@/app/actions/invoices"
import { InvoiceTemplate } from "@/components/invoice-template"
import { ReviewWidget } from "@/components/review-widget"
import { InvoiceReferralGiftCard } from "@/components/invoice-referral-gift-card"

export default async function PublicInvoicePage({ params }: { params: Promise<{ token: string }> }) {
  const resolvedParams = await params;
  const res = await getInvoiceByShareToken(resolvedParams.token)
  if (!res.success || !res.invoice) {
    console.warn("[PublicInvoicePage] Receipt not found for token:", resolvedParams.token, "reason:", res.message)
    return <PublicInvoiceLookup invalidToken={resolvedParams.token} />
  }

  const inv = res.invoice
  const bizProfile: Record<string, any> = res.businessSettings?.profile || {}
  const bizOps: Record<string, any> = res.businessSettings?.business || {}
  
  // Flatten all item types into a single array
  const items = [
    ...(Array.isArray(inv.service_details) ? inv.service_details : []),
    ...(Array.isArray(inv.product_details) ? inv.product_details : []),
  ].map((item: any, idx: number) => ({
    id: idx + 1,
    description: item.name || item.description || "Item",
    quantity: Number(item.quantity || 1),
    rate: Number(item.price || item.rate || 0),
    amount: Number(item.price || item.rate || 0) * Number(item.quantity || 1),
    staffName: item.staff_name || item.staffName || "",
  }))


  // Parse notes to extract discount breakdown
  let couponCode = undefined;
  let couponDiscount = 0;
  let loyaltyDiscount = 0;
  let giftCardDiscount = 0;
  let loyaltyPointsEarned = undefined;
  let loyaltyPointsAvailable = undefined;
  let isTaxInclusive = res.businessSettings?.payments?.taxInclusive !== undefined
    ? Boolean(res.businessSettings.payments.taxInclusive)
    : true;
  let taxRateFromNote: number | undefined = undefined;
  
  if (inv.notes) {
    const noteParts = inv.notes.split(' | ');
    for (const part of noteParts) {
      if (part.startsWith('Tax: Inclusive')) {
        isTaxInclusive = true;
        const rateMatch = part.match(/\((\d+(\.\d+)?)%\)/);
        if (rateMatch) taxRateFromNote = parseFloat(rateMatch[1]);
      } else if (part.startsWith('Tax: Exclusive')) {
        isTaxInclusive = false;
        const rateMatch = part.match(/\((\d+(\.\d+)?)%\)/);
        if (rateMatch) taxRateFromNote = parseFloat(rateMatch[1]);
      } else if (part.startsWith('Coupon: ')) {
        const match = part.match(/Coupon: (.*) \(-\d+(\.\d+)?\)/);
        if (match) {
          couponCode = match[1];
          const numMatch = part.match(/\(-(\d+(\.\d+)?)\)/);
          couponDiscount = numMatch ? parseFloat(numMatch[1] || '0') : 0;
        } else {
          couponCode = part.replace('Coupon: ', '');
        }
      } else if (part.startsWith('Manual Discount: -')) {
        couponDiscount += parseFloat(part.replace('Manual Discount: -', ''));
      } else if (part.startsWith('Loyalty Redeemed: ₹')) {
        loyaltyDiscount = parseFloat(part.replace('Loyalty Redeemed: ₹', ''));
      } else if (part.startsWith('Gift Card Redeemed: ₹')) {
        giftCardDiscount = parseFloat(part.replace('Gift Card Redeemed: ₹', ''));
      } else if (part.startsWith('Points Earned: ')) {
        loyaltyPointsEarned = parseInt(part.replace('Points Earned: ', ''));
      } else if (part.startsWith('Points Balance: ')) {
        loyaltyPointsAvailable = parseInt(part.replace('Points Balance: ', ''));
      }
    }
  }
  
  const genericDiscount = Math.max(0, (Number(inv.discount_amount) || 0) - couponDiscount - loyaltyDiscount - giftCardDiscount);

  const data = {
    invoiceNumber: inv.invoice_number,
    invoiceDate: inv.invoice_date instanceof Date ? inv.invoice_date.toISOString() : (inv.invoice_date || new Date().toISOString()),
    dueDate: inv.due_date || (inv.invoice_date ? new Date(new Date(inv.invoice_date).getTime() + 7 * 24 * 60 * 60 * 1000).toISOString() : new Date().toISOString()),
    customerName: inv.customer_name || "Walk-in Customer",
    customerAddress: "",
    customerPhone: inv.customer_phone || "",
    customerEmail: inv.customer_email || "",
    customerGSTIN: "",
    items,
    subtotal: Number(inv.subtotal) || (Number(inv.amount) - Number(inv.gst_amount)) || 0,
    discount: genericDiscount,
    couponCode,
    couponDiscount,
    loyaltyDiscount,
    giftCardDiscount,
    loyaltyPointsEarned,
    loyaltyPointsAvailable,
    gstRate: taxRateFromNote !== undefined ? taxRateFromNote : (bizOps.taxRate !== undefined ? Number(bizOps.taxRate) : 18),
    gstAmount: Number(inv.gst_amount),
    total: Number(inv.amount),
    taxInclusive: isTaxInclusive,
    isInterState: false,
    placeOfSupply: "Karnataka",
    businessLogo: bizProfile.logo || "",
    businessName: bizProfile.salonName || process.env.BUSINESS_NAME || "Hanva Salon",
    businessAddress: bizProfile.address || process.env.BUSINESS_ADDRESS || "Business Address",
    businessPhone: bizProfile.phone || process.env.BUSINESS_PHONE || "",
    businessEmail: bizProfile.email || process.env.BUSINESS_EMAIL || "",
    businessGSTIN: bizProfile.gstNumber || process.env.BUSINESS_GSTIN || "",
    businessPAN: process.env.BUSINESS_PAN || "",
    sacCode: "999599",
  }

  return (
    <div className="min-h-screen bg-slate-50 py-12 print:py-0 print:bg-white">
      <div className="max-w-4xl mx-auto px-4 print:px-0 print:max-w-none" id="invoice-template-wrapper">
        <InvoiceTemplate data={data} className="bg-white shadow-xl mx-auto print:shadow-none" />
        
        {/* Gift to a Friend on WhatsApp Card */}
        <InvoiceReferralGiftCard
          customerName={inv.customer_name}
          customerId={inv.customer_id ? Number(inv.customer_id) : null}
          customerPhone={inv.customer_phone}
          customerReferralCode={res.customerReferralCode || inv.customer_referral_code}
          salonName={bizProfile.salonName || "Hanva Salon"}
          bookingSlug={res.bookingSlug || String(inv.tenant_id)}
          discountAmount={Number(res.referralSettings?.referee_discount_amount) || 250}
          rewardAmount={Number(res.referralSettings?.referrer_reward_amount) || 250}
          minOrderAmount={Number(res.referralSettings?.minimum_order_amount) || 700}
          shareTemplate={res.referralSettings?.share_message_template}
        />

        <ReviewWidget 
          tenantId={String(inv.tenant_id)} 
          bookingId={inv.booking_id ? Number(inv.booking_id) : null} 
          gmbUrl={bizProfile.googleMyBusinessUrl}
          businessName={bizProfile.salonName || "our salon"}
          serviceName={items[0]?.description || ""}
          staffName={items[0]?.staffName || ""}
        />
      </div>
    </div>
  )
}
