"use client"

import { useState, useEffect, useCallback } from "react"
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
import {
  Plus,
  Edit,
  Trash2,
  Calendar,
  Clock,
  Users,
  CheckCircle,
  XCircle,
  Search,
  Filter,
  RefreshCw,
  Wifi,
  WifiOff,
  ArrowLeft,
  Download,
} from "lucide-react"

interface StaffAvailability {
  id: string
  staff_id: string
  staff_name: string
  staff_role: string
  day_of_week: number // 0 = Sunday, 1 = Monday, etc.
  start_time: string
  end_time: string
  is_available: boolean
  break_start?: string
  break_end?: string
  notes?: string
  created_at: string
}

interface Staff {
  id: string
  name: string
  role: string
  email?: string
  phone?: string
  status?: string
}

const DAYS_OF_WEEK = [
  { value: 0, label: "Sunday" },
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
]

export default function StaffAvailabilityPage() {
  const [availabilities, setAvailabilities] = useState<StaffAvailability[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [filterDay, setFilterDay] = useState<string>("all")
  const [filterStaff, setFilterStaff] = useState<string>("all")
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false)
  const [selectedAvailability, setSelectedAvailability] = useState<StaffAvailability | null>(null)

  const [staffMembers, setStaffMembers] = useState<Staff[]>([])
  const [staffLoading, setStaffLoading] = useState(true)
  const [staffError, setStaffError] = useState<string | null>(null)
  const [isOnline, setIsOnline] = useState(true)
  const [lastFetchTime, setLastFetchTime] = useState<Date | null>(null)
  const [isRefreshing, setIsRefreshing] = useState(false)

  // Form state
  const [formData, setFormData] = useState({
    staff_id: "",
    day_of_week: 1,
    start_time: "09:00",
    end_time: "17:00",
    is_available: true,
    break_start: "",
    break_end: "",
    notes: "",
  })

  const fetchStaffMembers = useCallback(async (showRefreshIndicator = false) => {
    try {
      if (showRefreshIndicator) {
        setIsRefreshing(true)
      } else {
        setStaffLoading(true)
      }
      setStaffError(null)

      const response = await fetch("/api/staff", {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        cache: "no-store",
      })

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const data = await response.json()

      if (data.success && Array.isArray(data.staff)) {
        const formattedStaff = data.staff.map((staff: any) => ({
          id: staff.id?.toString() || "",
          name: staff.name || "Unknown",
          role: staff.role || staff.position || "Staff Member",
          email: staff.email,
          phone: staff.phone,
          status: staff.status || "active",
        }))

        setStaffMembers(formattedStaff)
        setLastFetchTime(new Date())
        setIsOnline(true)
      } else {
        throw new Error("Invalid response format")
      }
    } catch (error) {
      console.error("Error fetching staff:", error)
      setStaffError(error instanceof Error ? error.message : "Failed to fetch staff")
      setIsOnline(false)

      const mockStaff: Staff[] = [
        { id: "1", name: "Sarah Johnson", role: "Senior Stylist" },
        { id: "2", name: "Mike Chen", role: "Hair Colorist" },
        { id: "3", name: "Emma Davis", role: "Nail Technician" },
        { id: "4", name: "Alex Rodriguez", role: "Massage Therapist" },
        { id: "5", name: "Lisa Thompson", role: "Esthetician" },
      ]
      setStaffMembers(mockStaff)
    } finally {
      setStaffLoading(false)
      setIsRefreshing(false)
    }
  }, [])

  const handleManualRefresh = useCallback(() => {
    fetchStaffMembers(true)
    loadAvailabilities(true)
  }, [fetchStaffMembers])

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true)
      fetchStaffMembers(true)
      loadAvailabilities(true)
    }

    const handleOffline = () => {
      setIsOnline(false)
    }

    window.addEventListener("online", handleOnline)
    window.addEventListener("offline", handleOffline)

    return () => {
      window.removeEventListener("online", handleOnline)
      window.removeEventListener("offline", handleOffline)
    }
  }, [fetchStaffMembers])

  useEffect(() => {
    fetchStaffMembers()
    loadAvailabilities()

    const interval = setInterval(() => {
      if (isOnline) {
        fetchStaffMembers()
        loadAvailabilities()
      }
    }, 30000) // Poll every 30 seconds

    return () => clearInterval(interval)
  }, [fetchStaffMembers, isOnline])

  const loadAvailabilities = async (showRefreshIndicator = false) => {
    try {
      if (showRefreshIndicator) {
        setIsRefreshing(true)
      } else {
        setLoading(true)
      }

      console.log("[v0] Fetching availability data from API...")
      const response = await fetch("/api/availability", {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        cache: "no-store",
      })

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const data = await response.json()
      console.log("[v0] Availability API response:", data)

      if (data.success && Array.isArray(data.availability)) {
        const formattedAvailabilities = data.availability.map((availability: any) => ({
          id: availability.id?.toString() || "",
          staff_id: availability.staff_id?.toString() || "",
          staff_name: availability.staff_name || "Unknown",
          staff_role: availability.staff_role || "Staff Member",
          day_of_week: Number(availability.day_of_week) || 0,
          start_time: availability.start_time || "09:00",
          end_time: availability.end_time || "17:00",
          is_available: Boolean(availability.is_available),
          break_start: availability.break_start || undefined,
          break_end: availability.break_end || undefined,
          notes: availability.notes || undefined,
          created_at: availability.created_at || new Date().toISOString(),
        }))

        setAvailabilities(formattedAvailabilities)
        setIsOnline(true)
        console.log("[v0] Successfully loaded", formattedAvailabilities.length, "availability records")
      } else {
        throw new Error("Invalid response format")
      }
    } catch (error) {
      console.error("[v0] Error loading availability:", error)
      setIsOnline(false)
      toast({
        title: "Error",
        description: "Failed to load staff availability. Using offline data.",
        variant: "destructive",
      })

      // Fallback to mock data when API fails
      const mockAvailabilities: StaffAvailability[] = [
        {
          id: "1",
          staff_id: "1",
          staff_name: "Sarah Johnson",
          staff_role: "Senior Stylist",
          day_of_week: 1,
          start_time: "09:00",
          end_time: "17:00",
          is_available: true,
          break_start: "12:00",
          break_end: "13:00",
          notes: "Available for all services",
          created_at: "2024-01-15T10:00:00Z",
        },
        {
          id: "2",
          staff_id: "1",
          staff_name: "Sarah Johnson",
          staff_role: "Senior Stylist",
          day_of_week: 2,
          start_time: "09:00",
          end_time: "17:00",
          is_available: true,
          break_start: "12:00",
          break_end: "13:00",
          created_at: "2024-01-15T10:00:00Z",
        },
      ]
      setAvailabilities(mockAvailabilities)
    } finally {
      setLoading(false)
      setIsRefreshing(false)
    }
  }

  const handleCreateAvailability = async () => {
    try {
      const selectedStaff = staffMembers.find((s) => s.id === formData.staff_id)
      if (!selectedStaff) {
        toast({
          title: "Error",
          description: "Please select a staff member",
          variant: "destructive",
        })
        return
      }

      console.log("[v0] Creating availability with data:", formData)
      const response = await fetch("/api/availability", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          staff_id: Number(formData.staff_id),
          day_of_week: formData.day_of_week,
          start_time: formData.start_time,
          end_time: formData.end_time,
          is_available: formData.is_available,
          break_start: formData.break_start || null,
          break_end: formData.break_end || null,
          notes: formData.notes || null,
        }),
      })

      const result = await response.json()
      console.log("[v0] Create availability result:", result)

      if (result.success) {
        await loadAvailabilities() // Refresh the list
        setIsCreateDialogOpen(false)
        resetForm()
        toast({
          title: "Success",
          description: result.message || "Staff availability created successfully",
        })
      } else {
        toast({
          title: "Error",
          description: result.message || "Failed to create staff availability",
          variant: "destructive",
        })
      }
    } catch (error) {
      console.error("[v0] Error creating availability:", error)
      toast({
        title: "Error",
        description: "Failed to create staff availability",
        variant: "destructive",
      })
    }
  }

  const handleUpdateAvailability = async () => {
    if (!selectedAvailability) return

    try {
      const selectedStaff = staffMembers.find((s) => s.id === formData.staff_id)
      if (!selectedStaff) return

      console.log("[v0] Updating availability with data:", formData)
      const response = await fetch("/api/availability", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: Number(selectedAvailability.id),
          staff_id: Number(formData.staff_id),
          day_of_week: formData.day_of_week,
          start_time: formData.start_time,
          end_time: formData.end_time,
          is_available: formData.is_available,
          break_start: formData.break_start || null,
          break_end: formData.break_end || null,
          notes: formData.notes || null,
        }),
      })

      const result = await response.json()
      console.log("[v0] Update availability result:", result)

      if (result.success) {
        await loadAvailabilities() // Refresh the list
        setIsEditDialogOpen(false)
        setSelectedAvailability(null)
        resetForm()
        toast({
          title: "Success",
          description: result.message || "Staff availability updated successfully",
        })
      } else {
        toast({
          title: "Error",
          description: result.message || "Failed to update staff availability",
          variant: "destructive",
        })
      }
    } catch (error) {
      console.error("[v0] Error updating availability:", error)
      toast({
        title: "Error",
        description: "Failed to update staff availability",
        variant: "destructive",
      })
    }
  }

  const handleDeleteAvailability = async (id: string) => {
    if (!confirm("Are you sure you want to delete this availability schedule?")) return

    try {
      console.log("[v0] Deleting availability with ID:", id)
      const response = await fetch(`/api/availability?id=${id}`, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
      })

      const result = await response.json()
      console.log("[v0] Delete availability result:", result)

      if (result.success) {
        await loadAvailabilities() // Refresh the list
        toast({
          title: "Success",
          description: result.message || "Staff availability deleted successfully",
        })
      } else {
        toast({
          title: "Error",
          description: result.message || "Failed to delete staff availability",
          variant: "destructive",
        })
      }
    } catch (error) {
      console.error("[v0] Error deleting availability:", error)
      toast({
        title: "Error",
        description: "Failed to delete staff availability",
        variant: "destructive",
      })
    }
  }

  const handleEditAvailability = (availability: StaffAvailability) => {
    setSelectedAvailability(availability)
    setFormData({
      staff_id: availability.staff_id,
      day_of_week: availability.day_of_week,
      start_time: availability.start_time,
      end_time: availability.end_time,
      is_available: availability.is_available,
      break_start: availability.break_start || "",
      break_end: availability.break_end || "",
      notes: availability.notes || "",
    })
    setIsEditDialogOpen(true)
  }

  const resetForm = () => {
    setFormData({
      staff_id: "",
      day_of_week: 1,
      start_time: "09:00",
      end_time: "17:00",
      is_available: true,
      break_start: "",
      break_end: "",
      notes: "",
    })
  }

  const getDayName = (dayOfWeek: number) => {
    return DAYS_OF_WEEK.find((d) => d.value === dayOfWeek)?.label || "Unknown"
  }

  const filteredAvailabilities = availabilities.filter((availability) => {
    const matchesSearch =
      availability.staff_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      availability.staff_role.toLowerCase().includes(searchQuery.toLowerCase())
    const matchesDay = filterDay === "all" || availability.day_of_week.toString() === filterDay
    const matchesStaff = filterStaff === "all" || availability.staff_id === filterStaff
    return matchesSearch && matchesDay && matchesStaff
  })

  const totalSchedules = availabilities.length
  const availableSchedules = availabilities.filter((a) => a.is_available).length
  const unavailableSchedules = availabilities.filter((a) => !a.is_available).length
  const uniqueStaff = new Set(availabilities.map((a) => a.staff_id)).size

  const exportCsv = () => {
    const headers = ["Staff", "Role", "Day", "Start Time", "End Time", "Break Start", "Break End", "Available", "Notes"]
    const rows = filteredAvailabilities.map((a) => [
      `"${(a.staff_name || "").replace(/"/g, '""')}"`,
      `"${(a.staff_role || "").replace(/"/g, '""')}"`,
      getDayName(a.day_of_week),
      a.start_time,
      a.end_time,
      a.break_start || "",
      a.break_end || "",
      a.is_available ? "Available" : "Unavailable",
      `"${(a.notes || "").replace(/"/g, '""')}"`,
    ])
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n")
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `staff-availability-${new Date().toISOString().slice(0, 10)}.csv`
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
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Staff Availability</h1>
            <p className="text-sm text-muted-foreground">
              Manage staff working hours, shifts, and break schedules ({staffLoading ? "..." : `${staffMembers.length} staff`})
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-xs font-medium text-slate-700">
            {isOnline ? <Wifi className="w-3.5 h-3.5 text-emerald-600" /> : <WifiOff className="w-3.5 h-3.5 text-rose-600" />}
            {isOnline ? "Live" : "Offline"}
          </div>
          <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={handleManualRefresh} disabled={isRefreshing}>
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={exportCsv}>
            <Download className="w-4 h-4" />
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
            <Plus className="w-4 h-4" />
            Add Schedule
          </Button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Schedules</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">{totalSchedules}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Calendar className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Available Shifts</p>
              <p className="text-2xl font-bold tracking-tight text-emerald-600 mt-0.5">{availableSchedules}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Unavailable</p>
              <p className="text-2xl font-bold tracking-tight text-rose-600 mt-0.5">{unavailableSchedules}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <XCircle className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Staff Scheduled</p>
              <p className="text-2xl font-bold tracking-tight text-purple-600 mt-0.5">{uniqueStaff}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
              <Users className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Create Schedule Dialog */}
      <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
                  <DialogContent className="max-w-2xl">
                    <DialogHeader>
                      <DialogTitle>Add Staff Availability</DialogTitle>
                      <DialogDescription>Set working hours and availability for a staff member</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <Label htmlFor="staff_id">Staff Member</Label>
                          <Select
                            value={formData.staff_id}
                            onValueChange={(value) => setFormData({ ...formData, staff_id: value })}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Select staff member" />
                            </SelectTrigger>
                            <SelectContent>
                              {staffLoading ? (
                                <SelectItem value="loading" disabled>
                                  Loading staff...
                                </SelectItem>
                              ) : staffMembers.length === 0 ? (
                                <SelectItem value="no-staff" disabled>
                                  No staff members found
                                </SelectItem>
                              ) : (
                                staffMembers.map((staff) => (
                                  <SelectItem key={staff.id} value={staff.id}>
                                    {staff.name} - {staff.role}
                                  </SelectItem>
                                ))
                              )}
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label htmlFor="day_of_week">Day of Week</Label>
                          <Select
                            value={formData.day_of_week.toString()}
                            onValueChange={(value) => setFormData({ ...formData, day_of_week: Number.parseInt(value) })}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {DAYS_OF_WEEK.map((day) => (
                                <SelectItem key={day.value} value={day.value.toString()}>
                                  {day.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="flex items-center space-x-2">
                        <Switch
                          id="is_available"
                          checked={formData.is_available}
                          onCheckedChange={(checked) => setFormData({ ...formData, is_available: checked })}
                        />
                        <Label htmlFor="is_available">Available on this day</Label>
                      </div>

                      {formData.is_available && (
                        <>
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <Label htmlFor="start_time">Start Time</Label>
                              <Input
                                id="start_time"
                                type="time"
                                value={formData.start_time}
                                onChange={(e) => setFormData({ ...formData, start_time: e.target.value })}
                              />
                            </div>
                            <div>
                              <Label htmlFor="end_time">End Time</Label>
                              <Input
                                id="end_time"
                                type="time"
                                value={formData.end_time}
                                onChange={(e) => setFormData({ ...formData, end_time: e.target.value })}
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <Label htmlFor="break_start">Break Start (Optional)</Label>
                              <Input
                                id="break_start"
                                type="time"
                                value={formData.break_start}
                                onChange={(e) => setFormData({ ...formData, break_start: e.target.value })}
                              />
                            </div>
                            <div>
                              <Label htmlFor="break_end">Break End (Optional)</Label>
                              <Input
                                id="break_end"
                                type="time"
                                value={formData.break_end}
                                onChange={(e) => setFormData({ ...formData, break_end: e.target.value })}
                              />
                            </div>
                          </div>
                        </>
                      )}

                      <div>
                        <Label htmlFor="notes">Notes (Optional)</Label>
                        <Textarea
                          id="notes"
                          value={formData.notes}
                          onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                          placeholder="Any additional notes about availability..."
                        />
                      </div>

                      <div className="flex justify-end gap-3 pt-4">
                        <Button variant="outline" onClick={() => setIsCreateDialogOpen(false)}>
                          Cancel
                        </Button>
                        <Button onClick={handleCreateAvailability}>Add Schedule</Button>
                      </div>
                    </div>
                  </DialogContent>
      </Dialog>

      {/* Availability Table */}
      <Card className="py-0 gap-0 shadow-sm">
        <div className="px-5 py-4 border-b flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Staff Availability Schedules</h2>
            <p className="text-xs text-muted-foreground">Weekly shift hours and break windows</p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative w-full sm:w-56">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search staff..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 h-9"
              />
            </div>
            <Select value={filterDay} onValueChange={setFilterDay}>
              <SelectTrigger className="w-full sm:w-36 h-9">
                <SelectValue placeholder="All Days" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Days</SelectItem>
                {DAYS_OF_WEEK.map((day) => (
                  <SelectItem key={day.value} value={day.value.toString()}>
                    {day.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filterStaff} onValueChange={setFilterStaff}>
              <SelectTrigger className="w-full sm:w-44 h-9">
                <SelectValue placeholder="All Staff" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Staff</SelectItem>
                {staffMembers.map((staff) => (
                  <SelectItem key={staff.id} value={staff.id}>
                    {staff.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <CardContent className="p-0">
          {loading ? (
            <div className="py-12">
              <PageLoader label="Loading staff schedules..." />
            </div>
          ) : filteredAvailabilities.length === 0 ? (
            <div className="text-center py-12 px-4">
              <div className="h-12 w-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
                <Calendar className="h-6 w-6" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900 mb-1">No Availability Schedules Found</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto mb-4">
                {availabilities.length === 0
                  ? "Set working hours and break times for your staff so online bookings match their shifts."
                  : "No schedules match your current day or staff filter."}
              </p>
              <Button
                size="sm"
                onClick={() => {
                  resetForm()
                  setIsCreateDialogOpen(true)
                }}
              >
                <Plus className="w-4 h-4 mr-1.5" />
                Add Schedule
              </Button>
            </div>
          ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Staff Member</TableHead>
                      <TableHead>Day</TableHead>
                      <TableHead>Working Hours</TableHead>
                      <TableHead>Break Time</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Notes</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredAvailabilities.map((availability) => (
                      <TableRow key={availability.id}>
                        <TableCell>
                          <div>
                            <div className="font-medium">{availability.staff_name}</div>
                            <div className="text-sm text-gray-500">{availability.staff_role}</div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{getDayName(availability.day_of_week)}</Badge>
                        </TableCell>
                        <TableCell>
                          {availability.is_available ? (
                            <div className="flex items-center gap-1">
                              <Clock className="w-4 h-4 text-gray-500" />
                              <span>
                                {availability.start_time} - {availability.end_time}
                              </span>
                            </div>
                          ) : (
                            <span className="text-gray-500">Not available</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {availability.break_start && availability.break_end ? (
                            <span className="text-sm">
                              {availability.break_start} - {availability.break_end}
                            </span>
                          ) : (
                            <span className="text-gray-400">No break</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={availability.is_available ? "default" : "secondary"}>
                            {availability.is_available ? "Available" : "Unavailable"}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <span className="text-sm text-gray-600">{availability.notes || "No notes"}</span>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Button variant="outline" size="sm" onClick={() => handleEditAvailability(availability)}>
                              <Edit className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleDeleteAvailability(availability.id)}
                            >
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
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit Staff Availability</DialogTitle>
            <DialogDescription>Update working hours and availability settings</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="edit_staff_id">Staff Member</Label>
                <Select
                  value={formData.staff_id}
                  onValueChange={(value) => setFormData({ ...formData, staff_id: value })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select staff member" />
                  </SelectTrigger>
                  <SelectContent>
                    {staffLoading ? (
                      <SelectItem value="loading" disabled>
                        Loading staff...
                      </SelectItem>
                    ) : staffMembers.length === 0 ? (
                      <SelectItem value="no-staff" disabled>
                        No staff members found
                      </SelectItem>
                    ) : (
                      staffMembers.map((staff) => (
                        <SelectItem key={staff.id} value={staff.id}>
                          {staff.name} - {staff.role}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="edit_day_of_week">Day of Week</Label>
                <Select
                  value={formData.day_of_week.toString()}
                  onValueChange={(value) => setFormData({ ...formData, day_of_week: Number.parseInt(value) })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DAYS_OF_WEEK.map((day) => (
                      <SelectItem key={day.value} value={day.value.toString()}>
                        {day.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <Switch
                id="edit_is_available"
                checked={formData.is_available}
                onCheckedChange={(checked) => setFormData({ ...formData, is_available: checked })}
              />
              <Label htmlFor="edit_is_available">Available on this day</Label>
            </div>

            {formData.is_available && (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="edit_start_time">Start Time</Label>
                    <Input
                      id="edit_start_time"
                      type="time"
                      value={formData.start_time}
                      onChange={(e) => setFormData({ ...formData, start_time: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label htmlFor="edit_end_time">End Time</Label>
                    <Input
                      id="edit_end_time"
                      type="time"
                      value={formData.end_time}
                      onChange={(e) => setFormData({ ...formData, end_time: e.target.value })}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="edit_break_start">Break Start (Optional)</Label>
                    <Input
                      id="edit_break_start"
                      type="time"
                      value={formData.break_start}
                      onChange={(e) => setFormData({ ...formData, break_start: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label htmlFor="edit_break_end">Break End (Optional)</Label>
                    <Input
                      id="edit_break_end"
                      type="time"
                      value={formData.break_end}
                      onChange={(e) => setFormData({ ...formData, break_end: e.target.value })}
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <Label htmlFor="edit_notes">Notes (Optional)</Label>
              <Textarea
                id="edit_notes"
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                placeholder="Any additional notes about availability..."
              />
            </div>

            <div className="flex justify-end gap-3 pt-4">
              <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleUpdateAvailability}>Update Schedule</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
