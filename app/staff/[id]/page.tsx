import { Suspense } from "react"
import { notFound } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { ArrowLeft, Edit, Phone, Mail, MapPin, Clock, Star, Award, TrendingUp } from "lucide-react"
import Link from "next/link"
import { getStaffMember, getStaffProfileStats, getStaffTodaysSchedule, type Staff } from "@/app/actions/staff"

interface StaffDetailsPageProps {
  params: {
    id: string
  }
}

async function StaffDetailsContent({ staffId }: { staffId: string }) {
  if (staffId === "create") {
    // This indicates a routing misconfiguration - /staff/create should be handled by create/page.tsx
    notFound()
  }

  const parsedId = Number.parseInt(staffId, 10)

  if (isNaN(parsedId) || parsedId <= 0) {
    // Invalid ID format
    notFound()
  }

  const [staff, stats, schedule] = await Promise.all([
    getStaffMember(parsedId),
    getStaffProfileStats(parsedId),
    getStaffTodaysSchedule(parsedId)
  ])

  if (!staff) {
    notFound()
  }

  // Map DB 'role' to 'position' for display consistency with forms
  const displayPosition = staff.role || "Not specified"
  // Map DB 'skills' (string) to an array for display
  const displaySpecialties = staff.skills
    ? staff.skills
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : []
  // Handle commission_rate as string
  const displayCommissionRate = staff.commission_rate ? `${staff.commission_rate}%` : "Not applicable"

  const formatTime12h = (timeStr: string) => {
    if (!timeStr) return "Time N/A"
    if (timeStr.includes("T")) {
      return new Date(timeStr).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true })
    }
    const [hStr, mStr = "00"] = timeStr.split(":")
    const h = Number(hStr)
    if (Number.isNaN(h)) return timeStr.substring(0, 5)
    const ampm = h >= 12 ? "pm" : "am"
    const h12 = h % 12 || 12
    return `${h12}:${mStr.slice(0, 2)} ${ampm}`
  }

  return (
    <div className="flex-1 flex flex-col min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b px-6 py-4">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <Link href="/staff">
              <Button variant="outline" size="sm" className="gap-1.5 shrink-0">
                <ArrowLeft className="h-4 w-4" />
                Back to Staff
              </Button>
            </Link>
            <div className="flex items-center gap-3 min-w-0">
              <Avatar className="h-12 w-12 shrink-0 border">
                <AvatarImage src={staff.avatar_url || "/placeholder.svg"} alt={staff.name} />
                <AvatarFallback className="text-base font-semibold">
                  {staff.name
                    .split(" ")
                    .map((n) => n[0])
                    .join("")}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-gray-900 truncate">
                    {staff.name}
                  </h1>
                  <Badge variant={staff.is_active ? "default" : "secondary"} className="text-xs">
                    {staff.is_active ? "Active" : "Inactive"}
                  </Badge>
                </div>
                <p className="text-sm text-gray-500 capitalize">{displayPosition}</p>
              </div>
            </div>
          </div>
          <Link href={`/staff/${staff.id}/edit`} className="shrink-0">
            <Button size="sm" className="gap-1.5">
              <Edit className="h-4 w-4" />
              Edit Staff
            </Button>
          </Link>
        </div>
      </header>

      <main className="flex-1 p-6">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            {/* Main Profile Card */}
            <div className="lg:col-span-2">
              <Card className="py-0 gap-0 shadow-sm">
                <CardHeader className="px-5 py-4 border-b">
                  <CardTitle className="text-base font-semibold">Staff Information</CardTitle>
                </CardHeader>
                <CardContent className="p-5 space-y-5">
                  {/* Basic Information */}
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900 mb-3">Basic Information</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="flex items-start gap-3">
                        <Phone className="h-4 w-4 text-gray-400 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs text-gray-500">Phone</p>
                          <p className="text-sm font-medium">{staff.phone || "Not provided"}</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-3">
                        <Mail className="h-4 w-4 text-gray-400 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs text-gray-500">Email</p>
                          <p className="text-sm font-medium break-all">{staff.email || "Not provided"}</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-3 sm:col-span-2">
                        <MapPin className="h-4 w-4 text-gray-400 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs text-gray-500">Address</p>
                          <p className="text-sm font-medium">{staff.address || "Not provided"}</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <Separator />

                  {/* Employment Details */}
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900 mb-3">Employment Details</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <p className="text-xs text-gray-500">Position</p>
                        <p className="text-sm font-medium capitalize">{displayPosition}</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500">Department</p>
                        <p className="text-sm font-medium">{staff.department || "General"}</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500">Hire Date</p>
                        <p className="text-sm font-medium">
                          {staff.hire_date ? new Date(staff.hire_date).toLocaleDateString("en-IN") : "Not provided"}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500">Employment Status</p>
                        <Badge variant={staff.is_active ? "default" : "secondary"} className="mt-0.5">
                          {staff.is_active ? "Active" : "Inactive"}
                        </Badge>
                      </div>
                    </div>
                  </div>

                  <Separator />

                  {/* Compensation */}
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900 mb-3">Compensation</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <p className="text-xs text-gray-500">Salary</p>
                        <p className="text-sm font-medium">
                          {staff.salary ? `₹${Number(staff.salary).toLocaleString("en-IN")}` : "Not specified"}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500">Commission Rate</p>
                        <p className="text-sm font-medium">{displayCommissionRate}</p>
                      </div>
                    </div>
                  </div>

                  <Separator />

                  {/* Staff Portal & Self-Billing */}
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-sm font-semibold text-gray-900">Staff Portal &amp; Self-Billing</h3>
                      <Link href={`/staff/${staff.id}/edit`} className="text-xs font-medium text-indigo-600 hover:underline">
                        Configure
                      </Link>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <p className="text-xs text-gray-500">Portal Access</p>
                        <Badge variant={staff.portal_enabled ? "default" : "secondary"} className="mt-1">
                          {staff.portal_enabled ? "Enabled" : "Disabled"}
                        </Badge>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500">Self-Billing (/bill)</p>
                        <Badge
                          variant="outline"
                          className={
                            staff.can_create_bills
                              ? "mt-1 bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "mt-1 text-gray-600"
                          }
                        >
                          {staff.can_create_bills ? "Enabled" : "Disabled"}
                        </Badge>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500">Manual Discounts</p>
                        <p className="text-sm font-medium mt-1">
                          {staff.can_create_bills && staff.can_apply_discounts
                            ? Number(staff.max_billing_discount_percent || 0) > 0
                              ? `Up to ${Number(staff.max_billing_discount_percent)}%`
                              : "Store Limit"
                            : "Not Allowed"}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Specialties */}
                  {displaySpecialties.length > 0 && (
                    <>
                      <Separator />
                      <div>
                        <h3 className="text-sm font-semibold text-gray-900 mb-3">Specialties</h3>
                        <div className="flex flex-wrap gap-2">
                          {displaySpecialties.map((specialty, index) => (
                            <Badge key={index} variant="outline">
                              {specialty}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Sidebar */}
            <div className="space-y-5">
              {/* Quick Stats */}
              <Card className="py-0 gap-0 shadow-sm">
                <CardHeader className="px-5 py-3.5 border-b">
                  <CardTitle className="flex items-center text-base font-semibold">
                    <TrendingUp className="h-4 w-4 mr-2 text-gray-500" />
                    Quick Stats
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-gray-500">Total Bookings</span>
                    <span className="font-semibold tabular-nums">{stats.totalBookings}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-gray-500">This Month</span>
                    <span className="font-semibold tabular-nums">{stats.monthBookings}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-gray-500">Revenue Generated</span>
                    <span className="font-semibold tabular-nums">₹{stats.totalRevenue.toLocaleString("en-IN")}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-gray-500">Avg. Rating</span>
                    <div className="flex items-center">
                      <Star className="h-4 w-4 text-yellow-400 fill-current" />
                      <span className="font-semibold ml-1 tabular-nums">
                        {stats.averageRating > 0 ? stats.averageRating.toFixed(1) : "N/A"}
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Today's Schedule */}
              <Card className="py-0 gap-0 shadow-sm">
                <CardHeader className="px-5 py-3.5 border-b">
                  <CardTitle className="flex items-center text-base font-semibold">
                    <Clock className="h-4 w-4 mr-2 text-gray-500" />
                    Today&apos;s Schedule
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  {schedule.length > 0 ? (
                    <div className="divide-y">
                      {schedule.map((booking: any) => (
                        <Link
                          key={booking.id}
                          href={`/bookings/details/${booking.id}`}
                          className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-muted/40 transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-sm text-gray-900 truncate">{booking.service_name}</p>
                            <p className="text-xs text-gray-500 truncate">{booking.customer_name}</p>
                          </div>
                          <span className="text-xs font-semibold tabular-nums text-gray-700 shrink-0">
                            {formatTime12h(booking.start_time)}
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-gray-500 text-center py-6">No bookings for today.</p>
                  )}
                </CardContent>
              </Card>

              {/* Performance */}
              {stats.averageRating > 0 && (
                <Card className="py-0 gap-0 shadow-sm">
                  <CardHeader className="px-5 py-3.5 border-b">
                    <CardTitle className="flex items-center text-base font-semibold">
                      <Award className="h-4 w-4 mr-2 text-gray-500" />
                      Performance
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-5 space-y-3">
                    <div>
                      <div className="flex justify-between text-sm mb-1.5">
                        <span>Customer Satisfaction</span>
                        <span className="font-semibold">{Math.round((stats.averageRating / 5) * 100)}%</span>
                      </div>
                      <div className="w-full bg-gray-200 rounded-full h-2">
                        <div
                          className="bg-green-500 h-2 rounded-full"
                          style={{ width: `${Math.round((stats.averageRating / 5) * 100)}%` }}
                        ></div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

export default async function StaffDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 p-6">
          <div className="max-w-7xl mx-auto">
            <div className="animate-pulse">
              <div className="h-8 bg-gray-200 rounded w-1/4 mb-6"></div>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2">
                  <div className="h-96 bg-gray-200 rounded"></div>
                </div>
                <div className="space-y-6">
                  <div className="h-48 bg-gray-200 rounded"></div>
                  <div className="h-48 bg-gray-200 rounded"></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      }
    >
      <StaffDetailsContent staffId={resolvedParams.id} />
    </Suspense>
  )
}
