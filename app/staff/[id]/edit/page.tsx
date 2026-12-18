"use client"

import type React from "react"
import { Suspense, useState, useTransition, useEffect } from "react"
import { notFound, useParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { ArrowLeft, Save, X, Smartphone, KeyRound, Copy } from 'lucide-react'
import Link from "next/link"
import { getStaffMember, updateStaff, setStaffPin, type Staff } from "@/app/actions/staff"
import { StaffBillingPermissionsFields } from "@/components/staff/StaffBillingPermissionsFields"
import { getCommissionProfiles, type CommissionProfile } from "@/app/actions/commissions"
import { useRouter } from "next/navigation"
import { useToast } from "@/components/ui/use-toast"

interface EditStaffPageProps {
  params: {
    id: string
  }
}

function EditStaffForm({ staff }: { staff: Staff }) {
  const router = useRouter()
  const { toast } = useToast()
  const [isPending, startTransition] = useTransition()
  const [commissionProfiles, setCommissionProfiles] = useState<CommissionProfile[]>([])
  const [formData, setFormData] = useState({
    name: staff.name || "",
    email: staff.email || "",
    phone: staff.phone || "",
    address: staff.address || "",
    position: staff.role || "", // Map DB 'role' to form 'position'
    department: staff.department || "",
    salary: staff.salary?.toString() || "",
    commission_rate: staff.commission_rate || "", // Stored as TEXT in DB
    commission_profile_id: (staff as any).commission_profile_id?.toString() || "",
    hire_date: staff.hire_date ? new Date(staff.hire_date).toISOString().split("T")[0] : "",
    date_of_birth: "", // Not in DB, client-side only
    specialties: staff.skills ? staff.skills.split(',').map(s => s.trim()).filter(Boolean) : [], // Map DB 'skills' to form 'specialties' array
    notes: "", // Not in DB, client-side only
    is_active: staff.is_active ?? true,
    avatar_url: staff.avatar_url || "",
    portal_enabled: staff.portal_enabled ?? true,
    can_create_bills: Boolean(staff.can_create_bills),
    can_apply_discounts: Boolean(staff.can_apply_discounts),
    max_billing_discount_percent: staff.max_billing_discount_percent ? String(staff.max_billing_discount_percent) : "",
    pin: "",
  })
  const [errors, setErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    getCommissionProfiles().then(setCommissionProfiles).catch(() => {})
  }, [])


  const handleInputChange = (field: string, value: string | boolean | string[]) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: "" }))
    }
  }

  const validateForm = () => {
    const newErrors: Record<string, string> = {}

    if (!formData.name.trim()) {
      newErrors.name = "Name is required"
    }

    if (!formData.position.trim()) {
      newErrors.position = "Position is required"
    }

    if (formData.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      newErrors.email = "Please enter a valid email address"
    }

    if (formData.phone && !/^\d{10}$/.test(formData.phone.replace(/\D/g, ""))) {
      newErrors.phone = "Please enter a valid 10-digit phone number"
    }

    if (formData.salary && (isNaN(Number(formData.salary)) || Number(formData.salary) < 0)) {
      newErrors.salary = "Please enter a valid salary amount"
    }

    // Commission rate is TEXT in DB, but form expects number validation
    if (
      formData.commission_rate &&
      (isNaN(Number(formData.commission_rate)) ||
        Number(formData.commission_rate) < 0 ||
        Number(formData.commission_rate) > 100)
    ) {
      newErrors.commission_rate = "Commission rate must be between 0 and 100"
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!validateForm()) {
      return
    }

    startTransition(async () => {
      try {
        // Map form data to Staff interface for DB
        const updateData: Partial<Omit<Staff, "id" | "created_at" | "updated_at">> & { commission_profile_id?: number | null } = {
          name: formData.name,
          email: formData.email || null,
          phone: formData.phone || undefined,
          address: formData.address || null,
          role: formData.position || null, // Map position to role
          department: formData.department || null,
          salary: formData.salary ? Number.parseFloat(formData.salary) : null,
          commission_rate: formData.commission_rate || null, // Send as string
          commission_profile_id: formData.commission_profile_id ? Number(formData.commission_profile_id) : null,
          hire_date: formData.hire_date || null,
          is_active: formData.is_active,
          skills: Array.isArray(formData.specialties) ? formData.specialties.join(", ") || null : formData.specialties || null, // Map specialties array to skills string
          emergency_contact: null, // Not in form, set to null
          avatar_url: formData.avatar_url || null,
          portal_enabled: formData.portal_enabled,
          can_create_bills: Boolean(formData.portal_enabled && formData.can_create_bills),
          can_apply_discounts: Boolean(formData.portal_enabled && formData.can_create_bills && formData.can_apply_discounts),
          max_billing_discount_percent:
            formData.portal_enabled && formData.can_create_bills && formData.can_apply_discounts
              ? Math.max(0, Math.min(100, Number(formData.max_billing_discount_percent) || 0))
              : 0,
        }

        const result = await updateStaff(staff.id, updateData)

        if (result.success) {
          if (formData.pin.trim()) {
            await setStaffPin(staff.id, formData.pin.trim())
          }
          toast({
            title: "Success",
            description: "Staff member updated successfully",
          })
          router.push(`/staff/${staff.id}`)
        } else {
          toast({
            title: "Error",
            description: result.message || "Failed to update staff member. Please try again.",
            variant: "destructive",
          })
        }
      } catch (error) {
        console.error("Error updating staff:", error)
        toast({
          title: "Error",
          description: "An unexpected error occurred while updating staff member.",
          variant: "destructive",
        })
      }
    })
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="bg-white border rounded-xl px-5 py-4 flex items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-4 min-w-0">
          <Link href={`/staff/${staff.id}`} className="shrink-0">
            <Button variant="outline" size="sm" className="gap-1.5">
              <ArrowLeft className="h-4 w-4" />
              Back to Profile
            </Button>
          </Link>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-gray-900 truncate">
              Edit Staff Member
            </h1>
            <p className="text-sm text-gray-500 truncate">Update {staff.name}&apos;s information</p>
          </div>
        </div>
      </div>
        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Main Form */}
            <div className="lg:col-span-2 space-y-6">
              {/* Basic Information */}
              <Card className="py-0 gap-0 shadow-sm">
                <CardHeader className="px-5 py-3.5 border-b">
                  <CardTitle className="text-base font-semibold">Basic Information</CardTitle>
                </CardHeader>
                <CardContent className="p-5 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="name">Full Name *</Label>
                      <Input
                        id="name"
                        value={formData.name}
                        onChange={(e) => handleInputChange("name", e.target.value)}
                        className={errors.name ? "border-red-500" : ""}
                      />
                      {errors.name && <p className="text-red-500 text-sm mt-1">{errors.name}</p>}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="email">Email</Label>
                      <Input
                        id="email"
                        type="email"
                        value={formData.email}
                        onChange={(e) => handleInputChange("email", e.target.value)}
                        className={errors.email ? "border-red-500" : ""}
                      />
                      {errors.email && <p className="text-red-500 text-sm mt-1">{errors.email}</p>}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="phone">Phone Number</Label>
                      <Input
                        id="phone"
                        value={formData.phone}
                        onChange={(e) => handleInputChange("phone", e.target.value)}
                        className={errors.phone ? "border-red-500" : ""}
                      />
                      {errors.phone && <p className="text-red-500 text-sm mt-1">{errors.phone}</p>}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="date_of_birth">Date of Birth</Label>
                      <Input
                        id="date_of_birth"
                        type="date"
                        value={formData.date_of_birth}
                        onChange={(e) => handleInputChange("date_of_birth", e.target.value)}
                      />
                    </div>
                    <div className="md:col-span-2 space-y-1.5">
                      <Label htmlFor="avatar_url">Avatar</Label>
                      <div className="flex items-center gap-3">
                        {formData.avatar_url ? (
                          <img
                            src={formData.avatar_url}
                            alt={formData.name}
                            className="h-9 w-9 rounded-full object-cover border shrink-0"
                          />
                        ) : (
                          <div className="h-9 w-9 rounded-full bg-slate-100 border flex items-center justify-center text-xs font-semibold text-slate-600 shrink-0">
                            {(formData.name || "S").slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <Input
                          id="avatar_url"
                          type="url"
                          value={formData.avatar_url}
                          onChange={(e) => handleInputChange("avatar_url", e.target.value)}
                          placeholder="https://example.com/avatar.jpg"
                          className="flex-1"
                        />
                        {formData.avatar_url && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="shrink-0"
                            onClick={() => handleInputChange("avatar_url", "")}
                          >
                            Clear
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="address">Address</Label>
                    <Textarea
                      id="address"
                      value={formData.address}
                      onChange={(e) => handleInputChange("address", e.target.value)}
                      rows={3}
                    />
                  </div>
                </CardContent>
              </Card>

              {/* Employment Details */}
              <Card className="py-0 gap-0 shadow-sm">
                <CardHeader className="px-5 py-3.5 border-b">
                  <CardTitle className="text-base font-semibold">Employment Details</CardTitle>
                </CardHeader>
                <CardContent className="p-5 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="position">Position *</Label>
                      <Select value={formData.position} onValueChange={(value) => handleInputChange("position", value)}>
                        <SelectTrigger className={`w-full ${errors.position ? "border-red-500" : ""}`}>
                          <SelectValue placeholder="Select position" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="manager">Manager</SelectItem>
                          <SelectItem value="senior-stylist">Senior Stylist</SelectItem>
                          <SelectItem value="stylist">Stylist</SelectItem>
                          <SelectItem value="junior-stylist">Junior Stylist</SelectItem>
                          <SelectItem value="receptionist">Receptionist</SelectItem>
                          <SelectItem value="cleaner">Cleaner</SelectItem>
                          <SelectItem value="Hair Stylist">Hair Stylist</SelectItem>
                          <SelectItem value="Barber">Barber</SelectItem>
                          <SelectItem value="Nail Technician">Nail Technician</SelectItem>
                          <SelectItem value="Esthetician">Esthetician</SelectItem>
                          <SelectItem value="Massage Therapist">Massage Therapist</SelectItem>
                          <SelectItem value="Assistant">Assistant</SelectItem>
                        </SelectContent>
                      </Select>
                      {errors.position && <p className="text-red-500 text-sm mt-1">{errors.position}</p>}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="department">Department</Label>
                      <Select
                        value={formData.department}
                        onValueChange={(value) => handleInputChange("department", value)}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Select department" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Hair Care">Hair Care</SelectItem>
                          <SelectItem value="Skin Care">Skin Care</SelectItem>
                          <SelectItem value="Nail Care">Nail Care</SelectItem>
                          <SelectItem value="Body Care">Body Care</SelectItem>
                          <SelectItem value="Administration">Administration</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="hire_date">Hire Date</Label>
                      <Input
                        id="hire_date"
                        type="date"
                        value={formData.hire_date}
                        onChange={(e) => handleInputChange("hire_date", e.target.value)}
                      />
                    </div>
                    <div className="flex items-center space-x-2">
                      <Switch
                        id="is_active"
                        checked={formData.is_active}
                        onCheckedChange={(checked) => handleInputChange("is_active", checked)}
                      />
                      <Label htmlFor="is_active">Active Employee</Label>
                    </div>
                    </div>
                </CardContent>
              </Card>

              {/* Compensation */}
              <Card className="py-0 gap-0 shadow-sm">
                <CardHeader className="px-5 py-3.5 border-b">
                  <CardTitle className="text-base font-semibold">Compensation</CardTitle>
                </CardHeader>
                <CardContent className="p-5 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="salary">Monthly Salary (₹)</Label>
                      <Input
                        id="salary"
                        type="number"
                        min="0"
                        step="100"
                        value={formData.salary}
                        onChange={(e) => handleInputChange("salary", e.target.value)}
                        className={errors.salary ? "border-red-500" : ""}
                      />
                      {errors.salary && <p className="text-red-500 text-sm mt-1">{errors.salary}</p>}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="commission_rate">Commission Rate (%)</Label>
                      <Input
                        id="commission_rate"
                        type="number"
                        min="0"
                        max="100"
                        step="0.1"
                        value={formData.commission_rate}
                        onChange={(e) => handleInputChange("commission_rate", e.target.value)}
                        className={errors.commission_rate ? "border-red-500" : ""}
                      />
                      {errors.commission_rate && <p className="text-red-500 text-sm mt-1">{errors.commission_rate}</p>}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="commission_profile_id">Commission Profile</Label>
                    <Select
                      value={formData.commission_profile_id || "none"}
                      onValueChange={(value) => handleInputChange("commission_profile_id", value === "none" ? "" : value)}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Select a commission profile (optional)" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No commission profile</SelectItem>
                        {commissionProfiles.map((profile) => (
                          <SelectItem key={profile.id} value={profile.id}>
                            {profile.name} — {profile.commission_type === "percentage" ? `${profile.base_rate}%` : `₹${profile.base_rate}`} ({profile.applies_to})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-sm text-gray-500 mt-1">Assign a structured commission profile to override the manual commission rate above.</p>
                  </div>
                </CardContent>
              </Card>

              {/* Staff Portal Access */}
              <Card className="py-0 gap-0 shadow-sm">
                <CardHeader className="px-5 py-3.5 border-b">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Smartphone className="w-5 h-5 text-indigo-600" />
                      <CardTitle className="text-base font-semibold">Staff Portal Access</CardTitle>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Switch
                        id="portal_enabled"
                        checked={formData.portal_enabled}
                        onCheckedChange={(checked) => handleInputChange("portal_enabled", checked)}
                      />
                      <Label htmlFor="portal_enabled" className="text-sm cursor-pointer">
                        {formData.portal_enabled ? "Enabled" : "Disabled"}
                      </Label>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-5 space-y-4">
                  <p className="text-sm text-gray-500">
                    Grant this staff member access to their personal portal at <span className="font-mono text-indigo-600">staff.biz.hanva.in</span> to record attendance, view client schedules, and track commission earnings.
                  </p>

                  {formData.portal_enabled && (
                    <div className="pt-2 border-t space-y-4">
<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <Label htmlFor="pin" className="flex items-center gap-1.5">
                            <KeyRound className="w-3.5 h-3.5 text-indigo-600" />
                            Set 4-Digit PIN
                          </Label>
                          <Input
                            id="pin"
                            type="password"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={4}
                            value={formData.pin}
                            onChange={(e) => handleInputChange("pin", e.target.value.replace(/\D/g, "").slice(0, 4))}
                            placeholder={staff.has_pin ? "•••• (enter new 4 digits to reset)" : "e.g. 1234"}
                            className="font-mono tracking-widest mt-1"
                          />
                          <p className="text-xs text-gray-500 mt-1">
                            Staff uses their phone ({formData.phone || "registered number"}) and this 4-digit PIN to sign in.
                          </p>
                        </div>

                        <div className="flex flex-col justify-end">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              if (navigator?.clipboard) {
                                navigator.clipboard.writeText("https://staff.biz.hanva.in")
                              }
                              toast({
                                title: "Link Copied!",
                                description: "Staff portal link copied! Send to staff on WhatsApp",
                              })
                            }}
                            className="gap-2 border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                          >
                            <Copy className="w-4 h-4" />
                            Copy Staff Portal Link
                          </Button>
                        </div>
                      </div>

                      <StaffBillingPermissionsFields
                        idPrefix="edit_staff"
                        canCreateBills={formData.can_create_bills}
                        canApplyDiscounts={formData.can_apply_discounts}
                        maxDiscountPercent={formData.max_billing_discount_percent}
                        onToggleCreateBills={(checked) => handleInputChange("can_create_bills", checked)}
                        onToggleApplyDiscounts={(checked) => handleInputChange("can_apply_discounts", checked)}
                        onChangeMaxDiscount={(val) => handleInputChange("max_billing_discount_percent", val)}
                      />
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Specialties & Notes */}
              <Card className="py-0 gap-0 shadow-sm">
                <CardHeader className="px-5 py-3.5 border-b">
                  <CardTitle className="text-base font-semibold">Additional Information</CardTitle>
                </CardHeader>
                <CardContent className="p-5 space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="specialties">Specialties</Label>
                    <Input
                      id="specialties"
                      value={Array.isArray(formData.specialties) ? formData.specialties.join(", ") : formData.specialties}
                      onChange={(e) => handleInputChange("specialties", e.target.value)}
                      placeholder="e.g., Hair Coloring, Bridal Makeup, Keratin Treatment"
                    />
                    <p className="text-sm text-gray-500 mt-1">Separate multiple specialties with commas</p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="notes">Notes</Label>
                    <Textarea
                      id="notes"
                      value={formData.notes}
                      onChange={(e) => handleInputChange("notes", e.target.value)}
                      rows={4}
                      placeholder="Any additional notes about the staff member..."
                    />
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Sidebar */}
            <div className="space-y-5 lg:sticky lg:top-4">
              {/* Actions */}
              <Card className="py-0 gap-0 shadow-sm">
                <CardHeader className="px-5 py-3.5 border-b">
                  <CardTitle className="text-base font-semibold">Actions</CardTitle>
                </CardHeader>
                <CardContent className="p-5 flex flex-col gap-2.5">
                  <Button type="submit" className="w-full" disabled={isPending}>
                    <Save className="h-4 w-4 mr-2" />
                    {isPending ? "Saving..." : "Save Changes"}
                  </Button>
                  <Link href={`/staff/${staff.id}`} className="w-full">
                    <Button type="button" variant="outline" className="w-full bg-transparent">
                      <X className="h-4 w-4 mr-2" />
                      Cancel
                    </Button>
                  </Link>
                </CardContent>
              </Card>

              {/* Current Status */}
              <Card className="py-0 gap-0 shadow-sm">
                <CardHeader className="px-5 py-3.5 border-b">
                  <CardTitle className="text-base font-semibold">Current Status</CardTitle>
                </CardHeader>
                <CardContent className="p-5 space-y-3 text-sm">
                  <div className="flex justify-between">
                    <span className="text-sm text-gray-500">Employee ID</span>
                    <span className="font-medium">#{staff.id}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-sm text-gray-500">Status</span>
                    <span className={`font-medium ${formData.is_active ? "text-green-600" : "text-red-600"}`}>
                      {formData.is_active ? "Active" : "Inactive"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-sm text-gray-500">Last Updated</span>
                    <span className="font-medium">
                      {staff.updated_at ? new Date(staff.updated_at).toLocaleDateString() : "Never"}
                    </span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </form>
    </div>
  )
}

export default function EditStaffPage() {
  const params = useParams()
  const [staff, setStaff] = useState<Staff | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    const fetchStaff = async () => {
      try {
        const idParam = Array.isArray(params?.id) ? params.id[0] : (params?.id as string | undefined)
        const parsedId = Number.parseInt(idParam || "0", 10)
        if (isNaN(parsedId)) {
          setError(true)
          return
        }

        const staffData = await getStaffMember(parsedId)
        if (!staffData) {
          setError(true)
          return
        }

        setStaff(staffData)
      } catch (err) {
        console.error("Error fetching staff:", err)
        setError(true)
      } finally {
        setLoading(false)
      }
    }

    fetchStaff()
  }, [params.id])

  if (loading) {
    return (
      <div className="p-2">
        <div className="max-w-7xl mx-auto">
          <div className="animate-pulse">
            <div className="h-8 bg-gray-200 rounded w-1/4 mb-6"></div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-6">
                <div className="h-64 bg-gray-200 rounded"></div>
                <div className="h-48 bg-gray-200 rounded"></div>
                <div className="h-32 bg-gray-200 rounded"></div>
              </div>
              <div className="space-y-6">
                <div className="h-32 bg-gray-200 rounded"></div>
                <div className="h-24 bg-gray-200 rounded"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (error || !staff) {
    notFound()
  }

  return <EditStaffForm staff={staff} />
}
