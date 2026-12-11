"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { PageHeader } from "@/components/page-header"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { toast } from "@/hooks/use-toast"
import {
  Settings,
  Package,
  ShoppingBag,
  Upload,
  Download,
  Tags,
  Truck,
  BarChart3,
  Search, ChevronRight, X,
  Users,
  IndianRupee,
  Shield,
  TrendingUp,
  Calendar,
  Star,
  Bell,
  Zap,
  CreditCard,
  MessageSquare,
  Ticket,
  Gift,
  Crown,
  History, CheckCircle,
  Wallet,
  FileText,
  Store,
  Globe,
  Share2,
} from "lucide-react"

interface ManageSection {
  title: string
  description: string
  icon: any
  href: string
  color: string
  badge?: boolean
}

const catalogSections: ManageSection[] = [
  {
    title: "Services",
    description:
      "Add, edit, and update the services you offer, which will display in your online menu and reflect in billing, ensuring easy management and organization.",
    icon: Settings,
    href: "/services",
    color: "bg-blue-50 text-blue-600",
  },
  {
    title: "Packages",
    description: "Create and manage service bundles to provide clients with great value and options.",
    icon: ShoppingBag,
    href: "/manage/packages",
    color: "bg-green-50 text-green-600",
  },
  {
    title: "Import and Export",
    description: "Quickly import and export customer, service, product, and booking data for efficient management.",
    icon: Upload,
    href: "/manage/import-export",
    color: "bg-purple-50 text-purple-600",
  },
]

const inventorySections: ManageSection[] = [
  {
    title: "Products",
    description:
      "Keep track of your products and stock, ensuring everything is well-stocked and organized. You can also add, edit, and update products available for sale both online and in-store.",
    icon: Package,
    href: "/manage/products",
    color: "bg-orange-50 text-orange-600",
  },
  {
    title: "Product Category",
    description: "Helps you monitor and manage all stock details, ensuring proper organization and availability.",
    icon: Tags,
    href: "/manage/categories",
    color: "bg-pink-50 text-pink-600",
  },
  {
    title: "Inventory Receipts",
    description:
      "Track incoming stock with product details, quantities, suppliers, and dates to keep your inventory updated and organized.",
    icon: Download,
    href: "/manage/receipts",
    color: "bg-cyan-50 text-cyan-600",
  },
  {
    title: "Inventory Adjustments",
    description:
      "Easily update stock levels to account for damages, losses, or corrections, ensuring accurate inventory management.",
    icon: BarChart3,
    href: "/manage/adjustments",
    color: "bg-yellow-50 text-yellow-600",
  },
  {
    title: "Vendors",
    description:
      "Easily update stock levels to account for damages, losses, or corrections, ensuring accurate inventory management.",
    icon: Truck,
    href: "/manage/vendors",
    color: "bg-indigo-50 text-indigo-600",
  },
  {
    title: "Auto Product Consumption",
    description:
      "Automatically deduct products from inventory based on bookings or services rendered for real-time stock updates and preventing shortages.",
    icon: Settings,
    href: "/manage/auto-consumption",
    color: "bg-red-50 text-red-600",
  },
]

const staffSections: ManageSection[] = [
  {
    title: "Staff Management",
    description:
      "Track employee details, schedules, and salary information. You can also manage app access, edit their data, assign roles, and reorder employees as needed.",
    icon: Users,
    href: "/manage/staff",
    color: "bg-blue-50 text-blue-600",
  },
  {
    title: "Commission Profiles",
    description: "Define and manage commission structures for your team based on sales and performance.",
    icon: IndianRupee,
    href: "/manage/commissions",
    color: "bg-green-50 text-green-600",
  },
  {
    title: "Payroll Management",
    description: "Generate automated monthly payroll runs, calculate staff commissions, base salaries, and track payouts.",
    icon: IndianRupee,
    href: "/manage/payroll",
    color: "bg-emerald-50 text-emerald-600",
    badge: true,
  },
  {
    title: "Roles & Permissions",
    description: "Set different access levels for staff, ensuring everyone has the right permissions for their roles.",
    icon: Shield,
    href: "/user-management",
    color: "bg-purple-50 text-purple-600",
  },
  {
    title: "Attendance & Time Tracking",
    description: "Mark daily staff check-ins, check-outs, and monitor attendance history to track working hours.",
    icon: Calendar,
    href: "/attendance",
    color: "bg-teal-50 text-teal-600",
    badge: true,
  },
  {
    title: "Staff Revenue Goals",
    description: "Set clear revenue targets for staff to encourage performance and growth.",
    icon: TrendingUp,
    href: "/manage/goals",
    color: "bg-orange-50 text-orange-600",
    badge: true,
  },
  {
    title: "Staff Availability",
    description: "Easily set and manage staff availability to optimize scheduling.",
    icon: Calendar,
    href: "/manage/availability",
    color: "bg-pink-50 text-pink-600",
  },
]

const billingSections: ManageSection[] = [
  {
    title: "Advanced Billing Reports",
    description: "Deep dive into financial reports, revenue streams, and detailed billing analytics.",
    icon: BarChart3,
    href: "/billing/advanced-reports",
    color: "bg-emerald-50 text-emerald-600",
  },
  {
    title: "Billing Reminders",
    description: "Configure and manage automated payment reminders for outstanding customer invoices.",
    icon: Bell,
    href: "/billing/reminders",
    color: "bg-orange-50 text-orange-600",
  },
  {
    title: "Invoice Templates",
    description: "Customize the look and feel of your customer invoices, receipts, and billing documents.",
    icon: FileText,
    href: "/billing/templates",
    color: "bg-blue-50 text-blue-600",
  },
]

const retentionSections: ManageSection[] = [
  {
    title: "Refer & Earn Program",
    description: "Turn clients into promoters with WhatsApp 1-click referrals for first-time visitors.",
    icon: Share2,
    href: "/manage/referral-program",
    color: "bg-emerald-50 text-emerald-600",
    badge: true,
  },
  {
    title: "Coupons",
    description: "Create and manage discount coupons to boost sales and attract more clients.",
    icon: Ticket,
    href: "/manage/coupons",
    color: "bg-yellow-50 text-yellow-600",
  },
  {
    title: "Loyalty Program",
    description: "Reward loyal customers with points and cashback, encouraging repeat visits.",
    icon: Star,
    href: "/manage/loyalty",
    color: "bg-blue-50 text-blue-600",
  },
  {
    title: "Gift Cards",
    description:
      "Offer gift cards as a great gifting option for customers, helping to market your business and provide a convenient gift choice.",
    icon: Gift,
    href: "/manage/gift-cards",
    color: "bg-green-50 text-green-600",
    badge: true,
  },
  {
    title: "Membership",
    description: "Offer membership plans with exclusive benefits for returning clients.",
    icon: Crown,
    href: "/manage/memberships",
    color: "bg-purple-50 text-purple-600",
  },
  {
    title: "Loyalty Transactions",
    description: "Track all transactions made using loyalty points for accurate customer rewards.",
    icon: History,
    href: "/manage/loyalty-transactions",
    color: "bg-orange-50 text-orange-600",
  },
  {
    title: "Wallets",
    description: "Track customer wallet balances and transactions, with options to easily add or deduct amounts.",
    icon: Wallet,
    href: "/manage/wallet",
    color: "bg-pink-50 text-pink-600",
  },
]

const miscellaneousSections: ManageSection[] = [
  {
    title: "Resource Availability",
    description:
      "Check the availability of staff, rooms, and equipment in real-time to optimize scheduling and ensure seamless operations.",
    icon: Zap,
    href: "/manage/resources",
    color: "bg-cyan-50 text-cyan-600",
    badge: true,
  },
  {
    title: "Cash Registers",
    description:
      "Manage and track your salon's point-of-sale (POS) systems. View transactions, monitor cash flow, and ensure accurate financial records for smooth operations.",
    icon: CreditCard,
    href: "/cash-registers",
    color: "bg-indigo-50 text-indigo-600",
    badge: true,
  },
  {
    title: "Digital Forms Builder",
    description:
      "Create custom digital forms, questionnaires, and consent agreements using a drag-and-drop builder to collect structured data from your customers.",
    icon: FileText,
    href: "/manage/forms-builder",
    color: "bg-emerald-50 text-emerald-600",
    badge: true,
  },
  {
    title: "Invoices",
    description: "Manage, track, and send GST-compliant invoices to customers.",
    icon: FileText,
    href: "/invoices",
    color: "bg-blue-50 text-blue-600",
  },
  {
    title: "Expenses",
    description: "Track and categorize salon business expenses.",
    icon: FileText,
    href: "/expenses",
    color: "bg-red-50 text-red-600",
  },
  {
    title: "Enquiries",
    description: "Manage prospective customer leads and enquiries.",
    icon: Users,
    href: "/enquiry",
    color: "bg-purple-50 text-purple-600",
  },
  {
    title: "Appointments (Alternative)",
    description: "View and manage appointments in an alternative list format.",
    icon: Calendar,
    href: "/appointments",
    color: "bg-teal-50 text-teal-600",
  },
  {
    title: "To-Dos & Tasks",
    description: "Keep track of daily tasks and internal reminders.",
    icon: CheckCircle,
    href: "/todos",
    color: "bg-green-50 text-green-600",
  },
  {
    title: "Hanva University",
    description: "Access training materials, help guides, and software documentation.",
    icon: Users,
    href: "/university",
    color: "bg-orange-50 text-orange-600",
  },
  {
    title: "Consent Forms",
    description:
      "Securely stores customer consents for services, policies, and marketing, ensuring compliance and trust.",
    icon: FileText,
    href: "/forms",
    color: "bg-red-50 text-red-600",
    badge: true,
  },
]

const integrationSections: ManageSection[] = [
  {
    title: "WhatsApp Configuration",
    description:
      "Configure your entire Meta WhatsApp integration directly from Hanva, and manage details about your WhatsApp setup, plan, and billing.",
    icon: MessageSquare,
    href: "/manage/whatsapp-config",
    color: "bg-green-50 text-green-600",
  },
  {
    title: "Payment Configuration",
    description: "Connect your preferred payment gateway to accept online payments with ease.",
    icon: CreditCard,
    href: "/manage/payment-config",
    color: "bg-blue-50 text-blue-600",
    badge: true,
  },
]

const reportsSections: ManageSection[] = [
  {
    title: "Store Performance",
    description: "Comprehensive analytics and performance metrics for the store, including revenue growth, leaderboards, and quarterly results.",
    icon: BarChart3,
    href: "/manage/store-performance",
    color: "bg-indigo-50 text-indigo-600",
    badge: true,
  }
]

const storeOnlineSections: ManageSection[] = [
  {
    title: "Plans & Billing",
    description:
      "View your subscription plan details, track payments, see what's included in your plan, and upgrade as needed for smooth billing.",
    icon: FileText,
    href: "/manage/billing",
    color: "bg-purple-50 text-purple-600",
  },
  {
    title: "Store Settings",
    description:
      "Add business details, set tax preferences, manage availability, update your address, and include descriptions and review links. This ensures your online and offline presence is fully customized.",
    icon: Store,
    href: "/manage/store-settings",
    color: "bg-orange-50 text-orange-600",
  },
  {
    title: "Mini Website",
    description:
      "Create and manage your smart link, which acts like your own website. Showcase services, products, and packages, allowing customers to book directly online and enhancing availability across platforms.",
    icon: Globe,
    href: "/manage/mini-website",
    color: "bg-cyan-50 text-cyan-600",
  },
]

const additionalSections: ManageSection[] = [
  {
    title: "Review Questions",
    description: "View customer feedback to improve services and attract new clients.",
    icon: Star,
    href: "/reviews",
    color: "bg-yellow-50 text-yellow-600",
  },
  {
    title: "Notification Center",
    description:
      "Manage your notifications effortlessly. View the history of all notifications, check their delivery status, and enable or disable notification channels to control how updates are received.",
    icon: Bell,
    href: "/notifications",
    color: "bg-red-50 text-red-600",
  },
]

export default function ManagePage() {
  const [searchQuery, setSearchQuery] = useState("")
  const router = useRouter()

  const handleCardClick = (section: any) => {
    // Navigate to the appropriate route
    if (section.href) {
      router.push(section.href)
    } else {
      // For sections without specific routes, show a coming soon message
      toast({
        title: "Coming Soon",
        description: `${section.title} functionality will be available soon.`,
        variant: "default",
      })
    }
  }

  const [activeGroup, setActiveGroup] = useState<string>("all")

  const sectionGroups = [
    { id: "catalogue", label: "Catalogue", items: catalogSections },
    { id: "inventory", label: "Inventory", items: inventorySections },
    { id: "staff", label: "Staff", items: staffSections },
    { id: "billing", label: "Billing & Finance", items: billingSections },
    { id: "retention", label: "Retention", items: retentionSections },
    { id: "store", label: "Store & Online", items: storeOnlineSections },
    { id: "integrations", label: "Integrations", items: integrationSections },
    { id: "reports", label: "Reports & Analytics", items: reportsSections },
    { id: "misc", label: "Miscellaneous", items: miscellaneousSections },
    { id: "more", label: "Additional", items: additionalSections },
  ]

  const allSections = sectionGroups.flatMap((g) => g.items)

  const filteredSections = allSections.filter(
    (section) =>
      section.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      section.description.toLowerCase().includes(searchQuery.toLowerCase()),
  )

  const renderSectionCard = (section: ManageSection) => {
    const Icon = section.icon
    return (
      <Card
        key={section.title}
        className="py-0 gap-0 shadow-sm hover:shadow-md hover:border-slate-300 transition-all duration-150 cursor-pointer group bg-white"
        onClick={() => handleCardClick(section)}
      >
        <CardContent className="p-4 flex items-start gap-3.5">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${section.color}`}>
            <Icon className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="font-semibold text-sm text-gray-900 truncate">{section.title}</h3>
                {section.badge && (
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0 shrink-0">
                    New
                  </Badge>
                )}
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
            </div>
            <p className="text-xs text-muted-foreground mt-1 line-clamp-2 leading-relaxed">
              {section.description}
            </p>
          </div>
        </CardContent>
      </Card>
    )
  }

  const visibleGroups =
    activeGroup === "all"
      ? sectionGroups
      : sectionGroups.filter((g) => g.id === activeGroup)

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-6">
      {/* Header + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Manage</h1>
          <p className="text-sm text-muted-foreground">
            Operations, catalog, inventory, billing &amp; growth tools
          </p>
        </div>
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground w-4 h-4" />
          <Input
            placeholder="Search tools & settings..."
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
      </div>

      {/* Category Filter Pills */}
      {!searchQuery && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <Button
            variant={activeGroup === "all" ? "default" : "outline"}
            size="sm"
            className="h-7 px-3 text-xs rounded-full shrink-0"
            onClick={() => setActiveGroup("all")}
          >
            All ({allSections.length})
          </Button>
          {sectionGroups.map((g) => (
            <Button
              key={g.id}
              variant={activeGroup === g.id ? "default" : "outline"}
              size="sm"
              className="h-7 px-3 text-xs rounded-full shrink-0"
              onClick={() => setActiveGroup(activeGroup === g.id ? "all" : g.id)}
            >
              {g.label}
            </Button>
          ))}
        </div>
      )}

      {searchQuery ? (
        <div className="space-y-3">
          <p className="text-xs font-medium text-muted-foreground">
            {filteredSections.length} {filteredSections.length === 1 ? "result" : "results"} for &ldquo;{searchQuery}&rdquo;
          </p>
          {filteredSections.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredSections.map(renderSectionCard)}
            </div>
          ) : (
            <Card className="py-0 gap-0 shadow-sm">
              <CardContent className="p-10 text-center text-sm text-muted-foreground">
                No tools matched &ldquo;{searchQuery}&rdquo;.
              </CardContent>
            </Card>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {visibleGroups.map((group) => (
            <section key={group.id} className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                  {group.label}
                </h2>
                <span className="text-xs text-muted-foreground">{group.items.length} tools</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {group.items.map(renderSectionCard)}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
