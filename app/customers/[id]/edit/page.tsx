import { notFound } from "next/navigation"
import { getCustomer, updateCustomer } from "@/app/actions/customers"
import { getStaff } from "@/app/actions/staff"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ArrowLeft, Save } from "lucide-react"
import Link from "next/link"
import { revalidatePath } from "next/cache"

// Server action scoped to this page
async function updateCustomerWithRevalidation(id: string, formData: FormData) {
  "use server"

  const data = {
    full_name: (formData.get("full_name") as string) || undefined,
    phone_number: (formData.get("phone_number") as string) || undefined,
    email: (formData.get("email") as string) || undefined,
    address: (formData.get("address") as string) || undefined,
    gender: (formData.get("gender") as string) || undefined,
    date_of_birth: (formData.get("date_of_birth") as string) || undefined,
    date_of_anniversary: (formData.get("date_of_anniversary") as string) || undefined,
    sms_number: (formData.get("sms_number") as string) || undefined,
    code: (formData.get("code") as string) || undefined,
    instagram_handle: (formData.get("instagram_handle") as string) || undefined,
    lead_source: (formData.get("lead_source") as string) || undefined,
    notes: (formData.get("notes") as string) || undefined,
    tags: formData.get("tags") !== null && formData.get("tags") !== undefined ? (formData.get("tags") as string).split(",").map(t => t.trim()).filter(Boolean) : undefined,
    preferred_staff_id: formData.get("preferred_staff_id") && formData.get("preferred_staff_id") !== "none" ? Number(formData.get("preferred_staff_id")) : null,
  }

  const result = await updateCustomer(id, data)

  if (result.success) {
    revalidatePath("/customers")
    revalidatePath(`/customers/${id}`)
    revalidatePath(`/customers/${id}/edit`)
  }

  return result
}

function toInputDate(value?: unknown) {
  if (!value) return ""
  if (typeof value === "string") {
    // Handles "YYYY-MM-DD" and ISO strings
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
    const part = value.split("T")[0]
    if (/^\d{4}-\d{2}-\d{2}$/.test(part)) return part
  }
  const d = new Date(value as any)
  if (Number.isNaN(d.getTime())) return ""
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  const dd = String(d.getDate()).padStart(2, "0")
  return `${yyyy}-${mm}-${dd}`
}

export default async function EditCustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  const customerId = resolvedParams.id
  const customer = await getCustomer(customerId)
  const staffList = await getStaff()
  
  if (!customer) notFound()

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Header */}
      <div className="bg-white border rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-4 min-w-0">
          <Button variant="outline" size="sm" asChild className="shrink-0 gap-1.5">
            <Link href={`/customers/${customer.id}`}>
              <ArrowLeft className="h-4 w-4" />
              Back to Profile
            </Link>
          </Button>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-gray-900 truncate">Edit Customer</h1>
            <p className="text-sm text-gray-500 truncate">Update {customer.full_name || "customer"}&apos;s profile details</p>
          </div>
        </div>
      </div>

      <form action={updateCustomerWithRevalidation.bind(null, customerId)} className="space-y-5">
        {/* Basic Information */}
        <Card className="py-0 gap-0 shadow-sm">
          <CardHeader className="px-5 py-3.5 border-b">
            <CardTitle className="text-base font-semibold">Basic Information</CardTitle>
          </CardHeader>
          <CardContent className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="full_name">Full Name *</Label>
              <Input id="full_name" name="full_name" defaultValue={customer.full_name || ""} required />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="phone_number">Phone Number *</Label>
              <Input
                id="phone_number"
                name="phone_number"
                type="tel"
                defaultValue={customer.phone_number || ""}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" defaultValue={customer.email || ""} placeholder="name@example.com" />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gender">Gender</Label>
              <select
                id="gender"
                name="gender"
                defaultValue={customer.gender || ""}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="">Select gender</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
                <option value="prefer_not_to_say">Prefer not to say</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="date_of_birth">Date of Birth</Label>
              <Input
                id="date_of_birth"
                name="date_of_birth"
                type="date"
                defaultValue={toInputDate(customer.date_of_birth)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="date_of_anniversary">Anniversary Date</Label>
              <Input
                id="date_of_anniversary"
                name="date_of_anniversary"
                type="date"
                defaultValue={toInputDate(customer.date_of_anniversary)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Preferences & Marketing */}
        <Card className="py-0 gap-0 shadow-sm">
          <CardHeader className="px-5 py-3.5 border-b">
            <CardTitle className="text-base font-semibold">Preferences &amp; Marketing</CardTitle>
          </CardHeader>
          <CardContent className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="sms_number">SMS Number</Label>
              <Input
                id="sms_number"
                name="sms_number"
                defaultValue={customer.sms_number || ""}
                placeholder="Same as phone or alternate"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="code">Customer Code</Label>
              <Input id="code" name="code" defaultValue={customer.code || ""} placeholder="e.g. CUST-001" />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="instagram_handle">Instagram Handle</Label>
              <Input
                id="instagram_handle"
                name="instagram_handle"
                defaultValue={customer.instagram_handle || ""}
                placeholder="@username"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="lead_source">Lead Source</Label>
              <select
                id="lead_source"
                name="lead_source"
                defaultValue={customer.lead_source || ""}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="">Select source</option>
                <option value="walk_in">Walk-in</option>
                <option value="referral">Referral</option>
                <option value="instagram">Instagram</option>
                <option value="google">Google</option>
                <option value="facebook">Facebook</option>
                <option value="loyalty_program">Loyalty Program</option>
                <option value="event">Event</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="preferred_staff_id">Preferred Stylist</Label>
              <select
                id="preferred_staff_id"
                name="preferred_staff_id"
                defaultValue={customer.preferred_staff_id ? String(customer.preferred_staff_id) : "none"}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="none">No preferred stylist</option>
                {staffList.map((staff) => (
                  <option key={staff.id} value={String(staff.id)}>
                    {staff.name} {staff.role ? `(${staff.role})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tags">Tags (comma separated)</Label>
              <Input
                id="tags"
                name="tags"
                defaultValue={Array.isArray(customer.tags) ? customer.tags.join(", ") : ""}
                placeholder="VIP, Regular, Bride, etc."
              />
            </div>
          </CardContent>
        </Card>

        {/* Address & Notes */}
        <Card className="py-0 gap-0 shadow-sm">
          <CardHeader className="px-5 py-3.5 border-b">
            <CardTitle className="text-base font-semibold">Address &amp; Notes</CardTitle>
          </CardHeader>
          <CardContent className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="address">Address</Label>
              <Textarea
                id="address"
                name="address"
                defaultValue={customer.address || ""}
                rows={3}
                placeholder="Full address including city and pincode"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="notes">Notes</Label>
              <Textarea
                id="notes"
                name="notes"
                defaultValue={customer.notes || ""}
                rows={3}
                placeholder="Allergies, preferences, special instructions..."
              />
            </div>
          </CardContent>
        </Card>

        {/* Action Bar */}
        <Card className="py-0 gap-0 shadow-sm">
          <CardContent className="px-5 py-3.5 flex items-center justify-end gap-3">
            <Button type="button" variant="outline" asChild>
              <Link href={`/customers/${customer.id}`}>Cancel</Link>
            </Button>
            <Button type="submit" className="gap-2">
              <Save className="h-4 w-4" />
              Save Changes
            </Button>
          </CardContent>
        </Card>
      </form>
    </div>
  )
}
