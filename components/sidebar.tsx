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
  HelpCircle,
  ShoppingCart,
  FileText,
  MessageSquare,
  Megaphone,
} from "lucide-react"

interface MenuItem {
  title: string
  href: string
  icon: any
  description: string
}

interface MenuSection {
  label: string
  items: MenuItem[]
}

const menuSections: MenuSection[] = [
  {
    label: "Core",
    items: [
      { title: "Dashboard", href: "/", icon: LayoutDashboard, description: "Overview & Analytics" },
      { title: "New Sales", href: "/new-sale", icon: ShoppingCart, description: "Create New Sale" },
      { title: "Bookings", href: "/bookings", icon: Calendar, description: "Appointments & Scheduling" },
      { title: "Customers", href: "/customers", icon: Users, description: "Customer Management" },
    ],
  },
  {
    label: "Catalog & Team",
    items: [
      { title: "Services", href: "/services", icon: Scissors, description: "Service Catalog" },
      { title: "Staff", href: "/staff", icon: UserCheck, description: "Staff Management" },
      { title: "Inventory", href: "/inventory", icon: Package, description: "Stock & Products" },
    ],
  },
  {
    label: "Insights & Growth",
    items: [
      { title: "Reports", href: "/reports", icon: FileText, description: "Business Reports" },
      { title: "Analytics", href: "/analytics", icon: BarChart3, description: "Reports & Insights" },
      { title: "Marketing", href: "/marketing", icon: Megaphone, description: "Marketing Campaigns" },
      { title: "Reviews", href: "/reviews", icon: Star, description: "Customer Feedback" },
      { title: "WhatsApp Chat", href: "/whatsapp", icon: MessageSquare, description: "Customer Communications" },
    ],
  },
  {
    label: "System",
    items: [
      { title: "Manage", href: "/manage", icon: Cog, description: "System Management" },
      { title: "Settings", href: "/settings", icon: Settings, description: "System Configuration" },
    ],
  },
]

export default function Sidebar() {
  const [isCollapsed, setIsCollapsed] = useState(false)
  const pathname = usePathname()
  const { canAccessRoute } = usePermissions()

  const isActive = (href: string) => {
    if (href === "/") {
      return pathname === "/"
    }
    return pathname.startsWith(href)
  }

  const visibleSections = menuSections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => canAccessRoute(item.href)),
    }))
    .filter((section) => section.items.length > 0)

  return (
    <aside
      className={cn(
        "h-screen bg-white border-r border-slate-200/80 transition-all duration-200 flex flex-col select-none",
        isCollapsed ? "w-16" : "w-64",
      )}
    >
      {/* Header */}
      <div
        className={cn(
          "flex items-center border-b border-slate-200/80 bg-slate-50/60 flex-shrink-0 h-16",
          isCollapsed ? "justify-center px-2" : "justify-between px-4",
        )}
      >
        {!isCollapsed && (
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <img src="/logo-icon.png" alt="Hanva Logo" className="w-8 h-8 object-contain shrink-0" />
            <div className="min-w-0">
              <h1 className="text-base font-bold text-slate-900 leading-tight truncate">Hanva Billing</h1>
              <p className="text-xs text-slate-500 truncate max-w-[150px]">Hanva Technologies Pvt. Ltd.</p>
            </div>
          </Link>
        )}
        <button
          onClick={() => setIsCollapsed(!isCollapsed)}
          title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-600 hover:text-slate-900 transition-colors shrink-0"
        >
          {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Navigation */}
      <nav className={cn("flex-1 bg-white overflow-y-auto", isCollapsed ? "px-2 py-3" : "px-3 py-3")}>
        <div className={cn(isCollapsed ? "space-y-1.5" : "space-y-4")}>
          {visibleSections.map((section) => (
            <div key={section.label}>
              {!isCollapsed && (
                <p className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {section.label}
                </p>
              )}
              <ul className="space-y-0.5">
                {section.items.map((item) => {
                  const Icon = item.icon
                  const active = isActive(item.href)

                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        title={isCollapsed ? item.title : item.description}
                        className={cn(
                          "flex items-center rounded-lg transition-colors duration-150 group",
                          isCollapsed ? "justify-center w-10 h-10 mx-auto" : "gap-3 px-3 py-2",
                          active
                            ? "bg-slate-900 text-white shadow-xs"
                            : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                        )}
                      >
                        <Icon
                          className={cn(
                            "w-[18px] h-[18px] flex-shrink-0 transition-colors",
                            active ? "text-white" : "text-slate-500 group-hover:text-slate-900",
                          )}
                        />
                        {!isCollapsed && (
                          <span className={cn("text-sm font-medium truncate", active ? "text-white" : "")}>
                            {item.title}
                          </span>
                        )}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      </nav>

      {/* Footer */}
      <div className={cn("border-t border-slate-200/80 bg-white flex-shrink-0", isCollapsed ? "p-2" : "px-3 py-2.5")}>
        <Link
          href="/support"
          title={isCollapsed ? "Help & Support" : "Get help & documentation"}
          className={cn(
            "flex items-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg text-sm font-medium transition-colors",
            isCollapsed ? "justify-center w-10 h-10 mx-auto" : "gap-3 px-3 py-2",
          )}
        >
          <HelpCircle className="w-[18px] h-[18px] shrink-0 text-slate-500" />
          {!isCollapsed && <span>Help &amp; Support</span>}
        </Link>
      </div>
    </aside>
  )
}
