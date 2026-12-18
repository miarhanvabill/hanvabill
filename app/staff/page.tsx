"use client"

import { useState, useEffect, useCallback, useTransition } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { toast } from "@/hooks/use-toast"
import { Plus, Edit, Trash2, Users, UserCheck, UserMinus, UserPlus, Search, Phone, Mail, MapPin, Clock } from 'lucide-react'
import { formatCurrency } from "@/lib/currency"
import { getStaff, getStaffStats, createStaff, updateStaff, deleteStaff, Staff, StaffStats } from "@/app/actions/staff"
import { StaffBillingPermissionsFields } from "@/components/staff/StaffBillingPermissionsFields"
import { Skeleton } from "@/components/ui/skeleton"
import Link from "next/link"

// Define the StaffMember interface to match the Staff interface from actions
// and add client-side specific fields if necessary (like avatar for display)
interface StaffDisplayMember extends Omit<Staff, "id"> {
  id: string // Client-side only string key
  avatar?: string // Client-side only for display
  workingHours?: string // Client-side only for display, or fetch from DB if available
  displayStatus: "active" | "inactive" | "on-leave" // Derived from is_active
}

const staffRoles = [
  { id: "manager", name: "Manager", color: "bg-purple-500" },
  { id: "senior-stylist", name: "Senior Stylist", color: "bg-blue-500" },
  { id: "stylist", name: "Stylist", color: "bg-green-500" },
  { id: "junior-stylist", name: "Junior Stylist", color: "bg-yellow-500" },
  { id: "receptionist", name: "Receptionist", color: "bg-pink-500" },
  { id: "cleaner", name: "Cleaner", color: "bg-gray-500" },
]

export default function StaffManagePage() {
  const [staff, setStaff] = useState<StaffDisplayMember[]>([])
  const [staffStats, setStaffStats] = useState<StaffStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedRole, setSelectedRole] = useState("all")
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false)
  const [editingStaff, setEditingStaff] = useState<StaffDisplayMember | null>(null)
  const [isFormPending, startFormTransition] = useTransition() // Separate transition for form submission
  const [formData, setFormData] = useState<{
    name: string
    email: string
    phone: string
    role: string
    salary: string
    address: string
    workingHours: string
    status: "active" | "inactive" | "on-leave"
    hire_date: string
    emergency_contact: string
    commission_rate: string
    skills: string
    can_create_bills: boolean
    can_apply_discounts: boolean
    max_billing_discount_percent: string
  }>({
    name: "",
    email: "",
    phone: "",
    role: "",
    salary: "",
    address: "",
    workingHours: "9:00 AM - 6:00 PM",
    status: "active", // Client-side status for form
    hire_date: new Date().toISOString().split("T")[0],
    emergency_contact: "",
    commission_rate: "", // As per DB schema, it's TEXT, use string in form
    skills: "", // As per DB schema, it's TEXT, use string in form
    can_create_bills: false,
    can_apply_discounts: false,
    max_billing_discount_percent: "",
  })

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [staffData, statsData] = await Promise.all([
        getStaff().catch((e) => {
          console.error("Staff fetch error:", e)
          return []
        }),
        getStaffStats().catch((e) => {
          console.error("Staff stats fetch error:", e)
          return null
        }),
      ])

      // Map database Staff to StaffDisplayMember for client-side display
      const mappedStaff: StaffDisplayMember[] = (Array.isArray(staffData) ? staffData : []).map(s => ({
        ...s,
        id: s.id.toString(), // Ensure ID is string for client-side keys
        avatar: s.avatar_url || `/placeholder.svg?height=40&width=40&text=${s.name.charAt(0)}`,
        workingHours: "9:00 AM - 6:00 PM", // Default or fetch from DB if column exists
        displayStatus: s.is_active === true ? "active" : s.is_active === false ? "inactive" : "on-leave", // Derive status
      }));

      setStaff(mappedStaff)
      setStaffStats(statsData)
    } catch (err) {
      console.error("Error fetching data:", err)
      setError("Failed to load staff data. Please try again.")
      toast({
        title: "Error",
        description: "Failed to load staff data.",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const handleFormChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { id, value } = e.target
    setFormData((prev) => ({ ...prev, [id]: value }))
  }

  const handleSelectChange = (id: string, value: string | boolean) => {
    setFormData((prev) => ({ ...prev, [id]: value }))
  }

  const resetForm = () => {
    setFormData({
      name: "",
      email: "",
      phone: "",
      role: "",
      salary: "",
      address: "",
      workingHours: "9:00 AM - 6:00 PM",
      status: "active",
      hire_date: new Date().toISOString().split("T")[0],
      emergency_contact: "",
      commission_rate: "",
      skills: "",
      can_create_bills: false,
      can_apply_discounts: false,
      max_billing_discount_percent: "",
    })
    setEditingStaff(null)
  }

  const handleSubmit = async () => {
    if (!formData.name || !formData.phone || !formData.role) {
      toast({
        title: "Validation Error",
        description: "Please fill in all required fields (Name, Phone, Role).",
        variant: "destructive",
      })
      return
    }

    startFormTransition(async () => {
      const staffDataToSend: Omit<Staff, "id" | "created_at" | "updated_at"> = {
        name: formData.name,
        email: formData.email || null,
        phone: formData.phone,
        role: formData.role || null,
        salary: formData.salary ? Number.parseFloat(formData.salary) : null,
        address: formData.address || null,
        hire_date: formData.hire_date || null,
        is_active: formData.status === "active", // Map client status to is_active boolean
        emergency_contact: formData.emergency_contact || null,
        commission_rate: formData.commission_rate || null, // Send as string
        skills: formData.skills || null, // Send as string
        ...(formData.can_create_bills ? { portal_enabled: true } : {}),
        can_create_bills: Boolean(formData.can_create_bills),
        can_apply_discounts: Boolean(formData.can_create_bills && formData.can_apply_discounts),
        max_billing_discount_percent:
          formData.can_create_bills && formData.can_apply_discounts
            ? Math.max(0, Math.min(100, Number(formData.max_billing_discount_percent) || 0))
            : 0,
      }

      let result;
      if (editingStaff) {
        result = await updateStaff(Number(editingStaff.id), staffDataToSend)
      } else {
        result = await createStaff(staffDataToSend)
      }

      if (result.success) {
        toast({
          title: "Success",
          description: result.message,
        })
        setIsAddDialogOpen(false)
        resetForm()
        fetchData() // Re-fetch data to update UI
      } else {
        toast({
          title: "Error",
          description: result.message,
          variant: "destructive",
        })
      }
    })
  }

  const handleEditStaff = (member: StaffDisplayMember) => {
    setEditingStaff(member)
    setFormData({
      name: member.name,
      email: member.email || "",
      phone: member.phone || "",
      role: member.role || "",
      salary: member.salary?.toString() || "",
      address: member.address || "",
      workingHours: member.workingHours || "9:00 AM - 6:00 PM", // Use existing or default
      status: member.displayStatus, // Use derived status for form
      hire_date: member.hire_date || new Date().toISOString().split("T")[0],
      emergency_contact: member.emergency_contact || "",
      commission_rate: member.commission_rate || "", // Populate as string
      skills: member.skills || "", // Populate as string (already string from DB)
      can_create_bills: Boolean(member.can_create_bills),
      can_apply_discounts: Boolean(member.can_apply_discounts),
      max_billing_discount_percent: member.max_billing_discount_percent ? String(member.max_billing_discount_percent) : "",
    })
    setIsAddDialogOpen(true)
  }

  const handleDeleteStaff = async (staffId: string) => {
    if (!window.confirm("Are you sure you want to deactivate this staff member?")) {
      return
    }
    const result = await deleteStaff(Number(staffId))
    if (result.success) {
      toast({
        title: "Success",
        description: result.message,
      })
      fetchData() // Re-fetch data to update UI
    } else {
      toast({
        title: "Error",
        description: result.message,
        variant: "destructive",
      })
    }
  }

  const filteredStaff = staff.filter((member) => {
    const matchesSearch = member.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          member.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          member.phone?.includes(searchTerm)
    const matchesRole = selectedRole === "all" || member.role === selectedRole
    return matchesSearch && matchesRole
  })

  const getRoleInfo = (roleId: string | null | undefined) => {
    return staffRoles.find((r) => r.id === roleId) || { id: "unknown", name: "Unknown", color: "bg-gray-500" }
  }

  if (error) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <Card className="w-full max-w-md text-center p-8">
          <CardTitle className="text-red-600 mb-4">Error Loading Data</CardTitle>
          <CardContent>
            <p className="text-muted-foreground mb-4">{error}</p>
            <Button onClick={fetchData}>Retry Loading Data</Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex-1 flex flex-col">
      {/* Replaced Header component with inline div */}
      <div className="flex items-center justify-between p-6 bg-white border-b">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Staff Management</h1>
          <p className="text-gray-600">Track employee details, schedules, and salary information</p>
        </div>
        <Dialog open={isAddDialogOpen} onOpenChange={(open) => {
          setIsAddDialogOpen(open);
          if (!open) resetForm(); // Reset form when dialog closes
        }}>
          <DialogTrigger asChild>
            <Button className="gap-2">
              <Plus className="w-4 h-4" />
              Add Staff Member
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{editingStaff ? "Edit Staff Member" : "Add New Staff Member"}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label htmlFor="name">Full Name *</Label>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={handleFormChange}
                  placeholder="Enter full name"
                  required
                />
              </div>

              <div>
                <Label htmlFor="role">Role *</Label>
                <Select value={formData.role || ""} onValueChange={(value) => handleSelectChange("role", value)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select role" />
                  </SelectTrigger>
                  <SelectContent>
                    {staffRoles.map((role) => (
                      <SelectItem key={role.id} value={role.id}>
                        {role.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="email">Email *</Label>
                  <Input
                    id="email"
                    type="email"
                    value={formData.email}
                    onChange={handleFormChange}
                    placeholder="email@salon.com"
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="phone">Phone</Label>
                  <Input
                    id="phone"
                    value={formData.phone}
                    onChange={handleFormChange}
                    placeholder="+91 98765 43210"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="salary">Monthly Salary (₹)</Label>
                <Input
                  id="salary"
                  type="number"
                  value={formData.salary}
                  onChange={handleFormChange}
                  placeholder="25000"
                />
              </div>

              <div>
                <Label htmlFor="skills">Skills (comma-separated)</Label>
                <Input
                  id="skills"
                  value={formData.skills}
                  onChange={handleFormChange}
                  placeholder="e.g., Hair Cut, Coloring, Manicure"
                />
              </div>

              <div>
                <Label htmlFor="address">Address</Label>
                <Input
                  id="address"
                  value={formData.address}
                  onChange={handleFormChange}
                  placeholder="City, State"
                />
              </div>

              <div>
                <Label htmlFor="hire_date">Hire Date</Label>
                <Input
                  id="hire_date"
                  type="date"
                  value={formData.hire_date}
                  onChange={handleFormChange}
                />
              </div>

              <div>
                <Label htmlFor="emergency_contact">Emergency Contact</Label>
                <Input
                  id="emergency_contact"
                  value={formData.emergency_contact}
                  onChange={handleFormChange}
                  placeholder="Emergency contact number"
                />
              </div>

              <div>
                <Label htmlFor="commission_rate">Commission Rate (%)</Label>
                <Input
                  id="commission_rate"
                  type="number"
                  step="0.01"
                  value={formData.commission_rate}
                  onChange={(e) => handleFormChange(e)}
                  placeholder="e.g., 10.50"
                />
              </div>

              <div>
                <Label htmlFor="status">Status</Label>
                <Select
                  value={formData.status}
                  onValueChange={(value: "active" | "inactive" | "on-leave") => handleSelectChange("status", value)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                    <SelectItem value="on-leave">On Leave</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <StaffBillingPermissionsFields
                idPrefix="list_modal_staff"
                canCreateBills={formData.can_create_bills}
                canApplyDiscounts={formData.can_apply_discounts}
                maxDiscountPercent={formData.max_billing_discount_percent}
                onToggleCreateBills={(checked) => handleSelectChange("can_create_bills", checked)}
                onToggleApplyDiscounts={(checked) => handleSelectChange("can_apply_discounts", checked)}
                onChangeMaxDiscount={(val) => handleSelectChange("max_billing_discount_percent", val)}
              />

              <div className="flex space-x-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    setIsAddDialogOpen(false)
                    resetForm()
                  }}
                  className="flex-1"
                  disabled={isFormPending}
                >
                  Cancel
                </Button>
                <Button onClick={handleSubmit} className="flex-1" disabled={isFormPending}>
                  {isFormPending ? (editingStaff ? "Updating..." : "Adding...") : (editingStaff ? "Update" : "Add")} Staff
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <main className="flex-1 p-4 sm:p-6 bg-gray-50">
        <div className="max-w-7xl mx-auto space-y-5">
          {/* Compact Stats Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <Card variant="neumorphic">
              <CardContent className="p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Total Staff</p>
                  {loading ? <Skeleton className="h-7 w-14 mt-1" /> : <p className="text-2xl font-bold tracking-tight mt-0.5">{staffStats?.total ?? 0}</p>}
                </div>
                <div className="h-9 w-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4" />
                </div>
              </CardContent>
            </Card>

            <Card variant="neumorphic">
              <CardContent className="p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Active Staff</p>
                  {loading ? <Skeleton className="h-7 w-14 mt-1" /> : <p className="text-2xl font-bold tracking-tight mt-0.5">{staffStats?.active ?? 0}</p>}
                </div>
                <div className="h-9 w-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <UserCheck className="w-4 h-4" />
                </div>
              </CardContent>
            </Card>

            <Card variant="neumorphic">
              <CardContent className="p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">On Leave</p>
                  {loading ? <Skeleton className="h-7 w-14 mt-1" /> : <p className="text-2xl font-bold tracking-tight mt-0.5">{staffStats?.onLeave ?? 0}</p>}
                </div>
                <div className="h-9 w-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                  <UserMinus className="w-4 h-4" />
                </div>
              </CardContent>
            </Card>

            <Card variant="neumorphic">
              <CardContent className="p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">New This Month</p>
                  {loading ? <Skeleton className="h-7 w-14 mt-1" /> : <p className="text-2xl font-bold tracking-tight mt-0.5">{staffStats?.newThisMonth ?? 0}</p>}
                </div>
                <div className="h-9 w-9 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                  <UserPlus className="w-4 h-4" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Search + Staff List Card */}
          <Card className="py-0 gap-0 shadow-sm">
            <CardContent className="p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
                  <div className="relative flex-1 max-w-md">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground w-4 h-4" />
                    <Input
                      placeholder="Search staff by name, email, or phone..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-9 h-9"
                    />
                  </div>
                  <Select value={selectedRole} onValueChange={setSelectedRole}>
                    <SelectTrigger className="w-full sm:w-44 h-9">
                      <SelectValue placeholder="Filter by role" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Roles</SelectItem>
                      {staffRoles.map((role) => (
                        <SelectItem key={role.id} value={role.id}>
                          {role.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {!loading && (
                  <span className="text-xs text-muted-foreground shrink-0">
                    {filteredStaff.length} {filteredStaff.length === 1 ? "member" : "members"}
                  </span>
                )}
              </div>

              {loading ? (
                <div className="space-y-2">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : filteredStaff.length > 0 ? (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block rounded-lg border overflow-hidden bg-white">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/50 border-b text-xs text-muted-foreground">
                        <tr>
                          <th className="text-left font-medium px-4 py-2.5">Staff Member</th>
                          <th className="text-left font-medium px-4 py-2.5">Role</th>
                          <th className="text-left font-medium px-4 py-2.5">Contact</th>
                          <th className="text-left font-medium px-4 py-2.5">Compensation</th>
                          <th className="text-left font-medium px-4 py-2.5">Status</th>
                          <th className="text-right font-medium px-4 py-2.5">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {filteredStaff.map((member) => {
                          const roleInfo = getRoleInfo(member.role)
                          return (
                            <tr key={member.id} className="hover:bg-muted/30 transition-colors">
                              <td className="px-4 py-3">
                                <Link href={`/staff/${member.id}`} className="flex items-center gap-3 group">
                                  <Avatar className="h-9 w-9 shrink-0">
                                    <AvatarImage src={member.avatar || "/placeholder.svg"} alt={member.name} />
                                    <AvatarFallback className="text-xs">
                                      {member.name
                                        .split(" ")
                                        .map((n) => n[0])
                                        .join("")}
                                    </AvatarFallback>
                                  </Avatar>
                                  <div className="min-w-0">
                                    <div className="font-medium text-foreground group-hover:underline truncate flex items-center gap-1.5">
                                      <span className="truncate">{member.name}</span>
                                      {member.can_create_bills && (
                                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold shrink-0">
                                          Self-Bill
                                        </span>
                                      )}
                                    </div>
                                    {member.skills && (
                                      <div className="text-[11px] text-muted-foreground truncate max-w-[200px]">
                                        {member.skills}
                                      </div>
                                    )}
                                  </div>
                                </Link>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-2">
                                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${roleInfo.color}`} />
                                  <span className="font-medium text-foreground">{roleInfo.name}</span>
                                </div>
                                {member.hire_date && (
                                  <div className="text-[11px] text-muted-foreground mt-0.5">
                                    Joined {new Date(member.hire_date).toLocaleDateString("en-IN")}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                {member.phone && (
                                  <div className="flex items-center gap-1.5 text-foreground">
                                    <Phone className="h-3 w-3 text-muted-foreground shrink-0" />
                                    <span>{member.phone}</span>
                                  </div>
                                )}
                                {member.email && (
                                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-0.5">
                                    <Mail className="h-3 w-3 shrink-0" />
                                    <span className="truncate max-w-[200px]">{member.email}</span>
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                {member.salary !== null && member.salary !== undefined ? (
                                  <div className="font-semibold text-emerald-600 tabular-nums">
                                    {formatCurrency(member.salary)}
                                  </div>
                                ) : (
                                  <span className="text-xs text-muted-foreground">—</span>
                                )}
                                {member.commission_rate && (
                                  <div className="text-[11px] text-muted-foreground mt-0.5">
                                    {member.commission_rate}% commission
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                <Badge
                                  variant={
                                    member.displayStatus === "active"
                                      ? "default"
                                      : member.displayStatus === "on-leave"
                                        ? "secondary"
                                        : "destructive"
                                  }
                                  className="capitalize text-xs"
                                >
                                  {member.displayStatus.replace("-", " ")}
                                </Badge>
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <Link href={`/staff/${member.id}/edit`}>
                                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0" title="Edit staff">
                                      <Edit className="w-3.5 h-3.5" />
                                    </Button>
                                  </Link>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handleDeleteStaff(member.id)}
                                    className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                                    title="Delete staff"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Compact List */}
                  <div className="md:hidden divide-y rounded-lg border bg-white">
                    {filteredStaff.map((member) => {
                      const roleInfo = getRoleInfo(member.role)
                      return (
                        <div key={member.id} className="p-3.5 flex items-center justify-between gap-3">
                          <Link href={`/staff/${member.id}`} className="flex items-center gap-3 min-w-0 flex-1">
                            <Avatar className="h-9 w-9 shrink-0">
                              <AvatarImage src={member.avatar || "/placeholder.svg"} alt={member.name} />
                              <AvatarFallback className="text-xs">
                                {member.name
                                  .split(" ")
                                  .map((n) => n[0])
                                  .join("")}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-medium text-sm truncate">{member.name}</span>
                                <span className={`w-2 h-2 rounded-full shrink-0 ${roleInfo.color}`} />
                                {member.can_create_bills && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold shrink-0">
                                    Self-Bill
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-muted-foreground truncate">
                                {roleInfo.name} • {member.phone || member.email || "No contact"}
                              </div>
                            </div>
                          </Link>
                          <div className="flex items-center gap-1 shrink-0">
                            <Link href={`/staff/${member.id}/edit`}>
                              <Button variant="ghost" size="sm" className="h-7 w-7 p-0">
                                <Edit className="w-3.5 h-3.5" />
                              </Button>
                            </Link>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDeleteStaff(member.id)}
                              className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </>
              ) : (
                <div className="text-center py-10 border rounded-lg">
                  <p className="text-sm text-muted-foreground">No staff members found matching your criteria.</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  )
}
