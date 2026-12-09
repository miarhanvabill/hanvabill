"use client"

import { useState } from "react"
import { PageHeader } from "@/components/page-header"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Calendar,
  Package,
  IndianRupee,
  TrendingUp,
  Users,
  MessageCircle,
  UserCheck,
  BarChart3,
  PieChart,
  LineChart,
  HelpCircle, Search, X, ChevronRight,
  FileText,
  CreditCard,
  ShoppingCart,
} from "lucide-react"
import Link from "next/link"

const reportCategories = [
  { name: "All Reports", active: true },
  { name: "Booking", active: false },
  { name: "Inventory", active: false },
  { name: "Financial Overview", active: false },
  { name: "Sales Performance", active: false },
  { name: "Staff Performance", active: false },
  { name: "Enquiry", active: false },
  { name: "Customer Engagement", active: false },
]

const reports = [
  {
    title: "Booking",
    description: "Records details of each booking, including the customer, services, and total sales.",
    icon: Calendar,
    href: "/reports/booking",
    color: "bg-blue-50 text-blue-600",
    category: "Booking",
  },
  {
    title: "Product Stock Summary",
    description:
      "An overview of current inventory, stock movements, and availability to ensure timely restocking and efficient management.",
    icon: Package,
    href: "/reports/product-stock",
    color: "bg-green-50 text-green-600",
    category: "Inventory",
  },
  {
    title: "Inventory",
    description:
      "Get detailed insights into your stock levels, including received, used, and adjusted inventory, to monitor and manage your resources effectively.",
    icon: BarChart3,
    href: "/reports/inventory",
    color: "bg-purple-50 text-purple-600",
    category: "Inventory",
  },
  {
    title: "Inventory Adjustments",
    description: "Tracks stock changes, ensuring accuracy and reducing losses.",
    icon: TrendingUp,
    href: "/reports/inventory-adjustments",
    color: "bg-orange-50 text-orange-600",
    category: "Inventory",
  },
  {
    title: "Summary",
    description:
      "A concise snapshot of the business's financial health, showing key metrics like revenue, expenses, and profit.",
    icon: PieChart,
    href: "/reports/summary",
    color: "bg-pink-50 text-pink-600",
    category: "Financial Overview",
  },
  {
    title: "Daily Revenue",
    description: "Daily revenue totals, including tips, outstanding balances, and collected payments.",
    icon: IndianRupee,
    href: "/reports/daily-revenue",
    color: "bg-cyan-50 text-cyan-600",
    category: "Financial Overview",
  },
  {
    title: "Payment By Source",
    description: "Breakdown of income by payment methods (e.g. cash, card, online payments).",
    icon: LineChart,
    href: "/reports/payment-source",
    color: "bg-yellow-50 text-yellow-600",
    category: "Financial Overview",
  },
  {
    title: "Sales Report",
    description: "Comprehensive analysis of sales performance, trends, and product popularity.",
    icon: ShoppingCart,
    href: "/reports/sales",
    color: "bg-emerald-50 text-emerald-600",
    category: "Sales Performance",
  },
  {
    title: "Revenue Analysis",
    description: "Detailed breakdown of revenue streams and performance metrics over time.",
    icon: CreditCard,
    href: "/reports/revenue-analysis",
    color: "bg-violet-50 text-violet-600",
    category: "Sales Performance",
  },
  {
    title: "Staff Performance",
    description:
      "Individual staff metrics including bookings handled, revenue generated, and customer satisfaction ratings.",
    icon: UserCheck,
    href: "/reports/staff-performance",
    color: "bg-indigo-50 text-indigo-600",
    category: "Staff Performance",
  },
  {
    title: "Staff Productivity",
    description: "Track staff efficiency, working hours, and performance indicators.",
    icon: Users,
    href: "/reports/staff-productivity",
    color: "bg-rose-50 text-rose-600",
    category: "Staff Performance",
  },
  {
    title: "Staff Commissions",
    description: "Calculate and track commission payouts based on daily, weekly, or monthly sales.",
    icon: Users,
    href: "/reports/staff-commission",
    color: "bg-cyan-50 text-cyan-600",
    category: "Staff Performance",
  },
  {
    title: "Customer Analytics",
    description: "Detailed customer insights including demographics, visit frequency, and spending patterns.",
    icon: Users,
    href: "/reports/customer-analytics",
    color: "bg-red-50 text-red-600",
    category: "Customer Engagement",
  },
  {
    title: "Customer Retention",
    description: "Analysis of customer loyalty, repeat visits, and retention strategies effectiveness.",
    icon: TrendingUp,
    href: "/reports/customer-retention",
    color: "bg-teal-50 text-teal-600",
    category: "Customer Engagement",
  },
  {
    title: "Enquiry Report",
    description: "Track and analyze customer enquiries, conversion rates, and lead sources.",
    icon: MessageCircle,
    href: "/reports/enquiry",
    color: "bg-amber-50 text-amber-600",
    category: "Enquiry",
  },
  {
    title: "Lead Conversion",
    description: "Monitor lead generation sources and conversion effectiveness across channels.",
    icon: FileText,
    href: "/reports/lead-conversion",
    color: "bg-lime-50 text-lime-600",
    category: "Enquiry",
  },
]

export default function ReportsPage() {
  const [activeCategory, setActiveCategory] = useState("All Reports")
  const [searchQuery, setSearchQuery] = useState("")

  const filteredReports = reports.filter((report) => {
    const matchesCategory = activeCategory === "All Reports" || report.category === activeCategory
    const q = searchQuery.trim().toLowerCase()
    const matchesSearch =
      !q ||
      report.title.toLowerCase().includes(q) ||
      report.description.toLowerCase().includes(q) ||
      report.category.toLowerCase().includes(q)
    return matchesCategory && matchesSearch
  })

  const getCategoryCount = (categoryName: string) => {
    if (categoryName === "All Reports") return reports.length
    return reports.filter((report) => report.category === categoryName).length
  }

  const quickAccessHrefs = [
    "/reports/daily-revenue",
    "/reports/sales",
    "/reports/staff-performance",
    "/reports/staff-commission",
  ]
  const quickAccessReports = reports.filter((r) => quickAccessHrefs.includes(r.href))

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-6">
      {/* Header + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reports</h1>
          <p className="text-sm text-muted-foreground">
            Track revenue, bookings, staff performance &amp; inventory across your salon
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground w-4 h-4" />
            <Input
              placeholder="Search reports..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-8 h-9 bg-white"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <Link href="/support" className="shrink-0">
            <Button variant="outline" size="sm" className="h-9 gap-1.5 bg-white">
              <HelpCircle className="w-4 h-4" />
              <span className="hidden md:inline">Help</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Quick Access Strip */}
      {activeCategory === "All Reports" && !searchQuery && quickAccessReports.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {quickAccessReports.map((report) => {
            const Icon = report.icon
            return (
              <Link key={report.href} href={report.href}>
                <Card variant="neumorphic" className="cursor-pointer group">
                  <CardContent className="p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${report.color}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-gray-900 truncate">{report.title}</p>
                        <p className="text-[11px] text-muted-foreground truncate">Quick access</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
                  </CardContent>
                </Card>
              </Link>
            )
          })}
        </div>
      )}

      {/* Category Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {reportCategories.map((category) => (
          <Button
            key={category.name}
            variant={category.name === activeCategory ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveCategory(category.name)}
            className="h-7 px-3 text-xs rounded-full shrink-0"
          >
            {category.name} ({getCategoryCount(category.name)})
          </Button>
        ))}
      </div>

      {/* Reports Grid */}
      {filteredReports.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredReports.map((report) => {
            const Icon = report.icon
            return (
              <Link key={report.title} href={report.href}>
                <Card className="py-0 gap-0 shadow-sm hover:shadow-md hover:border-slate-300 transition-all duration-150 cursor-pointer h-full group bg-white">
                  <CardContent className="p-4 flex items-start gap-3.5">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${report.color}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-semibold text-sm text-gray-900 truncate group-hover:text-blue-600 transition-colors">
                          {report.title}
                        </h3>
                        <ChevronRight className="w-4 h-4 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                      </div>
                      <span className="inline-block text-[10px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full mt-1">
                        {report.category}
                      </span>
                      <p className="text-xs text-muted-foreground mt-1.5 line-clamp-2 leading-relaxed">
                        {report.description}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            )
          })}
        </div>
      ) : (
        <Card className="py-0 gap-0 shadow-sm">
          <CardContent className="p-10 text-center">
            <FileText className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <h3 className="text-base font-semibold text-gray-900 mb-1">No Reports Found</h3>
            <p className="text-xs text-muted-foreground mb-4">
              No reports matched your current filter or search.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setActiveCategory("All Reports")
                setSearchQuery("")
              }}
            >
              Reset Filters
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
