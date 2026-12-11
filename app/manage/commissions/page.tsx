"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { PageLoader } from "@/components/ui/page-loader"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/hooks/use-toast"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Plus, Edit, Trash2, IndianRupee, Percent, Users, TrendingUp, Search, Filter } from "lucide-react"
import {
  getCommissionProfiles,
  createCommissionProfile,
  updateCommissionProfile,
  deleteCommissionProfile,
  type CommissionProfile,
  type CommissionTier,
} from "@/app/actions/commissions"

export default function CommissionProfilesPage() {
  const [profiles, setProfiles] = useState<CommissionProfile[]>([])
  const [tiers, setTiers] = useState<CommissionTier[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [filterType, setFilterType] = useState<string>("all")
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false)
  const [selectedProfile, setSelectedProfile] = useState<CommissionProfile | null>(null)

  // Form state
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    commission_type: "percentage" as "percentage" | "fixed" | "tiered",
    base_rate: 0,
    min_threshold: 0,
    max_threshold: 0,
    applies_to: "both" as "services" | "products" | "both",
    is_active: true,
  })

  const [tierFormData, setTierFormData] = useState<Omit<CommissionTier, "id" | "profile_id">[]>([
    { min_amount: 0, max_amount: 1000, rate: 5 },
    { min_amount: 1000, max_amount: 5000, rate: 10 },
    { min_amount: 5000, max_amount: 999999, rate: 15 },
  ])

  useEffect(() => {
    loadProfiles()
  }, [])

  const loadProfiles = async () => {
    try {
      setLoading(true)
      console.log("[v0] Loading commission profiles...")
      const fetchedProfiles = await getCommissionProfiles()
      setProfiles(fetchedProfiles)
      console.log("[v0] Successfully loaded", fetchedProfiles.length, "commission profiles")
    } catch (error) {
      console.error("[v0] Error loading commission profiles:", error)
      toast({
        title: "Error",
        description: "Failed to load commission profiles",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  const handleCreateProfile = async () => {
    try {
      console.log("[v0] Creating commission profile with data:", formData)
      const result = await createCommissionProfile({
        ...formData,
        tiers: formData.commission_type === "tiered" ? tierFormData : undefined,
      })

      if (result.success && result.data) {
        setProfiles([...profiles, result.data])
        setIsCreateDialogOpen(false)
        resetForm()
        toast({
          title: "Success",
          description: result.message,
        })
      } else {
        toast({
          title: "Error",
          description: result.message,
          variant: "destructive",
        })
      }
    } catch (error) {
      console.error("[v0] Error creating commission profile:", error)
      toast({
        title: "Error",
        description: "Failed to create commission profile",
        variant: "destructive",
      })
    }
  }

  const handleUpdateProfile = async () => {
    if (!selectedProfile) return

    try {
      console.log("[v0] Updating commission profile:", selectedProfile.id, formData)
      const result = await updateCommissionProfile(selectedProfile.id, {
        ...formData,
        tiers: formData.commission_type === "tiered" ? tierFormData : undefined,
      })

      if (result.success && result.data) {
        setProfiles(profiles.map((p) => (p.id === selectedProfile.id ? result.data! : p)))
        setIsEditDialogOpen(false)
        setSelectedProfile(null)
        resetForm()
        toast({
          title: "Success",
          description: result.message,
        })
      } else {
        toast({
          title: "Error",
          description: result.message,
          variant: "destructive",
        })
      }
    } catch (error) {
      console.error("[v0] Error updating commission profile:", error)
      toast({
        title: "Error",
        description: "Failed to update commission profile",
        variant: "destructive",
      })
    }
  }

  const handleDeleteProfile = async (id: string) => {
    if (!confirm("Are you sure you want to delete this commission profile?")) return

    try {
      console.log("[v0] Deleting commission profile:", id)
      const result = await deleteCommissionProfile(id)

      if (result.success) {
        setProfiles(profiles.filter((p) => p.id !== id))
        toast({
          title: "Success",
          description: result.message,
        })
      } else {
        toast({
          title: "Error",
          description: result.message,
          variant: "destructive",
        })
      }
    } catch (error) {
      console.error("[v0] Error deleting commission profile:", error)
      toast({
        title: "Error",
        description: "Failed to delete commission profile",
        variant: "destructive",
      })
    }
  }

  const handleEditProfile = (profile: CommissionProfile) => {
    setSelectedProfile(profile)
    setFormData({
      name: profile.name,
      description: profile.description,
      commission_type: profile.commission_type,
      base_rate: profile.base_rate,
      min_threshold: profile.min_threshold,
      max_threshold: profile.max_threshold,
      applies_to: profile.applies_to,
      is_active: profile.is_active,
    })
    if (profile.tiers && profile.tiers.length > 0) {
      setTierFormData(profile.tiers.map(t => ({
        min_amount: t.min_amount,
        max_amount: t.max_amount,
        rate: t.rate,
      })))
    } else {
      setTierFormData([
        { min_amount: 0, max_amount: 1000, rate: 5 },
        { min_amount: 1000, max_amount: 5000, rate: 10 },
        { min_amount: 5000, max_amount: 999999, rate: 15 },
      ])
    }
    setIsEditDialogOpen(true)
  }

  const resetForm = () => {
    setFormData({
      name: "",
      description: "",
      commission_type: "percentage",
      base_rate: 0,
      min_threshold: 0,
      max_threshold: 0,
      applies_to: "both",
      is_active: true,
    })
    setTierFormData([
      { min_amount: 0, max_amount: 1000, rate: 5 },
      { min_amount: 1000, max_amount: 5000, rate: 10 },
      { min_amount: 5000, max_amount: 999999, rate: 15 },
    ])
  }

  const filteredProfiles = profiles.filter((profile) => {
    const matchesSearch =
      profile.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      profile.description.toLowerCase().includes(searchQuery.toLowerCase())
    const matchesFilter = filterType === "all" || profile.commission_type === filterType
    return matchesSearch && matchesFilter
  })

  const addTier = () => {
    setTierFormData([...tierFormData, { min_amount: 0, max_amount: 0, rate: 0 }])
  }

  const removeTier = (index: number) => {
    setTierFormData(tierFormData.filter((_, i) => i !== index))
  }

  const updateTier = (index: number, field: keyof Omit<CommissionTier, "id" | "profile_id">, value: number) => {
    const updated = [...tierFormData]
    updated[index] = { ...updated[index], [field]: value }
    setTierFormData(updated)
  }

  const exportCsv = () => {
    const headers = ["Profile Name", "Type", "Rate", "Applies To", "Staff Count", "Status"]
    const rows = filteredProfiles.map((p) => [
      `"${(p.name || "").replace(/"/g, '""')}"`,
      p.commission_type,
      p.base_rate,
      p.applies_to,
      p.staff_count,
      p.is_active ? "Active" : "Inactive",
    ])
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n")
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `commission-profiles-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/manage">
            <Button variant="outline" size="sm" className="h-9 gap-1.5">
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Commission Profiles</h1>
            <p className="text-sm text-muted-foreground">Manage commission structures and incentive rates for your staff</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={exportCsv}>
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
          <Button
            size="sm"
            className="h-9 gap-1.5"
            onClick={() => {
              resetForm()
              setIsCreateDialogOpen(true)
            }}
          >
            <Plus className="h-4 w-4" />
            Create Profile
          </Button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Profiles</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">{profiles.length}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <IndianRupee className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Staff Assigned</p>
              <p className="text-2xl font-bold tracking-tight text-emerald-600 mt-0.5">
                {profiles.reduce((sum, p) => sum + p.staff_count, 0)}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Users className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Avg Commission</p>
              <p className="text-2xl font-bold tracking-tight text-purple-600 mt-0.5">
                {profiles.length > 0
                  ? `${(profiles.reduce((sum, p) => sum + p.base_rate, 0) / profiles.length).toFixed(1)}%`
                  : "0%"}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
              <Percent className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Active Profiles</p>
              <p className="text-2xl font-bold tracking-tight text-amber-600 mt-0.5">
                {profiles.filter((p) => p.is_active).length}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <TrendingUp className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Create Profile Dialog (kept outside toolbar) */}
      <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
                  <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                      <DialogTitle>Create Commission Profile</DialogTitle>
                      <DialogDescription>Set up a new commission structure for your staff</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <Label htmlFor="name">Profile Name</Label>
                          <Input
                            id="name"
                            value={formData.name}
                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                            placeholder="e.g., Senior Stylist Commission"
                          />
                        </div>
                        <div>
                          <Label htmlFor="commission_type">Commission Type</Label>
                          <Select
                            value={formData.commission_type}
                            onValueChange={(value: any) => setFormData({ ...formData, commission_type: value })}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="percentage">Percentage</SelectItem>
                              <SelectItem value="fixed">Fixed Amount</SelectItem>
                              <SelectItem value="tiered">Tiered</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div>
                        <Label htmlFor="description">Description</Label>
                        <Textarea
                          id="description"
                          value={formData.description}
                          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                          placeholder="Describe this commission profile..."
                        />
                      </div>

                      {formData.commission_type !== "tiered" && (
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <Label htmlFor="base_rate">
                              {formData.commission_type === "percentage" ? "Commission Rate (%)" : "Fixed Amount (₹)"}
                            </Label>
                            <Input
                              id="base_rate"
                              type="number"
                              value={formData.base_rate}
                              onChange={(e) =>
                                setFormData({ ...formData, base_rate: Number.parseFloat(e.target.value) || 0 })
                              }
                              placeholder="0"
                            />
                          </div>
                          <div>
                            <Label htmlFor="min_threshold">Minimum Threshold (₹)</Label>
                            <Input
                              id="min_threshold"
                              type="number"
                              value={formData.min_threshold}
                              onChange={(e) =>
                                setFormData({ ...formData, min_threshold: Number.parseFloat(e.target.value) || 0 })
                              }
                              placeholder="0"
                            />
                          </div>
                        </div>
                      )}

                      {formData.commission_type === "tiered" && (
                        <div>
                          <div className="flex items-center justify-between mb-4">
                            <Label>Commission Tiers</Label>
                            <Button type="button" variant="outline" size="sm" onClick={addTier}>
                              <Plus className="w-4 h-4 mr-2" />
                              Add Tier
                            </Button>
                          </div>
                          <div className="space-y-3">
                            {tierFormData.map((tier, index) => (
                              <div key={index} className="flex items-center gap-3 p-3 border rounded-lg">
                                <div className="flex-1 grid grid-cols-3 gap-3">
                                  <div>
                                    <Label className="text-xs">Min Amount (₹)</Label>
                                    <Input
                                      type="number"
                                      value={tier.min_amount}
                                      onChange={(e) =>
                                        updateTier(index, "min_amount", Number.parseFloat(e.target.value) || 0)
                                      }
                                      placeholder="0"
                                    />
                                  </div>
                                  <div>
                                    <Label className="text-xs">Max Amount (₹)</Label>
                                    <Input
                                      type="number"
                                      value={tier.max_amount}
                                      onChange={(e) =>
                                        updateTier(index, "max_amount", Number.parseFloat(e.target.value) || 0)
                                      }
                                      placeholder="1000"
                                    />
                                  </div>
                                  <div>
                                    <Label className="text-xs">Rate (%)</Label>
                                    <Input
                                      type="number"
                                      value={tier.rate}
                                      onChange={(e) =>
                                        updateTier(index, "rate", Number.parseFloat(e.target.value) || 0)
                                      }
                                      placeholder="10"
                                    />
                                  </div>
                                </div>
                                {tierFormData.length > 1 && (
                                  <Button type="button" variant="outline" size="sm" onClick={() => removeTier(index)}>
                                    <Trash2 className="w-4 h-4" />
                                  </Button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <Label htmlFor="applies_to">Applies To</Label>
                          <Select
                            value={formData.applies_to}
                            onValueChange={(value: any) => setFormData({ ...formData, applies_to: value })}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="services">Services Only</SelectItem>
                              <SelectItem value="products">Products Only</SelectItem>
                              <SelectItem value="both">Services & Products</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="flex items-center space-x-2 pt-6">
                          <Switch
                            id="is_active"
                            checked={formData.is_active}
                            onCheckedChange={(checked) => setFormData({ ...formData, is_active: checked })}
                          />
                          <Label htmlFor="is_active">Active</Label>
                        </div>
                      </div>

                      <div className="flex justify-end gap-3 pt-4">
                        <Button variant="outline" onClick={() => setIsCreateDialogOpen(false)}>
                          Cancel
                        </Button>
                        <Button onClick={handleCreateProfile}>Create Profile</Button>
                      </div>
                    </div>
                  </DialogContent>
      </Dialog>

      {/* Profiles Table */}
      <Card className="py-0 gap-0 shadow-sm">
        <div className="px-5 py-4 border-b flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: "all", label: `All (${profiles.length})` },
                { key: "percentage", label: "Percentage" },
                { key: "fixed", label: "Fixed Amount" },
                { key: "tiered", label: "Tiered" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilterType(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  filterType === tab.key
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search commission profiles..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-9"
            />
          </div>
        </div>
        <CardContent className="p-0">
          {loading ? (
            <div className="py-12">
              <PageLoader label="Loading commission profiles..." />
            </div>
          ) : filteredProfiles.length === 0 ? (
            <div className="text-center py-12 px-4">
              <div className="h-12 w-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
                <Percent className="h-6 w-6" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900 mb-1">No Commission Profiles Found</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto mb-4">
                {profiles.length === 0
                  ? "Create percentage, fixed, or tiered commission structures and assign them to your staff."
                  : "No profiles match your search or filter."}
              </p>
              <Button
                size="sm"
                onClick={() => {
                  resetForm()
                  setIsCreateDialogOpen(true)
                }}
              >
                <Plus className="h-4 w-4 mr-1.5" />
                Create Profile
              </Button>
            </div>
          ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Profile Name</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Rate/Structure</TableHead>
                      <TableHead>Applies To</TableHead>
                      <TableHead>Staff Count</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredProfiles.map((profile) => (
                      <TableRow key={profile.id}>
                        <TableCell>
                          <div>
                            <div className="font-medium">{profile.name}</div>
                            <div className="text-sm text-gray-500">{profile.description}</div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{profile.commission_type}</Badge>
                        </TableCell>
                        <TableCell>
                          {profile.commission_type === "percentage" && `${profile.base_rate}%`}
                          {profile.commission_type === "fixed" && `₹${profile.base_rate}`}
                          {profile.commission_type === "tiered" && "Tiered Structure"}
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary">{profile.applies_to}</Badge>
                        </TableCell>
                        <TableCell>{profile.staff_count}</TableCell>
                        <TableCell>
                          <Badge variant={profile.is_active ? "default" : "secondary"}>
                            {profile.is_active ? "Active" : "Inactive"}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Button variant="outline" size="sm" onClick={() => handleEditProfile(profile)}>
                              <Edit className="w-4 h-4" />
                            </Button>
                            <Button variant="outline" size="sm" onClick={() => handleDeleteProfile(profile.id)}>
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      </main>

      {/* Edit Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Commission Profile</DialogTitle>
            <DialogDescription>Update the commission structure settings</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="edit_name">Profile Name</Label>
                <Input
                  id="edit_name"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g., Senior Stylist Commission"
                />
              </div>
              <div>
                <Label htmlFor="edit_commission_type">Commission Type</Label>
                <Select
                  value={formData.commission_type}
                  onValueChange={(value: any) => setFormData({ ...formData, commission_type: value })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="percentage">Percentage</SelectItem>
                    <SelectItem value="fixed">Fixed Amount</SelectItem>
                    <SelectItem value="tiered">Tiered</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label htmlFor="edit_description">Description</Label>
              <Textarea
                id="edit_description"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Describe this commission profile..."
              />
            </div>

            {formData.commission_type !== "tiered" && (
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="edit_base_rate">
                    {formData.commission_type === "percentage" ? "Commission Rate (%)" : "Fixed Amount (₹)"}
                  </Label>
                  <Input
                    id="edit_base_rate"
                    type="number"
                    value={formData.base_rate}
                    onChange={(e) => setFormData({ ...formData, base_rate: Number.parseFloat(e.target.value) || 0 })}
                    placeholder="0"
                  />
                </div>
                <div>
                  <Label htmlFor="edit_min_threshold">Minimum Threshold (₹)</Label>
                  <Input
                    id="edit_min_threshold"
                    type="number"
                    value={formData.min_threshold}
                    onChange={(e) =>
                      setFormData({ ...formData, min_threshold: Number.parseFloat(e.target.value) || 0 })
                    }
                    placeholder="0"
                  />
                </div>
              </div>
            )}

            {formData.commission_type === "tiered" && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <Label>Commission Tiers</Label>
                  <Button type="button" variant="outline" size="sm" onClick={addTier}>
                    <Plus className="w-4 h-4 mr-2" />
                    Add Tier
                  </Button>
                </div>
                <div className="space-y-3 max-h-60 overflow-y-auto">
                  {tierFormData.map((tier, index) => (
                    <div key={index} className="flex items-center gap-3 p-3 border rounded-lg">
                      <div className="flex-1 grid grid-cols-3 gap-3">
                        <div>
                          <Label className="text-xs">Min Amount (₹)</Label>
                          <Input
                            type="number"
                            value={tier.min_amount}
                            onChange={(e) =>
                              updateTier(index, "min_amount", Number.parseFloat(e.target.value) || 0)
                            }
                            placeholder="0"
                          />
                        </div>
                        <div>
                          <Label className="text-xs">Max Amount (₹)</Label>
                          <Input
                            type="number"
                            value={tier.max_amount}
                            onChange={(e) =>
                              updateTier(index, "max_amount", Number.parseFloat(e.target.value) || 0)
                            }
                            placeholder="1000"
                          />
                        </div>
                        <div>
                          <Label className="text-xs">Rate (%)</Label>
                          <Input
                            type="number"
                            value={tier.rate}
                            onChange={(e) =>
                              updateTier(index, "rate", Number.parseFloat(e.target.value) || 0)
                            }
                            placeholder="10"
                          />
                        </div>
                      </div>
                      {tierFormData.length > 1 && (
                        <Button type="button" variant="outline" size="sm" onClick={() => removeTier(index)}>
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="edit_applies_to">Applies To</Label>
                <Select
                  value={formData.applies_to}
                  onValueChange={(value: any) => setFormData({ ...formData, applies_to: value })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="services">Services Only</SelectItem>
                    <SelectItem value="products">Products Only</SelectItem>
                    <SelectItem value="both">Services & Products</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center space-x-2 pt-6">
                <Switch
                  id="edit_is_active"
                  checked={formData.is_active}
                  onCheckedChange={(checked) => setFormData({ ...formData, is_active: checked })}
                />
                <Label htmlFor="edit_is_active">Active</Label>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-4">
              <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleUpdateProfile}>Update Profile</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
