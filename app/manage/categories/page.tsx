"use client"

import type React from "react"
import { useState, useEffect, useMemo } from "react"
import Link from "next/link"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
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
  FolderOpen,
  Package,
  ArrowLeft,
  Download,
  Layers,
  CheckCircle2,
} from "lucide-react"
import { toast } from "@/components/ui/use-toast"
import { getCategories, createCategory, updateCategory, deleteCategory } from "@/app/actions/categories"

interface Category {
  id: number
  name: string
  description: string | null
  parent_id: number | null
  parent_name: string | null
  is_active: boolean
  product_count: number
  created_at: string
  updated_at: string
}

export default function CategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([])
  const [searchTerm, setSearchTerm] = useState("")
  const [filterMode, setFilterMode] = useState<"all" | "root" | "sub" | "active" | "inactive">("all")
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [editingCategory, setEditingCategory] = useState<Category | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [formData, setFormData] = useState({
    name: "",
    description: "",
    parent_id: "",
    is_active: true,
  })

  useEffect(() => {
    loadCategories()
  }, [])

  const loadCategories = async () => {
    try {
      setLoading(true)
      setError(null)
      const data = await getCategories()
      if (Array.isArray(data)) {
        setCategories(data)
      } else {
        setCategories([])
        setError("Invalid data format received")
      }
    } catch (err) {
      setError("Failed to load categories: " + (err instanceof Error ? err.message : String(err)))
      setCategories([])
      toast({
        title: "Error",
        description: "Failed to load categories",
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
      const payload = {
        ...formData,
        parent_id: formData.parent_id ? Number.parseInt(formData.parent_id) : null,
      }
      if (editingCategory) {
        await updateCategory(editingCategory.id, payload)
        toast({ title: "Success", description: "Category updated successfully" })
      } else {
        await createCategory(payload)
        toast({ title: "Success", description: "Category created successfully" })
      }
      setIsDialogOpen(false)
      resetForm()
      loadCategories()
    } catch {
      toast({ title: "Error", description: "Failed to save category", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  const handleToggleActive = async (category: Category) => {
    const nextActive = !category.is_active
    try {
      await updateCategory(category.id, {
        name: category.name,
        description: category.description || "",
        parent_id: category.parent_id ?? null,
        is_active: nextActive,
      })
      setCategories((prev) => prev.map((c) => (c.id === category.id ? { ...c, is_active: nextActive } : c)))
      toast({ title: "Updated", description: `${category.name} marked as ${nextActive ? "Active" : "Inactive"}` })
    } catch {
      toast({ title: "Error", description: "Failed to update category status", variant: "destructive" })
    }
  }

  const handleEdit = (category: Category) => {
    setEditingCategory(category)
    setFormData({
      name: category.name,
      description: category.description || "",
      parent_id: category.parent_id?.toString() || "",
      is_active: category.is_active,
    })
    setIsDialogOpen(true)
  }

  const handleDelete = async (id: number) => {
    if (confirm("Are you sure you want to delete this category?")) {
      try {
        const result = await deleteCategory(id)
        if (result.success) {
          toast({ title: "Success", description: result.message })
          loadCategories()
        } else {
          toast({ title: "Error", description: result.message, variant: "destructive" })
        }
      } catch {
        toast({ title: "Error", description: "Failed to delete category", variant: "destructive" })
      }
    }
  }

  const resetForm = () => {
    setFormData({
      name: "",
      description: "",
      parent_id: "",
      is_active: true,
    })
    setEditingCategory(null)
  }

  const filteredCategories = useMemo(() => {
    return categories.filter((category) => {
      const q = searchTerm.toLowerCase()
      const matchesSearch =
        !q ||
        category.name.toLowerCase().includes(q) ||
        (category.description || "").toLowerCase().includes(q) ||
        (category.parent_name || "").toLowerCase().includes(q)

      const matchesFilter =
        filterMode === "all" ||
        (filterMode === "root" && !category.parent_id) ||
        (filterMode === "sub" && Boolean(category.parent_id)) ||
        (filterMode === "active" && category.is_active) ||
        (filterMode === "inactive" && !category.is_active)

      return matchesSearch && matchesFilter
    })
  }, [categories, searchTerm, filterMode])

  const exportCsv = () => {
    const headers = ["ID", "Name", "Parent", "Products", "Status", "Description"]
    const rows = filteredCategories.map((c) => [
      c.id,
      `"${(c.name || "").replace(/"/g, '""')}"`,
      `"${(c.parent_name || "Root").replace(/"/g, '""')}"`,
      c.product_count || 0,
      c.is_active ? "Active" : "Inactive",
      `"${(c.description || "").replace(/"/g, '""')}"`,
    ])
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n")
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `categories-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const totalCategories = categories.length
  const activeCategories = categories.filter((c) => c.is_active).length
  const subCategories = categories.filter((c) => Boolean(c.parent_id)).length
  const totalProducts = categories.reduce((sum, c) => sum + (c.product_count || 0), 0)

  if (loading) {
    return <PageLoader fullScreen label="Loading categories..." />
  }

  if (error) {
    return (
      <div className="max-w-7xl mx-auto flex flex-col items-center justify-center h-64 space-y-4">
        <div className="text-sm font-medium text-rose-600">{error}</div>
        <Button onClick={loadCategories}>Retry</Button>
      </div>
    )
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
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Categories</h1>
            <p className="text-sm text-muted-foreground">Organize your product catalog with parent & sub-categories</p>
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
            Add Category
          </Button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Categories</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">{totalCategories}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
              <FolderOpen className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Active Categories</p>
              <p className="text-2xl font-bold tracking-tight text-emerald-600 mt-0.5">{activeCategories}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Subcategories</p>
              <p className="text-2xl font-bold tracking-tight text-purple-600 mt-0.5">{subCategories}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
              <Layers className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Linked Products</p>
              <p className="text-2xl font-bold tracking-tight text-blue-600 mt-0.5">{totalProducts}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Package className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Categories Table */}
      <Card className="py-0 gap-0 shadow-sm">
        <div className="px-5 py-4 border-b flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: "all", label: `All (${categories.length})` },
                { key: "root", label: "Root Only" },
                { key: "sub", label: `Subcategories (${subCategories})` },
                { key: "active", label: "Active" },
                { key: "inactive", label: "Inactive" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilterMode(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  filterMode === tab.key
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
              placeholder="Search categories or parent..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 h-9"
            />
          </div>
        </div>

        <CardContent className="p-0">
          {filteredCategories.length === 0 ? (
            <div className="text-center py-12 px-4">
              <FolderOpen className="h-10 w-10 text-muted-foreground/50 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-700">No categories found</p>
              <p className="text-xs text-muted-foreground mt-1">
                {categories.length === 0
                  ? "Create your first product category to organize inventory."
                  : "No categories match your current filter."}
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-slate-50/70">
                      <TableHead className="w-16">ID</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Parent</TableHead>
                      <TableHead>Products</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredCategories.map((category) => (
                      <TableRow key={category.id}>
                        <TableCell className="font-mono text-xs text-muted-foreground">#{category.id}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2.5">
                            <div className="h-8 w-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                              <FolderOpen className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="font-medium text-slate-900">{category.name}</div>
                              <div className="text-xs text-muted-foreground">
                                {category.description || "No description"}
                              </div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          {category.parent_name ? (
                            <Badge variant="outline" className="font-normal">
                              {category.parent_name}
                            </Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">Root</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="font-mono text-xs">
                            {category.product_count || 0} items
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(category)}
                            title="Click to toggle status"
                            className="cursor-pointer"
                          >
                            <Badge variant={category.is_active ? "default" : "secondary"}>
                              {category.is_active ? "Active" : "Inactive"}
                            </Badge>
                          </button>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 w-8 p-0"
                              onClick={() => handleEdit(category)}
                            >
                              <Edit className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 w-8 p-0 text-rose-600 hover:text-rose-700"
                              onClick={() => handleDelete(category.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile Compact List */}
              <div className="md:hidden divide-y">
                {filteredCategories.map((category) => (
                  <div key={category.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-medium text-sm text-slate-900">{category.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {category.parent_name ? `Parent: ${category.parent_name}` : "Root Category"} •{" "}
                          {category.product_count || 0} items
                        </div>
                      </div>
                      <Badge variant={category.is_active ? "default" : "secondary"} className="text-[10px]">
                        {category.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-end gap-1.5 pt-1">
                      <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => handleEdit(category)}>
                        Edit
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-xs text-rose-600"
                        onClick={() => handleDelete(category.id)}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Add / Edit Category Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="sm:max-w-md p-0 gap-0 overflow-hidden">
          <DialogHeader className="px-6 py-4 border-b bg-slate-50/70">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                <FolderOpen className="h-4 w-4" />
              </div>
              <div>
                <DialogTitle className="text-base font-semibold">
                  {editingCategory ? "Edit Category" : "Add New Category"}
                </DialogTitle>
                <DialogDescription className="text-xs mt-0.5">
                  {editingCategory ? "Update category details and hierarchy" : "Create a new product category"}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="name" className="text-xs font-semibold text-slate-700">
                Category Name *
              </Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g. Body Wash"
                className="h-9"
                required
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
                placeholder="Brief description of products in this category..."
                rows={3}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="parent" className="text-xs font-semibold text-slate-700">
                Parent Category (Optional)
              </Label>
              <select
                id="parent"
                value={formData.parent_id}
                onChange={(e) => setFormData({ ...formData, parent_id: e.target.value })}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="">No Parent (Root Category)</option>
                {categories
                  .filter((c) => c.id !== editingCategory?.id)
                  .map((category) => (
                    <option key={category.id} value={category.id.toString()}>
                      {category.name}
                    </option>
                  ))}
              </select>
            </div>
            <div className="flex items-center justify-between rounded-lg border px-3.5 py-2.5 bg-slate-50/50">
              <div>
                <Label htmlFor="cat_active" className="text-xs font-semibold text-slate-800 cursor-pointer">
                  Active Category
                </Label>
                <p className="text-[11px] text-muted-foreground">Visible when assigning products</p>
              </div>
              <Switch
                id="cat_active"
                checked={formData.is_active}
                onCheckedChange={(checked) => setFormData({ ...formData, is_active: checked })}
              />
            </div>
            <DialogFooter className="pt-3 border-t gap-2 sm:gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={saving}>
                {saving ? "Saving..." : editingCategory ? "Update Category" : "Create Category"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
