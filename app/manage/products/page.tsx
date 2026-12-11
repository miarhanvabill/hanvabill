"use client"

import type React from "react"
import { useState, useEffect, useMemo } from "react"
import Link from "next/link"
import { formatCurrency } from "@/lib/currency"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { PageLoader } from "@/components/ui/page-loader"
import {
  Plus,
  Search,
  Edit,
  Trash2,
  Package,
  AlertTriangle,
  TrendingUp,
  ArrowLeft,
  Download,
  PackageX,
  Minus,
} from "lucide-react"
import { toast } from "@/components/ui/use-toast"
import { getProducts, createProduct, updateProduct, deleteProduct, getCategories } from "@/app/actions/products"

interface Product {
  id: number
  name: string
  description: string
  category_id: number
  category_name: string
  price: number
  cost: number
  stock_quantity: number
  min_stock_level: number
  barcode: string
  image_url?: string
  is_active: boolean
  created_at: string
}

interface Category {
  id: number
  name: string
}

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedCategory, setSelectedCategory] = useState<string>("all")
  const [stockFilter, setStockFilter] = useState<"all" | "in_stock" | "low_stock" | "out_of_stock">("all")
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [adjustingId, setAdjustingId] = useState<number | null>(null)

  const [formData, setFormData] = useState({
    name: "",
    description: "",
    image_url: "",
    category_id: "",
    price: "",
    cost: "",
    stock_quantity: "",
    min_stock_level: "5",
    barcode: "",
    is_active: true,
  })

  useEffect(() => {
    loadData()
  }, [])

  const loadData = async () => {
    try {
      const [productsData, categoriesData] = await Promise.all([getProducts(), getCategories()])
      setProducts(productsData)
      setCategories(categoriesData)
    } catch {
      toast({
        title: "Error",
        description: "Failed to load products",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const parsedCatId = formData.category_id ? Number.parseInt(formData.category_id) : null
      const payload = {
        ...formData,
        price: Number.parseFloat(formData.price) || 0,
        cost: Number.parseFloat(formData.cost) || 0,
        stock_quantity: Number.parseInt(formData.stock_quantity) || 0,
        min_stock_level: Number.parseInt(formData.min_stock_level) || 5,
        category_id: parsedCatId,
      }

      if (editingProduct) {
        const res = await updateProduct(editingProduct.id, payload)
        if (res && res.success === false) {
          toast({ title: "Error", description: res.error || "Failed to update product", variant: "destructive" })
          return
        }
        toast({ title: "Success", description: "Product updated successfully" })
      } else {
        const res = await createProduct(payload)
        if (res && res.success === false) {
          toast({ title: "Error", description: res.error || "Failed to create product", variant: "destructive" })
          return
        }
        toast({ title: "Success", description: "Product created successfully" })
      }

      setIsDialogOpen(false)
      resetForm()
      loadData()
    } catch (error: any) {
      toast({ title: "Error", description: error?.message || "Failed to save product", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  const handleQuickStockAdjust = async (product: Product, delta: number) => {
    const nextQty = Math.max(0, (Number(product.stock_quantity) || 0) + delta)
    if (nextQty === product.stock_quantity) return
    setAdjustingId(product.id)
    try {
      const res = await updateProduct(product.id, {
        name: product.name,
        description: product.description || "",
        category_id: product.category_id ?? null,
        price: Number(product.price) || 0,
        cost: Number(product.cost) || 0,
        stock_quantity: nextQty,
        min_stock_level: Number(product.min_stock_level) || 5,
        barcode: product.barcode || "",
        image_url: product.image_url || "",
        is_active: product.is_active ?? true,
      })
      if (res && res.success === false) {
        toast({ title: "Error", description: res.error || "Failed to update stock", variant: "destructive" })
        return
      }
      setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, stock_quantity: nextQty } : p)))
    } catch {
      toast({ title: "Error", description: "Failed to adjust stock", variant: "destructive" })
    } finally {
      setAdjustingId(null)
    }
  }

  const handleToggleActive = async (product: Product) => {
    const nextActive = !product.is_active
    try {
      const res = await updateProduct(product.id, {
        name: product.name,
        description: product.description || "",
        category_id: product.category_id ?? null,
        price: Number(product.price) || 0,
        cost: Number(product.cost) || 0,
        stock_quantity: Number(product.stock_quantity) || 0,
        min_stock_level: Number(product.min_stock_level) || 5,
        barcode: product.barcode || "",
        image_url: product.image_url || "",
        is_active: nextActive,
      })
      if (res && res.success === false) {
        toast({ title: "Error", description: res.error || "Failed to update status", variant: "destructive" })
        return
      }
      setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, is_active: nextActive } : p)))
      toast({ title: "Updated", description: `${product.name} marked as ${nextActive ? "Active" : "Inactive"}` })
    } catch {
      toast({ title: "Error", description: "Failed to update product status", variant: "destructive" })
    }
  }

  const handleEdit = (product: Product) => {
    setEditingProduct(product)
    setFormData({
      name: product.name,
      description: product.description || "",
      category_id: product.category_id != null ? product.category_id.toString() : "",
      price: (product.price ?? 0).toString(),
      cost: (product.cost ?? 0).toString(),
      stock_quantity: (product.stock_quantity ?? 0).toString(),
      min_stock_level: (product.min_stock_level ?? 5).toString(),
      barcode: product.barcode || "",
      image_url: product.image_url || "",
      is_active: product.is_active ?? true,
    })
    setIsDialogOpen(true)
  }

  const handleDelete = async (id: number) => {
    if (confirm("Are you sure you want to delete this product?")) {
      try {
        await deleteProduct(id)
        toast({ title: "Success", description: "Product deleted successfully" })
        loadData()
      } catch {
        toast({ title: "Error", description: "Failed to delete product", variant: "destructive" })
      }
    }
  }

  const resetForm = () => {
    setFormData({
      name: "",
      description: "",
      image_url: "",
      category_id: "",
      price: "",
      cost: "",
      stock_quantity: "",
      min_stock_level: "5",
      barcode: "",
      is_active: true,
    })
    setEditingProduct(null)
  }

  const filteredProducts = useMemo(() => {
    return products.filter((product) => {
      const q = searchTerm.toLowerCase()
      const matchesSearch =
        !q ||
        (product.name || "").toLowerCase().includes(q) ||
        (product.barcode ? product.barcode.toLowerCase().includes(q) : false) ||
        (product.category_name || "").toLowerCase().includes(q) ||
        (product.description || "").toLowerCase().includes(q)

      const matchesCategory =
        selectedCategory === "all" ||
        (product.category_id != null && product.category_id.toString() === selectedCategory)

      const qty = Number(product.stock_quantity) || 0
      const min = Number(product.min_stock_level) || 0
      const matchesStock =
        stockFilter === "all" ||
        (stockFilter === "out_of_stock" && qty <= 0) ||
        (stockFilter === "low_stock" && qty > 0 && qty <= min) ||
        (stockFilter === "in_stock" && qty > min)

      return matchesSearch && matchesCategory && matchesStock
    })
  }, [products, searchTerm, selectedCategory, stockFilter])

  const exportCsv = () => {
    const headers = ["Name", "Barcode", "Category", "Selling Price", "Cost Price", "Stock", "Min Stock", "Status"]
    const rows = filteredProducts.map((p) => [
      `"${(p.name || "").replace(/"/g, '""')}"`,
      `"${p.barcode || ""}"`,
      `"${(p.category_name || "").replace(/"/g, '""')}"`,
      Number(p.price) || 0,
      Number(p.cost) || 0,
      Number(p.stock_quantity) || 0,
      Number(p.min_stock_level) || 0,
      p.is_active ? "Active" : "Inactive",
    ])
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n")
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `products-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const totalProducts = products.length
  const outOfStockCount = products.filter((p) => (Number(p.stock_quantity) || 0) <= 0).length
  const lowStockCount = products.filter((p) => (Number(p.stock_quantity) || 0) <= (Number(p.min_stock_level) || 0)).length
  const totalValue = products.reduce((sum, p) => {
    const price = Number(p.price) || 0
    const quantity = Number(p.stock_quantity) || 0
    return sum + price * quantity
  }, 0)

  const formPrice = Number.parseFloat(formData.price) || 0
  const formCost = Number.parseFloat(formData.cost) || 0
  const marginPct = formPrice > 0 && formCost > 0 ? Math.round(((formPrice - formCost) / formPrice) * 100) : null

  if (loading) {
    return <PageLoader fullScreen label="Loading products catalog..." />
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
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Products</h1>
            <p className="text-sm text-muted-foreground">Manage your retail catalog, pricing, and stock levels</p>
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
              setIsDialogOpen(true)
            }}
          >
            <Plus className="h-4 w-4" />
            Add Product
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Products</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">{totalProducts}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
              <Package className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Low Stock Items</p>
              <p className="text-2xl font-bold tracking-tight text-amber-600 mt-0.5">{lowStockCount}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Out of Stock</p>
              <p className="text-2xl font-bold tracking-tight text-rose-600 mt-0.5">{outOfStockCount}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <PackageX className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Inventory Value</p>
              <p className="text-2xl font-bold tracking-tight text-emerald-600 mt-0.5">
                {formatCurrency(Math.round(totalValue))}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <TrendingUp className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Product Catalog Table */}
      <Card className="py-0 gap-0 shadow-sm">
        <div className="px-5 py-4 border-b flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: "all", label: `All (${products.length})` },
                { key: "in_stock", label: "In Stock" },
                { key: "low_stock", label: "Low Stock" },
                { key: "out_of_stock", label: `Out of Stock (${outOfStockCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStockFilter(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  stockFilter === tab.key
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search name, barcode, category..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 h-9"
              />
            </div>
            <Select value={selectedCategory} onValueChange={setSelectedCategory}>
              <SelectTrigger className="w-full sm:w-44 h-9">
                <SelectValue placeholder="All Categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {categories.map((category) => (
                  <SelectItem key={category.id} value={category.id.toString()}>
                    {category.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <CardContent className="p-0">
          {filteredProducts.length === 0 ? (
            <div className="text-center py-12 px-4">
              <Package className="h-10 w-10 text-muted-foreground/50 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-700">No products found</p>
              <p className="text-xs text-muted-foreground mt-1">
                {products.length === 0
                  ? "Add your first product to start tracking inventory."
                  : "Try adjusting your search or stock filter."}
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-slate-50/70">
                      <TableHead>Product</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Price & Cost</TableHead>
                      <TableHead>Stock</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredProducts.map((product) => {
                      const qty = Number(product.stock_quantity) || 0
                      const min = Number(product.min_stock_level) || 0
                      const price = Number(product.price) || 0
                      const cost = Number(product.cost) || 0
                      const isOut = qty <= 0
                      const isLow = qty > 0 && qty <= min

                      return (
                        <TableRow key={product.id}>
                          <TableCell>
                            <div className="flex items-center gap-3">
                              {product.image_url ? (
                                <img
                                  src={product.image_url}
                                  alt={product.name}
                                  className="h-9 w-9 rounded-lg object-cover border shrink-0"
                                />
                              ) : (
                                <div className="h-9 w-9 rounded-lg bg-slate-100 flex items-center justify-center border shrink-0">
                                  <Package className="h-4 w-4 text-slate-500" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="font-medium text-slate-900 truncate">{product.name}</div>
                                <div className="text-xs text-muted-foreground font-mono">
                                  {product.barcode || "No barcode"}
                                </div>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="font-normal">
                              {product.category_name || "Uncategorized"}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="font-medium text-slate-900">{formatCurrency(price)}</div>
                            {cost > 0 && (
                              <div className="text-xs text-muted-foreground">Cost: {formatCurrency(cost)}</div>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <div className="inline-flex items-center rounded-md border bg-white">
                                <button
                                  type="button"
                                  disabled={adjustingId === product.id || qty <= 0}
                                  onClick={() => handleQuickStockAdjust(product, -1)}
                                  className="px-1.5 py-1 text-slate-500 hover:text-slate-900 disabled:opacity-40"
                                  title="Decrease stock"
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <span className="px-2 text-xs font-semibold tabular-nums">{qty}</span>
                                <button
                                  type="button"
                                  disabled={adjustingId === product.id}
                                  onClick={() => handleQuickStockAdjust(product, 1)}
                                  className="px-1.5 py-1 text-slate-500 hover:text-slate-900 disabled:opacity-40"
                                  title="Increase stock"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                              {isOut ? (
                                <Badge variant="destructive" className="text-[10px]">
                                  Out of Stock
                                </Badge>
                              ) : isLow ? (
                                <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 text-[10px] border-0">
                                  Low Stock
                                </Badge>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell>
                            <button
                              type="button"
                              onClick={() => handleToggleActive(product)}
                              title="Click to toggle status"
                              className="cursor-pointer"
                            >
                              <Badge variant={product.is_active ? "default" : "secondary"}>
                                {product.is_active ? "Active" : "Inactive"}
                              </Badge>
                            </button>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={() => handleEdit(product)}>
                                <Edit className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8 w-8 p-0 text-rose-600 hover:text-rose-700"
                                onClick={() => handleDelete(product.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile Compact List */}
              <div className="md:hidden divide-y">
                {filteredProducts.map((product) => {
                  const qty = Number(product.stock_quantity) || 0
                  const min = Number(product.min_stock_level) || 0
                  return (
                    <div key={product.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-medium text-sm text-slate-900 truncate">{product.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {product.category_name || "Uncategorized"} • {product.barcode || "No barcode"}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-semibold text-sm">{formatCurrency(Number(product.price) || 0)}</div>
                          <Badge variant={qty <= min ? "destructive" : "secondary"} className="text-[10px] mt-0.5">
                            Stock: {qty}
                          </Badge>
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <Badge variant={product.is_active ? "default" : "secondary"} className="text-[10px]">
                          {product.is_active ? "Active" : "Inactive"}
                        </Badge>
                        <div className="flex items-center gap-1.5">
                          <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => handleEdit(product)}>
                            Edit
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-xs text-rose-600"
                            onClick={() => handleDelete(product.id)}
                          >
                            Delete
                          </Button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Add / Edit Product Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="sm:max-w-xl p-0 gap-0 overflow-hidden">
          <DialogHeader className="px-6 py-4 border-b bg-slate-50/70">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                <Package className="h-4 w-4" />
              </div>
              <div>
                <DialogTitle className="text-base font-semibold">
                  {editingProduct ? "Edit Product" : "Add New Product"}
                </DialogTitle>
                <DialogDescription className="text-xs mt-0.5">
                  {editingProduct
                    ? "Update product pricing, stock levels, and catalog details"
                    : "Create a new retail or consumption product"}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="name" className="text-xs font-semibold text-slate-700">
                  Product Name *
                </Label>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. Argan Hair Serum"
                  className="h-9"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="category" className="text-xs font-semibold text-slate-700">
                  Category
                </Label>
                <Select
                  value={formData.category_id}
                  onValueChange={(value) => setFormData({ ...formData, category_id: value })}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((category) => (
                      <SelectItem key={category.id} value={category.id.toString()}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="price" className="text-xs font-semibold text-slate-700">
                    Selling Price *
                  </Label>
                  {marginPct !== null && (
                    <span className="text-[11px] font-medium text-emerald-600">{marginPct}% margin</span>
                  )}
                </div>
                <Input
                  id="price"
                  type="number"
                  step="0.01"
                  value={formData.price}
                  onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                  className="h-9"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cost" className="text-xs font-semibold text-slate-700">
                  Cost Price *
                </Label>
                <Input
                  id="cost"
                  type="number"
                  step="0.01"
                  value={formData.cost}
                  onChange={(e) => setFormData({ ...formData, cost: e.target.value })}
                  className="h-9"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="stock" className="text-xs font-semibold text-slate-700">
                  Stock Quantity *
                </Label>
                <Input
                  id="stock"
                  type="number"
                  value={formData.stock_quantity}
                  onChange={(e) => setFormData({ ...formData, stock_quantity: e.target.value })}
                  className="h-9"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="minStock" className="text-xs font-semibold text-slate-700">
                  Min Stock Alert *
                </Label>
                <Input
                  id="minStock"
                  type="number"
                  value={formData.min_stock_level}
                  onChange={(e) => setFormData({ ...formData, min_stock_level: e.target.value })}
                  className="h-9"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="barcode" className="text-xs font-semibold text-slate-700">
                  Barcode / SKU
                </Label>
                <Input
                  id="barcode"
                  value={formData.barcode}
                  onChange={(e) => setFormData({ ...formData, barcode: e.target.value })}
                  placeholder="Optional"
                  className="h-9 font-mono text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="image_url" className="text-xs font-semibold text-slate-700">
                Image URL
              </Label>
              <Input
                id="image_url"
                value={formData.image_url}
                onChange={(e) => setFormData({ ...formData, image_url: e.target.value })}
                placeholder="https://example.com/product.jpg"
                className="h-9"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="description" className="text-xs font-semibold text-slate-700">
                Description
              </Label>
              <Textarea
                id="description"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                rows={2}
                placeholder="Brief product notes..."
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border px-3.5 py-2.5 bg-slate-50/50">
              <div>
                <Label htmlFor="is_active" className="text-xs font-semibold text-slate-800 cursor-pointer">
                  Active Product
                </Label>
                <p className="text-[11px] text-muted-foreground">Available for billing and inventory tracking</p>
              </div>
              <Switch
                id="is_active"
                checked={formData.is_active}
                onCheckedChange={(checked) => setFormData({ ...formData, is_active: checked })}
              />
            </div>

            <DialogFooter className="pt-3 border-t gap-2 sm:gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={saving}>
                {saving ? "Saving..." : editingProduct ? "Update Product" : "Create Product"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
