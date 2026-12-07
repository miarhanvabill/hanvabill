"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { usePermissions } from "@/hooks/use-permissions"
import {
  LayoutDashboard,
  Users,
  Calendar,
  Scissors,
  UserCheck,
  Package,
  Cog,
  Star,
  BarChart3,
  Settings,
  ChevronLeft,
  ChevronRight,
  Crown,
  HelpCircle,
  ShoppingCart,
  FileText,
  MessageSquare,
} from "lucide-react"

const menuItems = [
  {
    title: "Dashboard",
    href: "/",
    icon: LayoutDashboard,
    description: "Overview & Analytics",
  },
  {
    title: "New Sales",
    href: "/new-sale",
    icon: ShoppingCart,
    description: "Create New Sale",
  },
  {
    title: "Customers",
    href: "/customers",
    icon: Users,
    description: "Customer Management",
  },
  {
    title: "Bookings",
    href: "/bookings",
    icon: Calendar,
    description: "Appointments & Scheduling",
  },
  {
    title: "Services",
    href: "/services",
    icon: Scissors,
    description: "Service Catalog",
  },
  {
    title: "Staff",
    href: "/staff",
    icon: UserCheck,
    description: "Staff Management",
  },
  {
    title: "Inventory",
    href: "/inventory",
    icon: Package,
    description: "Stock & Products",
  },
  {
    title: "Reports",
    href: "/reports",
    icon: FileText,
    description: "Business Reports",
  },
  {
    title: "Manage",
    href: "/manage",
    icon: Cog,
    description: "System Management",
  },
  {
    title: "Reviews",
    href: "/reviews",
    icon: Star,
    description: "Customer Feedback",
  },
  {
    title: "Analytics",
    href: "/analytics",
    icon: BarChart3,
    description: "Reports & Insights",
  },
  {
    title: "Marketing",
    href: "/marketing",
    icon: BarChart3,
    description: "Marketing Campaigns",
  },
  {
    title: "WhatsApp Chat",
    href: "/whatsapp",
    icon: MessageSquare,
    description: "Customer Communications",
  },
  {
    title: "Settings",
    href: "/settings",
    icon: Settings,
    description: "System Configuration",
  },
]

export default function Sidebar() {
  const [isCollapsed, setIsCollapsed] = useState(false)
  const pathname = usePathname()
  const { canAccessRoute, isLoading } = usePermissions()

  const isActive = (href: string) => {
    if (href === "/") {
      return pathname === "/"
    }
    return pathname.startsWith(href)
  }

  // Filter menu items based on active user's permissions
  const visibleMenuItems = menuItems.filter((item) => canAccessRoute(item.href))

  return (
    <div
      className={cn(
        "h-screen bg-white border-r border-gray-200 transition-all duration-300 shadow-lg flex flex-col",
        isCollapsed ? "w-16" : "w-64",
      )}
    >
      {/* Header */}
      <div
        className={cn(
          "flex items-center border-b border-gray-200 bg-gray-50 flex-shrink-0 h-16",
          isCollapsed ? "justify-center px-2" : "justify-between px-4",
        )}
      >
        {!isCollapsed && (
          <div className="flex items-center gap-3 min-w-0">
            <img src="/logo-icon.png" alt="Hanva Logo" className="w-8 h-8 object-contain shrink-0" />
            <div className="min-w-0">
              <h1 className="text-base font-bold text-black leading-tight truncate">Hanva Billing</h1>
              <p className="text-xs text-gray-600 truncate max-w-[150px]">Hanva Technologies Pvt. Ltd.</p>
            </div>
          </div>
        )}
        <button
          onClick={() => setIsCollapsed(!isCollapsed)}
          title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="p-1.5 rounded-lg hover:bg-gray-200 text-black transition-colors shrink-0"
        >
          {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Navigation */}
      <nav className={cn("flex-1 bg-white overflow-y-auto", isCollapsed ? "px-2 py-3" : "p-3")}>
        <ul className="space-y-1">
          {visibleMenuItems.map((item) => {
            const Icon = item.icon
            const active = isActive(item.href)

            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  title={isCollapsed ? item.title : undefined}
                  className={cn(
                    "flex items-center rounded-lg transition-all duration-200 group",
                    isCollapsed ? "justify-center w-10 h-10 mx-auto" : "gap-3 px-3 py-2",
                    active
                      ? "bg-slate-800 text-white shadow-sm"
                      : "text-gray-700 hover:bg-gray-100 hover:text-gray-900",
                  )}
                >
                  <Icon className={cn("w-5 h-5 flex-shrink-0", active ? "text-white" : "text-gray-600")} />
                  {!isCollapsed && (
                    <div className="flex-1 min-w-0">
                      <div className={cn("font-medium text-sm leading-tight", active ? "text-white" : "text-gray-700")}>
                        {item.title}
                      </div>
                      <div className={cn("text-xs opacity-70 truncate", active ? "text-white" : "text-gray-500")}>
                        {item.description}
                      </div>
                    </div>
                  )}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>

      {/* Footer */}
      <div className={cn("border-t border-gray-200 bg-white flex-shrink-0", isCollapsed ? "p-2" : "px-4 py-3")}>
        <Link
          href="/support"
          title={isCollapsed ? "Help & Support" : undefined}
          className={cn(
            "flex items-center text-gray-700 hover:text-black hover:bg-gray-100 rounded-lg text-sm transition-colors",
            isCollapsed ? "justify-center w-10 h-10 mx-auto" : "gap-2.5 px-2 py-1.5",
          )}
        >
          <HelpCircle className="w-4 h-4 shrink-0" />
          {!isCollapsed && <span>Help &amp; Support</span>}
        </Link>
      </div>
    </div>
  )
}
