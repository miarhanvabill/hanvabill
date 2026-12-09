"use client"

import { useState, useEffect, useMemo } from "react"
import { PageHeader } from "@/components/page-header"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { formatCurrency } from "@/lib/currency"
import { toast } from "@/hooks/use-toast"
import {
  Plus,
  Search,
  Edit,
  Trash2,
  Clock,
  Users,
  TrendingUp, IndianRupee,
  Scissors,
  Sparkles,
  Palette,
  Heart,
  MoreVertical,
  BarChart3,
  RefreshCw,
  Upload,
  Wand2,
  Smile,
  Droplets,
  Flower2,
  Activity,
  Wind,
  Flame,
  Leaf,
} from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  getServices,
  getServiceStats,
  getServiceCategories,
  createService,
  updateService,
  deleteService,
  toggleServiceStatus,
  bulkUploadServices,
  type Service,
} from "@/app/actions/services"
import { BulkUploadModal } from "@/components/bulk-upload-modal"
import { serviceTemplate } from "@/lib/csv-templates"

function getSmartIcon(name: string) {
  const n = (name || "").toLowerCase()
  if (n.includes("massage") || n.includes("spa") || n.includes("therapy") || n.includes("body") || n.includes("reflexology")) {
    return { icon: Activity, color: "bg-amber-600 dark:bg-amber-700" }
  }
  if (n.includes("facial") || n.includes("face") || n.includes("cleanse") || n.includes("scrub") || n.includes("glow") || n.includes("cleanup")) {
    return { icon: Smile, color: "bg-pink-600 dark:bg-pink-700" }
  }
  if (n.includes("bleach") || n.includes("dtan") || n.includes("d-tan") || n.includes("whitening") || n.includes("bright")) {
    return { icon: Sparkles, color: "bg-yellow-600 dark:bg-yellow-700" }
  }
  if (n.includes("hair") || n.includes("shave") || n.includes("cut") || n.includes("trim") || n.includes("beard") || n.includes("styling") || n.includes("barber")) {
    return { icon: Scissors, color: "bg-blue-600 dark:bg-blue-700" }
  }
  if (n.includes("color") || n.includes("colour") || n.includes("dye") || n.includes("highlight") || n.includes("balayage") || n.includes("streaks")) {
    return { icon: Palette, color: "bg-purple-600 dark:bg-purple-700" }
  }
  if (n.includes("wax") || n.includes("thread") || n.includes("threading") || n.includes("remove") || n.includes("laser") || n.includes("epil")) {
    return { icon: Flame, color: "bg-rose-600 dark:bg-rose-700" }
  }
  if (n.includes("nail") || n.includes("pedicure") || n.includes("manicure") || n.includes("gel") || n.includes("polish") || n.includes("hand") || n.includes("feet")) {
    return { icon: Flower2, color: "bg-emerald-600 dark:bg-emerald-700" }
  }
  if (n.includes("wash") || n.includes("shampoo") || n.includes("rinse") || n.includes("hydrate")) {
    return { icon: Droplets, color: "bg-cyan-600 dark:bg-cyan-700" }
  }
  if (n.includes("oil") || n.includes("head") || n.includes("cooling") || n.includes("scalp") || n.includes("ayurved")) {
    return { icon: Wind, color: "bg-teal-600 dark:bg-teal-700" }
  }
  if (n.includes("herbal") || n.includes("natural") || n.includes("organic") || n.includes("detox") || n.includes("ayur")) {
    return { icon: Leaf, color: "bg-green-600 dark:bg-green-700" }
  }
  if (n.includes("makeup") || n.includes("bridal") || n.includes("groom") || n.includes("party") || n.includes("cosmetic")) {
    return { icon: Sparkles, color: "bg-fuchsia-600 dark:bg-fuchsia-700" }
  }
  if (n.includes("package") || n.includes("combo") || n.includes("bundle")) {
    return { icon: Heart, color: "bg-indigo-600 dark:bg-indigo-700" }
  }

  return { icon: Wand2, color: "bg-slate-700 dark:bg-slate-600" }
}

export default function ServicesPage() {
  const [services, setServices] = useState<Service[]>([])
  const [stats, setStats] = useState({ total: 0, active: 0, categories: 0, avgPrice: 0 })
  const [categories, setCategories] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedCategory, setSelectedCategory] = useState("all")
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false)
  const [showBulkUpload, setShowBulkUpload] = useState(false)
  const [editingService, setEditingService] = useState<Service | null>(null)
  const [formData, setFormData] = useState({
    name: "",
    price: "",
    duration: "",
    category: "",
    description: "",
    code: "",
    image_url: "",
    isActive: true,
  })

  const fetchData = async () => {
    try {
      const [servicesData, statsData, categoriesData] = await Promise.all([
        getServices(),
        getServiceStats(),
        getServiceCategories(),
      ])

      const safeServicesData = Array.isArray(servicesData) ? servicesData : []
      const safeCategoriesData = Array.isArray(categoriesData) ? categoriesData : []

      setServices(safeServicesData)
      setStats(statsData)
      setCategories(safeCategoriesData)
    } catch (error) {
      console.error("Error fetching data:", error)
      setServices([])
      setCategories([])
      setStats({ total: 0, active: 0, categories: 0, avgPrice: 0 })
      toast({
        title: "Error",
        description: "Failed to fetch services data",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  const handleRefresh = async () => {
    setRefreshing(true)
    await fetchData()
  }

  const handleBulkUpload = async (file: File) => {
    const result = await bulkUploadServices(file)

    if (result.success) {
      // Reload services after successful upload
      await fetchData()
    }

    return result
  }

  useEffect(() => {
    fetchData()

    const interval = setInterval(fetchData, 30000)
    return () => clearInterval(interval)
  }, [])

  const resetForm = () => {
    setFormData({
      name: "",
      price: "",
      duration: "",
      category: "",
      description: "",
      code: "",
      image_url: "",
      isActive: true,
    })
    setEditingService(null)
  }

  const handleAddService = async () => {
    if (!formData.name || !formData.price || !formData.duration || !formData.category) {
      toast({
        title: "Validation Error",
        description: "Please fill in all required fields",
        variant: "destructive",
      })
      return
    }

    const form = new FormData()
    form.append("name", formData.name)
    form.append("price", formData.price)
    form.append("duration", formData.duration)
    form.append("category", formData.category)
    form.append("description", formData.description)
    form.append("code", formData.code || `SRV${Date.now()}`)
    form.append("image_url", formData.image_url)
    form.append("isActive", formData.isActive.toString())

    const result = await createService(form)

    if (result.success) {
      toast({
        title: "Success",
        description: result.message,
      })
      setIsAddDialogOpen(false)
      resetForm()
      await fetchData()
    } else {
      toast({
        title: "Error",
        description: result.message,
        variant: "destructive",
      })
    }
  }

  const handleEditService = (service: Service) => {
    setEditingService(service)
    setFormData({
      name: service.name,
      price: service.price.toString(),
      duration: service.duration_minutes.toString(),
      category: service.category,
      description: service.description || "",
      code: service.code || "",
      image_url: service.image_url || "",
      isActive: service.is_active,
    })
    setIsAddDialogOpen(true)
  }

  const handleUpdateService = async () => {
    if (!editingService) return

    const form = new FormData()
    form.append("name", formData.name)
    form.append("price", formData.price)
    form.append("duration", formData.duration)
    form.append("category", formData.category)
    form.append("description", formData.description)
    form.append("image_url", formData.image_url)
    form.append("isActive", formData.isActive.toString())

    const result = await updateService(editingService.id, form)

    if (result.success) {
      toast({
        title: "Success",
        description: result.message,
      })
      setIsAddDialogOpen(false)
      resetForm()
      await fetchData()
    } else {
      toast({
        title: "Error",
        description: result.message,
        variant: "destructive",
      })
    }
  }

  const handleDeleteService = async (serviceId: number) => {
    if (!confirm("Are you sure you want to delete this service?")) return

    const result = await deleteService(serviceId)

    if (result.success) {
      toast({
        title: "Success",
        description: result.message,
      })
      await fetchData()
    } else {
      toast({
        title: "Error",
        description: result.message,
        variant: "destructive",
      })
    }
  }

  const handleToggleStatus = async (serviceId: number, currentStatus: boolean) => {
    const result = await toggleServiceStatus(serviceId, !currentStatus)

    if (result.success) {
      toast({
        title: "Success",
        description: result.message,
      })
      await fetchData()
    } else {
      toast({
        title: "Error",
        description: result.message,
        variant: "destructive",
      })
    }
  }

  // Dynamically auto-fetch, compute metrics, and auto-arrange categories from real services
  const dynamicCategories = useMemo(() => {
    const map = new Map<
      string,
      { total: number; active: number; totalRevenue: number; prices: number[] }
    >()

    // 1. Initialize from categories list
    categories.forEach((cat) => {
      const clean = cat?.trim()
      if (clean && !map.has(clean)) {
        map.set(clean, { total: 0, active: 0, totalRevenue: 0, prices: [] })
      }
    })

    // 2. Aggregate services into categories
    services.forEach((s) => {
      const cat = s.category?.trim() || "Uncategorized"
      const entry = map.get(cat) || { total: 0, active: 0, totalRevenue: 0, prices: [] }
      const price = Number(s.price) || 0
      entry.total += 1
      if (s.is_active) {
        entry.active += 1
      }
      entry.totalRevenue += price
      entry.prices.push(price)
      map.set(cat, entry)
    })

    // 3. Format and auto-arrange: most services first, then alphabetically
    return Array.from(map.entries())
      .filter(([_, data]) => data.total > 0 || categories.length <= 8)
      .map(([name, data]) => {
        const avgPrice = data.total > 0 ? data.totalRevenue / data.total : 0
        const minPrice = data.prices.length > 0 ? Math.min(...data.prices) : 0
        const maxPrice = data.prices.length > 0 ? Math.max(...data.prices) : 0
        const { icon, color } = getSmartIcon(name)

        return {
          id: name,
          name,
          totalServices: data.total,
          activeServices: data.active,
          avgPrice,
          minPrice,
          maxPrice,
          icon,
          color,
        }
      })
      .sort((a, b) => b.totalServices - a.totalServices || a.name.localeCompare(b.name))
  }, [services, categories])

  const filteredServices = services.filter((service) => {
    const matchesSearch = service.name.toLowerCase().includes(searchTerm.toLowerCase())
    const matchesCategory =
      selectedCategory === "all" ||
      (service.category || "").trim().toLowerCase() === selectedCategory.trim().toLowerCase()
    return matchesSearch && matchesCategory
  })

  if (loading) {
    return (
      <div className="content-wrapper">
        <PageHeader title="Services" subtitle="Manage your salon services and pricing" />
        <div className="p-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
            {[...Array(4)].map((_, i) => (
              <Card key={i} className="animate-pulse">
                <CardHeader className="pb-2">
                  <div className="h-4 bg-gray-200 rounded w-3/4"></div>
                </CardHeader>
                <CardContent>
                  <div className="h-8 bg-gray-200 rounded w-1/2 mb-2"></div>
                  <div className="h-3 bg-gray-200 rounded w-full"></div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Services</h1>
          <p className="text-sm text-muted-foreground">Manage your salon service catalog, categories &amp; pricing</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={refreshing}
            className="gap-1.5"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button onClick={() => setShowBulkUpload(true)} variant="outline" size="sm" className="gap-1.5">
            <Upload className="h-4 w-4" />
            Bulk Upload
          </Button>
          <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
            <DialogTrigger asChild>
              <Button size="sm" className="gap-1.5">
                <Plus className="h-4 w-4" />
                Add Service
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-lg p-0 gap-0 overflow-hidden">
              <DialogHeader className="px-6 py-4 border-b bg-slate-50/70">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                    <Scissors className="h-4 w-4" />
                  </div>
                  <div>
                    <DialogTitle className="text-base font-semibold">
                      {editingService ? "Edit Service" : "Add New Service"}
                    </DialogTitle>
                    <DialogDescription className="text-xs mt-0.5">
                      {editingService ? "Update service details, pricing & duration" : "Add a new service to your salon catalog"}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="p-6 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="name" className="text-xs font-semibold text-slate-700">
                      Service Name *
                    </Label>
                    <Input
                      id="name"
                      placeholder="e.g. Haircut & Styling"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className="h-9"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="category" className="text-xs font-semibold text-slate-700">
                      Category *
                    </Label>
                    <Select
                      value={formData.category}
                      onValueChange={(value) => setFormData({ ...formData, category: value })}
                    >
                      <SelectTrigger id="category" className="w-full h-9">
                        <SelectValue placeholder="Select category" />
                      </SelectTrigger>
                      <SelectContent>
                        {dynamicCategories.map((cat) => (
                          <SelectItem key={cat.id} value={cat.id}>
                            {cat.name} ({cat.totalServices})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="code" className="text-xs font-semibold text-slate-700">
                      Service Code
                    </Label>
                    <Input
                      id="code"
                      placeholder="Auto-generated if empty"
                      value={formData.code}
                      onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                      className="h-9"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="price" className="text-xs font-semibold text-slate-700">
                      Price (₹) *
                    </Label>
                    <Input
                      id="price"
                      type="number"
                      placeholder="0"
                      value={formData.price}
                      onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                      className="h-9"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="duration" className="text-xs font-semibold text-slate-700">
                      Duration (min) *
                    </Label>
                    <Input
                      id="duration"
                      type="number"
                      placeholder="60"
                      value={formData.duration}
                      onChange={(e) => setFormData({ ...formData, duration: e.target.value })}
                      className="h-9"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="image_url" className="text-xs font-semibold text-slate-700">
                    Image URL (Optional)
                  </Label>
                  <Input
                    id="image_url"
                    placeholder="https://example.com/image.jpg"
                    value={formData.image_url}
                    onChange={(e) => setFormData({ ...formData, image_url: e.target.value })}
                    className="h-9"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="description" className="text-xs font-semibold text-slate-700">
                    Description
                  </Label>
                  <Textarea
                    id="description"
                    placeholder="Brief description of what's included in this service..."
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    rows={2}
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg border bg-slate-50/60 px-3.5 py-2.5">
                  <div>
                    <Label htmlFor="active" className="text-xs font-semibold text-slate-800 cursor-pointer">
                      Active Service
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      Available for bookings &amp; POS billing
                    </p>
                  </div>
                  <Switch
                    id="active"
                    checked={formData.isActive}
                    onCheckedChange={(checked) => setFormData({ ...formData, isActive: checked })}
                  />
                </div>
              </div>

              <div className="px-6 py-3.5 border-t bg-slate-50/50 flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setIsAddDialogOpen(false)
                    resetForm()
                  }}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={editingService ? handleUpdateService : handleAddService}
                >
                  {editingService ? "Update Service" : "Add Service"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Bulk Upload Modal */}
      <BulkUploadModal
        isOpen={showBulkUpload}
        onClose={() => setShowBulkUpload(false)}
        title="Bulk Upload Services"
        description="Upload multiple services at once using a CSV file. Download the sample template to get started."
        sampleHeaders={serviceTemplate.headers}
        onUpload={handleBulkUpload}
        entityType="services"
      />

      {/* 4 Compact KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Services</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">{stats.total}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">{stats.active} active</p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
              <Scissors className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Categories</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">{stats.categories}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Service types</p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
              <TrendingUp className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Average Price</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">{formatCurrency(stats.avgPrice)}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Per service</p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <IndianRupee className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Catalog Status</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">{refreshing ? "Updating" : "Live"}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Real-time sync</p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Activity className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Category Filter Strip + Services Table Card */}
      <Card className="py-0 gap-0 shadow-sm">
        <CardContent className="p-4 sm:p-5 space-y-4">
          {/* Search & Category Select */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground w-4 h-4" />
                <Input
                  placeholder="Search services by name, code, or description..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 h-9"
                />
              </div>
              <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                <SelectTrigger className="w-full sm:w-52 h-9">
                  <SelectValue placeholder="Filter by category" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories ({services.length})</SelectItem>
                  {dynamicCategories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {cat.name} ({cat.totalServices})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <span className="text-xs text-muted-foreground shrink-0">
              {filteredServices.length} {filteredServices.length === 1 ? "service" : "services"}
            </span>
          </div>

          {/* Horizontal Category Pills */}
          {dynamicCategories.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <Button
                variant={selectedCategory === "all" ? "default" : "outline"}
                size="sm"
                className="h-7 px-3 text-xs rounded-full shrink-0"
                onClick={() => setSelectedCategory("all")}
              >
                All ({services.length})
              </Button>
              {dynamicCategories.map((category) => {
                const isSelected = selectedCategory.trim().toLowerCase() === category.id.trim().toLowerCase()
                return (
                  <Button
                    key={category.id}
                    variant={isSelected ? "default" : "outline"}
                    size="sm"
                    className="h-7 px-3 text-xs rounded-full shrink-0"
                    onClick={() => setSelectedCategory(isSelected ? "all" : category.id)}
                    title={`Avg: ${formatCurrency(category.avgPrice)}`}
                  >
                    {category.name} ({category.totalServices})
                  </Button>
                )
              })}
            </div>
          )}

          {/* Services List */}
          {filteredServices.length > 0 ? (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block rounded-lg border overflow-hidden bg-white">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 border-b text-xs text-muted-foreground">
                    <tr>
                      <th className="text-left font-medium px-4 py-2.5">Service</th>
                      <th className="text-left font-medium px-4 py-2.5">Category &amp; Code</th>
                      <th className="text-left font-medium px-4 py-2.5">Duration</th>
                      <th className="text-left font-medium px-4 py-2.5">Status</th>
                      <th className="text-right font-medium px-4 py-2.5">Price</th>
                      <th className="text-right font-medium px-4 py-2.5">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredServices.map((service) => {
                      const smart = getSmartIcon(service.name)
                      const SmartIcon = smart.icon
                      return (
                        <tr key={service.id} className="hover:bg-muted/30 transition-colors">
                          <td className="px-4 py-3 max-w-[300px]">
                            <div className="flex items-center gap-3">
                              {service.image_url ? (
                                <div className="h-9 w-9 overflow-hidden rounded-lg bg-gray-100 shrink-0">
                                  <img src={service.image_url} alt={service.name} className="h-full w-full object-cover" />
                                </div>
                              ) : (
                                <div className={`h-9 w-9 rounded-lg ${smart.color} flex items-center justify-center shrink-0`}>
                                  <SmartIcon className="h-4 w-4 text-white" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="font-medium text-foreground truncate">{service.name}</div>
                                {service.description && (
                                  <div className="text-xs text-muted-foreground truncate" title={service.description}>
                                    {service.description}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="secondary" className="text-xs font-normal">
                              {service.category || "General"}
                            </Badge>
                            {service.code && (
                              <div className="text-[11px] text-muted-foreground font-mono mt-0.5">{service.code}</div>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5" />
                              {service.duration_minutes} min
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={service.is_active ? "default" : "secondary"} className="text-xs">
                              {service.is_active ? "Active" : "Inactive"}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-emerald-600 tabular-nums whitespace-nowrap">
                            {formatCurrency(service.price)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0"
                                onClick={() => handleEditService(service)}
                                title="Edit service"
                              >
                                <Edit className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                                onClick={() => handleDeleteService(service.id)}
                                title="Delete service"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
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
                {filteredServices.map((service) => (
                  <div key={service.id} className="p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-sm truncate">{service.name}</div>
                      <div className="text-xs text-muted-foreground truncate">
                        {service.category || "General"} • {service.duration_minutes} min
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-semibold text-sm text-emerald-600 tabular-nums">
                        {formatCurrency(service.price)}
                      </span>
                      <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => handleEditService(service)}>
                        <Edit className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                        onClick={() => handleDeleteService(service.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="text-center py-10 border rounded-lg">
              <p className="text-sm text-muted-foreground">No services found matching your criteria.</p>
              <Button size="sm" className="mt-3 gap-1.5" onClick={() => setIsAddDialogOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Your First Service
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Service Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pb-4">
        <Card className="py-0 gap-0 shadow-sm">
          <CardHeader className="px-5 py-3.5 border-b">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-muted-foreground" />
              Services by Category
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 space-y-3">
            {categories.map((category) => {
              const categoryServices = services.filter((s) => s.category === category)
              const percentage = services.length > 0 ? (categoryServices.length / services.length) * 100 : 0

              return (
                <div key={category} className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium">{category}</span>
                    <span className="text-muted-foreground tabular-nums">{categoryServices.length} services</span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-1.5">
                    <div
                      className="bg-slate-800 h-1.5 rounded-full transition-all duration-300"
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 shadow-sm">
          <CardHeader className="px-5 py-3.5 border-b">
            <CardTitle className="text-base font-semibold">Price Distribution</CardTitle>
          </CardHeader>
          <CardContent className="p-5 space-y-3">
            {[
              { range: "Under ₹500", min: 0, max: 500 },
              { range: "₹500 - ₹1000", min: 500, max: 1000 },
              { range: "₹1000 - ₹2000", min: 1000, max: 2000 },
              { range: "Above ₹2000", min: 2000, max: Number.POSITIVE_INFINITY },
            ].map((priceRange) => {
              const rangeServices = services.filter((s) => s.price >= priceRange.min && s.price < priceRange.max)
              const percentage = services.length > 0 ? (rangeServices.length / services.length) * 100 : 0

              return (
                <div key={priceRange.range} className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium">{priceRange.range}</span>
                    <span className="text-muted-foreground tabular-nums">{rangeServices.length} services</span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-1.5">
                    <div
                      className="bg-slate-800 h-1.5 rounded-full transition-all duration-300"
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
