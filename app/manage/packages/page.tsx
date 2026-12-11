"use client"

import type React from "react"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Checkbox } from "@/components/ui/checkbox"
import { Plus, Edit, Search, ArrowLeft, Trash2, Package, Clock, Calendar, IndianRupee, Users } from "lucide-react"
import {
  getAllPackages,
  getActivePackages,
  createPackage,
  updatePackage,
  deletePackage,
  togglePackageStatus,
  type ServicePackage,
} from "@/app/actions/packages"
import { getServices, type Service } from "@/app/actions/services"
import { toast } from "@/hooks/use-toast"
import { PageHeader } from "@/components/page-header"
import { PageLoader } from "@/components/ui/page-loader"
import Link from "next/link"

export default function PackagesPage() {
  const [packages, setPackages] = useState<ServicePackage[]>([])
  const [services, setServices] = useState<Service[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState("")
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all")
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [editingPackage, setEditingPackage] = useState<ServicePackage | null>(null)

  const [formData, setFormData] = useState({
    name: "",
    description: "",
    image_url: "",
    services: [] as number[],
    package_price: "",
    original_price: "",
    discount_percentage: "",
    duration_minutes: "",
    validity_days: "",
    is_active: true,
    is_transferable: false,
    is_multi_branch: true,
  })

  useEffect(() => {
    loadData()
  }, [])

  const loadData = async () => {
    try {
      const [packagesData, servicesData] = await Promise.all([getAllPackages(), getServices()])
      const safePackagesData = Array.isArray(packagesData) ? packagesData : []
      const safeServicesData = Array.isArray(servicesData) ? servicesData : []

      setPackages(safePackagesData)
      setServices(safeServicesData)
    } catch (error) {
      console.error("Error loading data:", error)
      setPackages([])
      setServices([])
      toast({
        title: "Error",
        description: "Failed to load packages data",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  const resetForm = () => {
    setFormData({
      name: "",
      description: "",
      image_url: "",
      services: [],
      package_price: "",
      original_price: "",
      discount_percentage: "",
      duration_minutes: "",
      validity_days: "",
      is_active: true,
      is_transferable: false,
      is_multi_branch: true,
    })
    setEditingPackage(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    try {
      const packageData = {
        ...formData,
        package_price: Number.parseFloat(formData.package_price),
        original_price: Number.parseFloat(formData.original_price || "0"),
        discount_percentage: Number.parseFloat(formData.discount_percentage || "0"),
        duration_minutes: Number.parseInt(formData.duration_minutes),
        validity_days: Number.parseInt(formData.validity_days),
      }

      if (editingPackage) {
        await updatePackage(editingPackage.id, packageData)
        toast({
          title: "Success",
          description: "Package updated successfully",
        })
      } else {
        await createPackage(packageData)
        toast({
          title: "Success",
          description: "Package created successfully",
        })
      }

      await loadData()
      setIsCreateModalOpen(false)
      resetForm()
    } catch (error) {
      console.error("Error saving package:", error)
      toast({
        title: "Error",
        description: "Failed to save package",
        variant: "destructive",
      })
    }
  }

  const handleEdit = (pkg: ServicePackage) => {
    setEditingPackage(pkg)
    setFormData({
      name: pkg.name,
      description: pkg.description || "",
      services: pkg.services,
      package_price: pkg.package_price.toString(),
      original_price: pkg.original_price.toString(),
      discount_percentage: pkg.discount_percentage.toString(),
      duration_minutes: pkg.duration_minutes.toString(),
      validity_days: pkg.validity_days.toString(),
      is_active: pkg.is_active,
      is_transferable: pkg.is_transferable,
      is_multi_branch: pkg.is_multi_branch ?? true,
      image_url: pkg.image_url || "",
    })
    setIsCreateModalOpen(true)
  }

  const handleDelete = async (id: number) => {
    if (!confirm("Are you sure you want to delete this package?")) return

    try {
      const res = await deletePackage(id)
      if (res && res.success === false) {
        toast({
          title: "Error",
          description: res.error || "Failed to delete package",
          variant: "destructive",
        })
        return
      }
      toast({
        title: "Success",
        description: "Package deleted successfully",
      })
      await loadData()
    } catch (error) {
      console.error("Error deleting package:", error)
      toast({
        title: "Error",
        description: "Failed to delete package",
        variant: "destructive",
      })
    }
  }

  const handleServiceToggle = (serviceId: number) => {
    setFormData((prev) => ({
      ...prev,
      services: prev.services.includes(serviceId)
        ? prev.services.filter((id) => id !== serviceId)
        : [...prev.services, serviceId],
    }))
  }

  const getServiceNames = (serviceIds: number[]): string[] => {
    if (!Array.isArray(services) || !Array.isArray(serviceIds)) {
      return []
    }

    return serviceIds
      .map((id) => services.find((s) => s.id === id)?.name)
      .filter((name): name is string => Boolean(name))
  }

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 0,
    }).format(amount)
  }

  if (loading) {
    return <PageLoader fullScreen label="Loading service packages..." />
  }

  const filteredPackages = packages.filter((pkg) => {
    const matchesStatus =
      statusFilter === "all" ||
      (statusFilter === "active" && pkg.is_active) ||
      (statusFilter === "inactive" && !pkg.is_active)
    const q = searchTerm.trim().toLowerCase()
    const svcNames = getServiceNames(pkg.services).join(" ").toLowerCase()
    const matchesSearch =
      !q ||
      pkg.name.toLowerCase().includes(q) ||
      (pkg.description || "").toLowerCase().includes(q) ||
      svcNames.includes(q)
    return matchesStatus && matchesSearch
  })

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/manage" className="shrink-0">
            <Button variant="outline" size="sm" className="gap-1.5 bg-white">
              <ArrowLeft className="w-4 h-4" />
              Back
            </Button>
          </Link>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight truncate">Service Packages</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Create &amp; manage bundled service packages and discounts
            </p>
          </div>
        </div>
        <Dialog open={isCreateModalOpen} onOpenChange={setIsCreateModalOpen}>
          <DialogTrigger asChild>
            <Button onClick={resetForm}>
              <Plus className="w-4 h-4 mr-2" />
              Create Package
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingPackage ? "Edit Package" : "Create New Package"}</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Package Name *</Label>
                  <Input
                    id="name"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="package_price">Package Price (₹) *</Label>
                  <Input
                    id="package_price"
                    type="number"
                    step="0.01"
                    value={formData.package_price}
                    onChange={(e) => setFormData({ ...formData, package_price: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  rows={3}
                />
              </div>
              <div>
                <Label htmlFor="image_url">Image URL</Label>
                <Input
                  id="image_url"
                  value={formData.image_url}
                  onChange={(e) => setFormData({ ...formData, image_url: e.target.value })}
                />
              </div>


              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="original_price">Original Price (₹)</Label>
                  <Input
                    id="original_price"
                    type="number"
                    step="0.01"
                    value={formData.original_price}
                    onChange={(e) => setFormData({ ...formData, original_price: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="discount_percentage">Discount (%)</Label>
                  <Input
                    id="discount_percentage"
                    type="number"
                    step="0.01"
                    value={formData.discount_percentage}
                    onChange={(e) => setFormData({ ...formData, discount_percentage: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="duration_minutes">Duration (minutes) *</Label>
                  <Input
                    id="duration_minutes"
                    type="number"
                    value={formData.duration_minutes}
                    onChange={(e) => setFormData({ ...formData, duration_minutes: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="validity_days">Validity (days) *</Label>
                <Input
                  id="validity_days"
                  type="number"
                  value={formData.validity_days}
                  onChange={(e) => setFormData({ ...formData, validity_days: e.target.value })}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label>Included Services *</Label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-40 overflow-y-auto border rounded p-3">
                  {services.map((service) => (
                    <div key={service.id} className="flex items-center space-x-2">
                      <Checkbox
                        id={`service-${service.id}`}
                        checked={formData.services.includes(service.id)}
                        onCheckedChange={() => handleServiceToggle(service.id)}
                      />
                      <Label htmlFor={`service-${service.id}`} className="text-sm">
                        {service.name} - {formatCurrency(service.price)}
                      </Label>
                    </div>
                  ))}
                </div>
                {formData.services.length === 0 && (
                  <p className="text-sm text-red-500">Please select at least one service</p>
                )}
              </div>

              <div className="flex flex-col space-y-4 pt-4 border-t">
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="is_active"
                    checked={formData.is_active}
                    onCheckedChange={(checked) => setFormData({ ...formData, is_active: !!checked })}
                  />
                  <Label htmlFor="is_active">Active Package</Label>
                </div>
                
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="is_transferable"
                    checked={formData.is_transferable}
                    onCheckedChange={(checked) => setFormData({ ...formData, is_transferable: !!checked })}
                  />
                  <Label htmlFor="is_transferable">Is Transferable (can be transferred to another customer)</Label>
                </div>

                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="is_multi_branch"
                    checked={formData.is_multi_branch}
                    onCheckedChange={(checked) => setFormData({ ...formData, is_multi_branch: !!checked })}
                  />
                  <Label htmlFor="is_multi_branch">Multi-branch Redemption</Label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setIsCreateModalOpen(false)
                    resetForm()
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={formData.services.length === 0}>
                  {editingPackage ? "Update Package" : "Create Package"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Packages</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">{packages.length}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Package className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Active Packages</p>
              <p className="text-2xl font-bold tracking-tight text-emerald-600 mt-0.5">
                {packages.filter((p) => p.is_active).length}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Avg. Package Price</p>
              <p className="text-2xl font-bold tracking-tight text-purple-600 mt-0.5">
                {packages.length > 0
                  ? formatCurrency(
                      Math.round(
                        packages.reduce(
                          (sum, p) => sum + (Number(p.package_price ?? (p as any).price ?? 0) || 0),
                          0
                        ) / packages.length
                      )
                    )
                  : formatCurrency(0)}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
              <IndianRupee className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Savings</p>
              <p className="text-2xl font-bold tracking-tight text-orange-600 mt-0.5">
                {formatCurrency(
                  Math.round(
                    packages.reduce(
                      (sum, p) =>
                        sum +
                        Math.max(
                          0,
                          (Number(p.original_price || 0) || 0) -
                            (Number(p.package_price ?? (p as any).price ?? 0) || 0)
                        ),
                      0
                    )
                  )
                )}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Packages Table Card */}
      <Card className="py-0 gap-0 shadow-sm">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search packages or included services..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 h-9"
              />
            </div>
            <div className="flex items-center gap-1.5">
              {(["all", "active", "inactive"] as const).map((status) => (
                <Button
                  key={status}
                  variant={statusFilter === status ? "default" : "outline"}
                  size="sm"
                  className="h-8 px-3 text-xs rounded-full capitalize"
                  onClick={() => setStatusFilter(status)}
                >
                  {status}
                </Button>
              ))}
            </div>
          </div>

          {filteredPackages.length === 0 ? (
            <div className="text-center py-10 border rounded-lg">
              <Package className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
              <h3 className="text-base font-semibold mb-1">No packages found</h3>
              <p className="text-xs text-muted-foreground mb-4">
                {packages.length === 0
                  ? "Create your first service package to get started."
                  : "Try adjusting your search or status filter."}
              </p>
              {packages.length === 0 && (
                <Button size="sm" onClick={() => setIsCreateModalOpen(true)}>
                  <Plus className="w-4 h-4 mr-1.5" />
                  Create Package
                </Button>
              )}
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block rounded-lg border overflow-hidden bg-white">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 border-b text-xs text-muted-foreground">
                    <tr>
                      <th className="text-left font-medium px-4 py-2.5">Package</th>
                      <th className="text-left font-medium px-4 py-2.5">Included Services</th>
                      <th className="text-left font-medium px-4 py-2.5">Duration &amp; Validity</th>
                      <th className="text-right font-medium px-4 py-2.5">Price &amp; Discount</th>
                      <th className="text-left font-medium px-4 py-2.5">Status</th>
                      <th className="text-right font-medium px-4 py-2.5">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredPackages.map((pkg) => {
                      const svcList = getServiceNames(pkg.services)
                      return (
                        <tr key={pkg.id} className="hover:bg-muted/30 transition-colors">
                          <td className="px-4 py-3 align-top max-w-[220px]">
                            <div className="font-semibold text-foreground">{pkg.name}</div>
                            {pkg.description && (
                              <div className="text-xs text-muted-foreground line-clamp-1 mt-0.5" title={pkg.description}>
                                {pkg.description}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top max-w-[280px]">
                            <div className="flex flex-wrap gap-1">
                              {svcList.slice(0, 3).map((serviceName, index) => (
                                <Badge key={index} variant="outline" className="text-[11px] font-normal">
                                  {serviceName}
                                </Badge>
                              ))}
                              {svcList.length > 3 && (
                                <Badge variant="secondary" className="text-[11px] font-normal">
                                  +{svcList.length - 3} more
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top whitespace-nowrap text-xs text-muted-foreground">
                            <div className="flex items-center gap-1 text-foreground">
                              <Clock className="w-3.5 h-3.5 text-muted-foreground" />
                              {pkg.duration_minutes} min
                            </div>
                            <div className="mt-0.5">{pkg.validity_days} days validity</div>
                          </td>
                          <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                            <div className="font-bold text-emerald-600 tabular-nums">
                              {formatCurrency(pkg.package_price)}
                            </div>
                            <div className="flex items-center justify-end gap-1.5 mt-0.5">
                              {pkg.original_price > pkg.package_price && (
                                <span className="text-xs line-through text-muted-foreground tabular-nums">
                                  {formatCurrency(pkg.original_price)}
                                </span>
                              )}
                              {pkg.discount_percentage > 0 && (
                                <Badge variant="outline" className="text-[10px] px-1.5 py-0 text-emerald-700 border-emerald-200 bg-emerald-50">
                                  {pkg.discount_percentage}% OFF
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top">
                            <Badge variant={pkg.is_active ? "default" : "secondary"} className="text-xs">
                              {pkg.is_active ? "Active" : "Inactive"}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs"
                                onClick={async () => {
                                  await togglePackageStatus(pkg.id)
                                  await loadData()
                                  toast({
                                    title: "Success",
                                    description: `Package ${pkg.is_active ? "deactivated" : "activated"} successfully`,
                                  })
                                }}
                              >
                                {pkg.is_active ? "Deactivate" : "Activate"}
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0"
                                onClick={() => handleEdit(pkg)}
                                title="Edit package"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                                onClick={() => handleDelete(pkg.id)}
                                title="Delete package"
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
                {filteredPackages.map((pkg) => (
                  <div key={pkg.id} className="p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm truncate">{pkg.name}</span>
                          <Badge variant={pkg.is_active ? "default" : "secondary"} className="text-[10px]">
                            {pkg.is_active ? "Active" : "Inactive"}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {pkg.duration_minutes} min • {pkg.validity_days} days
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-bold text-sm text-emerald-600 tabular-nums">
                          {formatCurrency(pkg.package_price)}
                        </div>
                        {pkg.discount_percentage > 0 && (
                          <span className="text-[10px] text-emerald-700 font-medium">{pkg.discount_percentage}% OFF</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-1.5 pt-1">
                      <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs" onClick={() => handleEdit(pkg)}>
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                        onClick={() => handleDelete(pkg.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
