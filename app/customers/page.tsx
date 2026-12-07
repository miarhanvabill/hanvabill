// app/customers/page.tsx
"use client"

import React, { useState, useEffect, useRef, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Search, Plus, Phone, Mail, Calendar, Edit, Trash2, User, Upload, Loader2, X } from "lucide-react"
import { deleteCustomer, bulkUploadCustomers, type Customer } from "@/app/actions/customers"
import { getCustomersPaginated } from "@/app/actions/customers-paginated"
import { formatCurrency } from "@/lib/currency"
import Link from "next/link"
import { BulkUploadModal } from "@/components/bulk-upload-modal"
import { customerTemplate } from "@/lib/csv-templates"
import { toast } from "@/hooks/use-toast"
import { getISTDateParts } from "@/lib/report-dates"

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([])
  const [totalCustomers, setTotalCustomers] = useState(0)
  const [searchTerm, setSearchTerm] = useState("")
  const [initialLoading, setInitialLoading] = useState(true)
  const [isSearching, setIsSearching] = useState(false)
  const [pageSize, setPageSize] = useState(50)
  const [currentPage, setCurrentPage] = useState(1)
  const [showBulkUpload, setShowBulkUpload] = useState(false)

  // Track overall stats from initial/unfiltered load so top cards remain stable
  const [overallStats, setOverallStats] = useState<{
    total: number
    newThisMonth: number
    active: number
    totalRevenue: number
  } | null>(null)

  // Request ID ref to prevent race conditions from out-of-order responses
  const searchReqId = useRef(0)
  const isFirstRender = useRef(true)

  const loadCustomers = useCallback(
    async (page: number, size: number, query: string, isInitial: boolean = false) => {
      const reqId = ++searchReqId.current

      try {
        if (isInitial) {
          setInitialLoading(true)
        } else {
          setIsSearching(true)
        }

        const offset = (page - 1) * size
        const { data, total } = await getCustomersPaginated(query, offset, size)

        // Ignore stale responses if a newer search/request has already been initiated
        if (reqId !== searchReqId.current) return

        setCustomers(data)
        setTotalCustomers(total)

        // Compute overall business stats when there is no active search filter
        if (!query.trim()) {
          const istNow = getISTDateParts()
          const newMonthCount = data.filter((c) => {
            const created = getISTDateParts(new Date(c.created_at))
            return created.month === istNow.month && created.year === istNow.year
          }).length
          const activeCount = data.filter((c) => (c.total_bookings || 0) > 0).length
          const revenue = data.reduce((sum, c) => sum + (c.total_spent || 0), 0)

          setOverallStats({
            total,
            newThisMonth: newMonthCount,
            active: activeCount,
            totalRevenue: revenue,
          })
        }
      } catch (error) {
        if (reqId === searchReqId.current) {
          console.error("Error loading customers:", error)
          toast({
            title: "Error",
            description: "Failed to load customers",
            variant: "destructive",
          })
        }
      } finally {
        if (reqId === searchReqId.current) {
          if (isInitial) {
            setInitialLoading(false)
          }
          setIsSearching(false)
        }
      }
    },
    [],
  )

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
      loadCustomers(1, pageSize, "", true)
      return
    }

    // Debounce search input (immediate if cleared, 300ms if typing)
    const delay = searchTerm === "" ? 0 : 300
    const timer = setTimeout(() => {
      setCurrentPage(1)
      loadCustomers(1, pageSize, searchTerm, false)
    }, delay)

    return () => clearTimeout(timer)
  }, [searchTerm, pageSize, loadCustomers])

  const handlePageChange = (page: number) => {
    setCurrentPage(page)
    loadCustomers(page, pageSize, searchTerm, false)
  }

  const handleDeleteCustomer = async (id: string) => {
    if (!confirm("Are you sure you want to delete this customer? All their associated records will be cleared.")) return
    try {
      const res = await deleteCustomer(id)
      if (res && !res.success) {
        toast({
          title: "Error",
          description: res.message || "Failed to delete customer",
          variant: "destructive",
        })
        return
      }
      await loadCustomers(currentPage, pageSize, searchTerm, false)
      toast({
        title: "Success",
        description: res?.message || "Customer deleted successfully",
      })
    } catch (error: any) {
      console.error("Error deleting customer:", error)
      toast({
        title: "Error",
        description: error?.message || "Failed to delete customer",
        variant: "destructive",
      })
    }
  }

  const handleBulkUpload = async (file: File) => {
    const result = await bulkUploadCustomers(file)
    if (result.success) {
      // Reload customers after successful upload
      await loadCustomers(currentPage, pageSize, searchTerm, false)
      toast({
        title: "Success",
        description: result.message,
      })
    } else {
      toast({
        title: "Upload Failed",
        description: result.message,
        variant: "destructive",
      })
    }
    return result
  }

  const handleClearSearch = () => {
    setSearchTerm("")
    setCurrentPage(1)
  }

  const getInitials = (name?: string | null) => {
    if (!name || typeof name !== "string") return "?"
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2)
  }

  const formatDate = (dateString?: string | null) => {
    if (!dateString) return "Not provided"
    try {
      return new Date(dateString).toLocaleDateString()
    } catch {
      return "Invalid date"
    }
  }

  if (initialLoading) {
    return (
      <div className="container mx-auto p-6">
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Customers</h1>
          <p className="text-sm text-muted-foreground">Manage your salon customers and visit history</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => setShowBulkUpload(true)} variant="outline" size="sm" className="gap-1.5">
            <Upload className="h-4 w-4" />
            Bulk Upload
          </Button>
          <Link href="/customers/create">
            <Button size="sm" className="gap-1.5">
              <Plus className="h-4 w-4" />
              Add Customer
            </Button>
          </Link>
        </div>
      </div>

      {/* Bulk Upload Modal */}
      <BulkUploadModal
        isOpen={showBulkUpload}
        onClose={() => setShowBulkUpload(false)}
        title="Bulk Upload Customers"
        description="Upload multiple customers at once using a CSV file. Download the sample template to get started."
        sampleHeaders={customerTemplate.headers}
        onUpload={handleBulkUpload}
        entityType="customers"
      />

      {/* Compact Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card className="py-0 gap-0 shadow-sm">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Customers</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">{overallStats?.total ?? totalCustomers}</p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
              <User className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 shadow-sm">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">New This Month</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">
                {overallStats?.newThisMonth ??
                  customers.filter((c) => {
                    const created = new Date(c.created_at)
                    const now = new Date()
                    return created.getMonth() === now.getMonth() && created.getFullYear() === now.getFullYear()
                  }).length}
              </p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Plus className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 shadow-sm">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Active Customers</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">
                {overallStats?.active ?? customers.filter((c) => (c.total_bookings || 0) > 0).length}
              </p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <User className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 shadow-sm">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Revenue</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">
                {formatCurrency(
                  overallStats?.totalRevenue ?? customers.reduce((sum, c) => sum + (c.total_spent || 0), 0)
                )}
              </p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Calendar className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Search + Customer Table Card */}
      <Card className="py-0 gap-0 shadow-sm">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search customers by name or phone..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    setCurrentPage(1)
                    loadCustomers(1, pageSize, searchTerm, false)
                  }
                }}
                className="pl-9 pr-14 h-9"
              />
              <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                {isSearching && (
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                )}
                {searchTerm && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    className="p-0.5 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                    title="Clear search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
            <div className="text-xs text-muted-foreground">
              {totalCustomers} {totalCustomers === 1 ? "customer" : "customers"}
            </div>
          </div>

          {customers.length > 0 && (
            <div className={`transition-opacity duration-200 ${isSearching ? "opacity-60" : "opacity-100"}`}>
              {/* Desktop Table */}
              <div className="hidden md:block rounded-lg border overflow-hidden bg-white dark:bg-card">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 border-b text-xs text-muted-foreground">
                    <tr>
                      <th className="text-left font-medium px-4 py-2.5">Customer</th>
                      <th className="text-left font-medium px-4 py-2.5">Contact</th>
                      <th className="text-left font-medium px-4 py-2.5">Details</th>
                      <th className="text-right font-medium px-4 py-2.5">Visits</th>
                      <th className="text-right font-medium px-4 py-2.5">Total Spent</th>
                      <th className="text-right font-medium px-4 py-2.5">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {customers.map((customer) => (
                      <tr key={customer.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-2.5">
                          <Link href={`/customers/${customer.id}`} className="flex items-center gap-3 group">
                            <Avatar className="h-8 w-8 shrink-0">
                              <AvatarImage
                                src={`https://api.dicebear.com/7.x/initials/svg?seed=${customer.full_name || "Unknown"}`}
                              />
                              <AvatarFallback className="text-xs">{getInitials(customer.full_name)}</AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <div className="font-medium text-foreground group-hover:underline truncate">
                                {customer.full_name || "Unknown Name"}
                              </div>
                              {customer.notes && (
                                <div className="text-[11px] text-muted-foreground truncate max-w-[200px]" title={customer.notes}>
                                  {customer.notes}
                                </div>
                              )}
                            </div>
                          </Link>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-1.5 text-foreground">
                            <Phone className="h-3 w-3 text-muted-foreground shrink-0" />
                            <span>{customer.phone_number || "No phone"}</span>
                          </div>
                          {customer.email && (
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-0.5">
                              <Mail className="h-3 w-3 shrink-0" />
                              <span className="truncate max-w-[180px]">{customer.email}</span>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {customer.gender && (
                              <Badge variant="secondary" className="text-xs capitalize">
                                {customer.gender}
                              </Badge>
                            )}
                            {customer.date_of_birth && (
                              <span className="text-xs text-muted-foreground flex items-center gap-1">
                                <Calendar className="h-3 w-3" />
                                {formatDate(customer.date_of_birth)}
                              </span>
                            )}
                            {!customer.gender && !customer.date_of_birth && (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                          {customer.total_bookings || 0}
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                          {formatCurrency(customer.total_spent || 0)}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <Link href={`/customers/${customer.id}`}>
                              <Button variant="ghost" size="sm" className="h-7 w-7 p-0" title="Edit customer">
                                <Edit className="h-3.5 w-3.5" />
                              </Button>
                            </Link>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                              onClick={() => handleDeleteCustomer(customer.id.toString())}
                              title="Delete customer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Compact List */}
              <div className="md:hidden divide-y rounded-lg border bg-white dark:bg-card">
                {customers.map((customer) => (
                  <div key={customer.id} className="p-3.5 flex items-center justify-between gap-3">
                    <Link href={`/customers/${customer.id}`} className="flex items-center gap-3 min-w-0 flex-1">
                      <Avatar className="h-9 w-9 shrink-0">
                        <AvatarImage
                          src={`https://api.dicebear.com/7.x/initials/svg?seed=${customer.full_name || "Unknown"}`}
                        />
                        <AvatarFallback className="text-xs">{getInitials(customer.full_name)}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <div className="font-medium text-sm truncate">{customer.full_name || "Unknown Name"}</div>
                        <div className="text-xs text-muted-foreground truncate">
                          {customer.phone_number || "No phone"} • {customer.total_bookings || 0} visits
                        </div>
                      </div>
                    </Link>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-semibold text-sm tabular-nums">
                        {formatCurrency(customer.total_spent || 0)}
                      </span>
                      <Link href={`/customers/${customer.id}`}>
                        <Button variant="ghost" size="sm" className="h-7 w-7 p-0">
                          <Edit className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                        onClick={() => handleDeleteCustomer(customer.id.toString())}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {totalCustomers > 0 && (
            <div className="flex flex-col sm:flex-row items-center justify-between border-t pt-4 text-sm text-muted-foreground">
              <div className="mb-3 sm:mb-0 text-center sm:text-left">
                Showing {(currentPage - 1) * pageSize + 1}-{Math.min(currentPage * pageSize, totalCustomers)} of {totalCustomers} customers
              </div>
              <div className="flex flex-wrap items-center justify-center gap-4">
                <div className="flex items-center gap-2">
                  <select
                    className="border rounded px-2 py-1 bg-background text-foreground"
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value))
                      setCurrentPage(1)
                    }}
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                  </select>
                  <span>per page</span>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handlePageChange(currentPage - 1)}
                    disabled={currentPage === 1 || isSearching}
                  >
                    {"<"}
                  </Button>
                  <div className="flex items-center gap-1 mx-2 overflow-x-auto max-w-[200px] sm:max-w-none">
                    {Array.from({ length: Math.ceil(totalCustomers / pageSize) }, (_, i) => i + 1)
                      .filter(p => p === 1 || p === Math.ceil(totalCustomers / pageSize) || Math.abs(p - currentPage) <= 1)
                      .map((p, i, arr) => (
                        <React.Fragment key={p}>
                          {i > 0 && arr[i - 1] !== p - 1 && <span className="px-2">...</span>}
                          <Button
                            variant={p === currentPage ? "default" : "outline"}
                            size="sm"
                            className={p === currentPage ? "bg-slate-900 text-white hover:bg-slate-800" : ""}
                            onClick={() => handlePageChange(p)}
                            disabled={isSearching}
                          >
                            {p}
                          </Button>
                        </React.Fragment>
                      ))}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handlePageChange(currentPage + 1)}
                    disabled={currentPage >= Math.ceil(totalCustomers / pageSize) || isSearching}
                  >
                    {">"}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {customers.length === 0 && !isSearching && (
        <div className="text-center py-12">
          <User className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <h3 className="text-lg font-semibold mb-2">No customers found</h3>
          <p className="text-muted-foreground mb-4">
            {searchTerm ? "Try adjusting your search terms" : "Get started by adding your first customer"}
          </p>
          <Link href="/customers/create">
            <Button>
              <Plus className="h-4 w-4 mr-2" />
              Add Customer
            </Button>
          </Link>
        </div>
      )}

      {customers.length === 0 && isSearching && (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
          <Loader2 className="h-8 w-8 animate-spin mb-2 text-primary" />
          <p className="text-sm">Searching customers...</p>
        </div>
      )}
    </div>
  )
}
