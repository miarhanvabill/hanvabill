"use client"

import type React from "react"
import { useState, useEffect, useCallback, useMemo } from "react"
import Link from "next/link"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { PageLoader } from "@/components/ui/page-loader"
import { useToast } from "@/hooks/use-toast"
import { useRealTimeSync } from "@/lib/websocket"
import { formatCurrency } from "@/lib/currency"
import {
  Plus,
  Search,
  RefreshCw,
  Settings,
  CheckCircle,
  TrendingUp,
  Edit,
  Trash2,
  Eye,
  Activity,
  ArrowLeft,
  Download,
  ArrowRight,
  Zap,
} from "lucide-react"

import {
  getAutoConsumptionRules,
  getConsumptionLogs,
  getConsumptionStats,
  createAutoConsumptionRule,
  updateAutoConsumptionRule,
  deleteAutoConsumptionRule,
  toggleRuleStatus,
  getAvailableServices,
  getAvailableProducts,
} from "@/app/actions/auto-consumption"
import type {
  AutoConsumptionRule,
  ConsumptionLog,
  ConsumptionStats,
} from "@/types/auto-consumption"

export default function AutoConsumptionPage() {
  const [rules, setRules] = useState<AutoConsumptionRule[]>([])
  const [logs, setLogs] = useState<ConsumptionLog[]>([])
  const [stats, setStats] = useState<ConsumptionStats | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState("")
  const [logSearch, setLogSearch] = useState("")
  const [filterStatus, setFilterStatus] = useState<"all" | "active" | "inactive">("all")
  const [filterType, setFilterType] = useState<"all" | "automatic" | "manual" | "conditional">("all")
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingRule, setEditingRule] = useState<AutoConsumptionRule | null>(null)
  const [selectedRule, setSelectedRule] = useState<AutoConsumptionRule | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [availableServices, setAvailableServices] = useState<Array<{ id: string; name: string }>>([])
  const [availableProducts, setAvailableProducts] = useState<Array<{ id: string; name: string; unit: string }>>([])

  const { toast } = useToast()
  const { isConnected, subscribe, broadcast } = useRealTimeSync([
    "auto_consumption_update",
    "consumption_triggered",
    "rule_status_change",
  ])

  const loadData = useCallback(async () => {
    setIsLoading(true)
    try {
      const [rulesData, logsData, statsData, servicesData, productsData] = await Promise.all([
        getAutoConsumptionRules(),
        getConsumptionLogs(),
        getConsumptionStats(),
        getAvailableServices(),
        getAvailableProducts(),
      ])

      setRules(rulesData)
      setLogs(logsData)
      setStats(statsData)
      setAvailableServices(servicesData)
      setAvailableProducts(productsData)
    } catch {
      toast({
        title: "Error",
        description: "Failed to load auto-consumption data",
        variant: "destructive",
      })
    } finally {
      setIsLoading(false)
    }
  }, [toast])

  const handleRefresh = useCallback(async () => {
    setRefreshing(true)
    await loadData()
    setRefreshing(false)
    toast({
      title: "Data Refreshed",
      description: "Auto-consumption data has been updated",
    })
  }, [loadData, toast])

  useEffect(() => {
    subscribe("auto_consumption_update", (event) => {
      const updatedRule = event.data
      setRules((prev) => prev.map((rule) => (rule.id === updatedRule.id ? { ...rule, ...updatedRule } : rule)))
      toast({
        title: "Rule Updated",
        description: `${updatedRule.name} has been updated`,
      })
    })

    subscribe("consumption_triggered", (event) => {
      const newLog = event.data
      setLogs((prev) => [newLog, ...prev])
      toast({
        title: "Consumption Triggered",
        description: `${newLog.productConsumed} consumed for ${newLog.customerName}`,
      })
    })

    subscribe("rule_status_change", (event) => {
      const { ruleId, isActive } = event.data
      setRules((prev) => prev.map((rule) => (rule.id === ruleId ? { ...rule, isActive } : rule)))
    })
  }, [subscribe, toast])

  useEffect(() => {
    loadData()
  }, [loadData])

  const filteredRules = useMemo(() => {
    return rules.filter((rule) => {
      const q = searchTerm.toLowerCase()
      const matchesSearch =
        !q ||
        (rule.name || "").toLowerCase().includes(q) ||
        (rule.serviceName || "").toLowerCase().includes(q) ||
        (rule.productName || "").toLowerCase().includes(q)

      const matchesStatus =
        filterStatus === "all" ||
        (filterStatus === "active" && rule.isActive) ||
        (filterStatus === "inactive" && !rule.isActive)

      const matchesType = filterType === "all" || rule.triggerType === filterType

      return matchesSearch && matchesStatus && matchesType
    })
  }, [rules, searchTerm, filterStatus, filterType])

  const filteredLogs = useMemo(() => {
    const q = logSearch.toLowerCase()
    if (!q) return logs
    return logs.filter(
      (log) =>
        (log.ruleName || "").toLowerCase().includes(q) ||
        (log.customerName || "").toLowerCase().includes(q) ||
        (log.staffName || "").toLowerCase().includes(q) ||
        (log.productConsumed || "").toLowerCase().includes(q)
    )
  }, [logs, logSearch])

  const exportLogsCsv = () => {
    const headers = ["Timestamp", "Rule", "Customer", "Staff", "Product", "Amount", "Unit", "Cost", "Status"]
    const rows = filteredLogs.map((l) => [
      `"${new Date(l.timestamp).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}"`,
      `"${(l.ruleName || "").replace(/"/g, '""')}"`,
      `"${(l.customerName || "").replace(/"/g, '""')}"`,
      `"${(l.staffName || "").replace(/"/g, '""')}"`,
      `"${(l.productConsumed || "").replace(/"/g, '""')}"`,
      l.amount,
      l.unit,
      l.cost,
      l.status,
    ])
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n")
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `consumption-logs-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleToggleRuleStatus = async (ruleId: string, isActive: boolean) => {
    try {
      const result = await toggleRuleStatus(ruleId, isActive)
      if (result.success) {
        setRules((prev) => prev.map((rule) => (rule.id === ruleId ? { ...rule, isActive } : rule)))
        broadcast("rule_status_change", { ruleId, isActive })
        toast({
          title: isActive ? "Rule Activated" : "Rule Deactivated",
          description: result.message,
        })
      } else {
        toast({ title: "Error", description: result.message, variant: "destructive" })
      }
    } catch {
      toast({ title: "Error", description: "Failed to update rule status", variant: "destructive" })
    }
  }

  const handleCreateRule = async (ruleData: {
    name: string
    serviceId: string
    productId: string
    consumptionAmount: number
    unit: string
    triggerType: "automatic" | "manual" | "conditional"
    conditions?: string[]
  }) => {
    try {
      const result = await createAutoConsumptionRule(ruleData)
      if (result.success && result.rule) {
        setRules((prev) => [result.rule!, ...prev])
        setShowCreateModal(false)
        broadcast("auto_consumption_update", result.rule)
        toast({ title: "Rule Created", description: result.message })
        await loadData()
      } else {
        toast({ title: "Error", description: result.message, variant: "destructive" })
      }
    } catch {
      toast({ title: "Error", description: "Failed to create auto-consumption rule", variant: "destructive" })
    }
  }

  const handleDeleteRule = async (ruleId: string) => {
    if (!confirm("Are you sure you want to delete this consumption rule?")) return
    try {
      const result = await deleteAutoConsumptionRule(ruleId)
      if (result.success) {
        setRules((prev) => prev.filter((rule) => rule.id !== ruleId))
        toast({ title: "Rule Deleted", description: result.message })
        await loadData()
      } else {
        toast({ title: "Error", description: result.message, variant: "destructive" })
      }
    } catch {
      toast({ title: "Error", description: "Failed to delete rule", variant: "destructive" })
    }
  }

  const handleUpdateRule = async (ruleId: string, updates: Partial<AutoConsumptionRule>) => {
    try {
      const result = await updateAutoConsumptionRule(ruleId, updates)
      if (result.success) {
        setRules((prev) =>
          prev.map((rule) =>
            rule.id === ruleId ? { ...rule, ...updates, updatedAt: new Date().toISOString() } : rule,
          ),
        )
        setEditingRule(null)
        broadcast("auto_consumption_update", { id: ruleId, ...updates })
        toast({ title: "Rule Updated", description: result.message })
      } else {
        toast({ title: "Error", description: result.message, variant: "destructive" })
      }
    } catch {
      toast({ title: "Error", description: "Failed to update rule", variant: "destructive" })
    }
  }

  if (isLoading) {
    return <PageLoader fullScreen label="Loading auto-consumption rules..." />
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
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Auto Consumption</h1>
            <p className="text-sm text-muted-foreground">
              Automatically deduct salon products whenever linked services are billed
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-xs font-medium text-slate-700">
            <span className={`h-2 w-2 rounded-full ${isConnected ? "bg-emerald-500" : "bg-rose-500"}`} />
            {isConnected ? "Connected" : "Offline"}
          </div>
          <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={handleRefresh} disabled={refreshing}>
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button size="sm" className="h-9 gap-1.5" onClick={() => setShowCreateModal(true)}>
            <Plus className="h-4 w-4" />
            Create Rule
          </Button>
        </div>
      </div>

      {/* Stats Cards */}
      {stats && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card variant="neumorphic">
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Total Rules</p>
                <p className="text-2xl font-bold tracking-tight mt-0.5">{stats.totalRules}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">{stats.activeRules} active</p>
              </div>
              <div className="h-10 w-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                <Settings className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card variant="neumorphic">
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Total Consumptions</p>
                <p className="text-2xl font-bold tracking-tight text-blue-600 mt-0.5">{stats.totalConsumptions}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Avg {stats.avgConsumptionPerService.toFixed(1)} per service
                </p>
              </div>
              <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <Activity className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card variant="neumorphic">
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Total Cost</p>
                <p className="text-2xl font-bold tracking-tight text-emerald-600 mt-0.5">
                  {formatCurrency(stats.totalCost)}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">Product consumption value</p>
              </div>
              <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <TrendingUp className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card variant="neumorphic">
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Active Rules</p>
                <p className="text-2xl font-bold tracking-tight text-purple-600 mt-0.5">{stats.activeRules}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {stats.totalRules > 0 ? ((stats.activeRules / stats.totalRules) * 100).toFixed(0) : 0}% of total
                </p>
              </div>
              <div className="h-10 w-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                <CheckCircle className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Main Content */}
      <Tabs defaultValue="rules" className="space-y-4">
        <TabsList>
          <TabsTrigger value="rules">Consumption Rules ({rules.length})</TabsTrigger>
          <TabsTrigger value="logs">Consumption Logs ({logs.length})</TabsTrigger>
          <TabsTrigger value="analytics">Analytics</TabsTrigger>
        </TabsList>

        <TabsContent value="rules" className="space-y-4">
          {/* Compact Filter Toolbar */}
          <Card className="py-0 gap-0 shadow-sm">
            <div className="px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: "all", label: `All (${rules.length})` },
                    { key: "active", label: "Active" },
                    { key: "inactive", label: "Inactive" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFilterStatus(tab.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      filterStatus === tab.key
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
                    placeholder="Search rule, service, or product..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-9 h-9"
                  />
                </div>
                <Select value={filterType} onValueChange={(value: any) => setFilterType(value)}>
                  <SelectTrigger className="w-full sm:w-40 h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Triggers</SelectItem>
                    <SelectItem value="automatic">Automatic</SelectItem>
                    <SelectItem value="manual">Manual</SelectItem>
                    <SelectItem value="conditional">Conditional</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </Card>

          {/* Rules Grid */}
          {filteredRules.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredRules.map((rule) => (
                <Card key={rule.id} className="py-0 gap-0 shadow-sm hover:shadow-md transition-shadow">
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-semibold text-sm text-slate-900 truncate">{rule.name}</h3>
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-1 flex-wrap">
                          <span className="font-medium text-slate-700 truncate">{rule.serviceName || "Service"}</span>
                          <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" />
                          <span className="font-medium text-emerald-700 truncate">{rule.productName || "Product"}</span>
                        </div>
                      </div>
                      <Switch
                        checked={rule.isActive}
                        onCheckedChange={(checked) => handleToggleRuleStatus(rule.id, checked)}
                      />
                    </div>

                    <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                      <span className="text-muted-foreground">Deduct per service</span>
                      <span className="font-semibold text-slate-900">
                        {rule.consumptionAmount} {rule.unit}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center pt-1">
                      <div className="rounded-md border px-2 py-1.5">
                        <div className="text-[10px] text-muted-foreground uppercase">Trigger</div>
                        <div className="text-xs font-medium capitalize mt-0.5">{rule.triggerType}</div>
                      </div>
                      <div className="rounded-md border px-2 py-1.5">
                        <div className="text-[10px] text-muted-foreground uppercase">Uses</div>
                        <div className="text-xs font-semibold mt-0.5">{rule.totalConsumptions}</div>
                      </div>
                      <div className="rounded-md border px-2 py-1.5">
                        <div className="text-[10px] text-muted-foreground uppercase">Est. Cost</div>
                        <div className="text-xs font-semibold mt-0.5">{formatCurrency(rule.estimatedCost)}</div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t">
                      <span className="text-[11px] text-muted-foreground">
                        {rule.lastTriggered
                          ? `Last: ${new Date(rule.lastTriggered).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}`
                          : "Never triggered"}
                      </span>
                      <div className="flex items-center gap-1">
                        <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => setSelectedRule(rule)}>
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => setEditingRule(rule)}>
                          <Edit className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700"
                          onClick={() => handleDeleteRule(rule.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <Card className="py-0 gap-0 shadow-sm">
              <CardContent className="text-center py-12 px-4">
                <div className="h-12 w-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
                  <Zap className="h-6 w-6" />
                </div>
                <h3 className="text-base font-semibold text-slate-900 mb-1">No Auto-Consumption Rules Found</h3>
                <p className="text-xs text-muted-foreground max-w-md mx-auto mb-4">
                  {searchTerm || filterStatus !== "all" || filterType !== "all"
                    ? "No rules match your current search or filters."
                    : "Link salon services to backbar products so inventory deducts automatically when a service is billed."}
                </p>
                <Button size="sm" onClick={() => setShowCreateModal(true)}>
                  <Plus className="h-4 w-4 mr-1.5" />
                  Create First Rule
                </Button>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="logs" className="space-y-4">
          <Card className="py-0 gap-0 shadow-sm">
            <div className="px-5 py-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Recent Consumption Logs</h3>
                <p className="text-xs text-muted-foreground">Real-time audit trail of automatic product deductions</p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative w-full sm:w-60">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search logs..."
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                    className="pl-9 h-9"
                  />
                </div>
                <Button variant="outline" size="sm" className="h-9 gap-1.5 shrink-0" onClick={exportLogsCsv}>
                  <Download className="h-4 w-4" />
                  Export
                </Button>
              </div>
            </div>
            <CardContent className="p-0">
              {filteredLogs.length > 0 ? (
                <div className="divide-y">
                  {filteredLogs.map((log) => (
                    <div key={log.id} className="flex items-center justify-between px-5 py-3.5 hover:bg-slate-50/50">
                      <div className="min-w-0 pr-4">
                        <div className="flex items-center gap-2 mb-0.5">
                          <h4 className="font-medium text-sm text-slate-900 truncate">{log.ruleName}</h4>
                          <Badge
                            variant={
                              log.status === "completed"
                                ? "default"
                                : log.status === "pending"
                                  ? "secondary"
                                  : "destructive"
                            }
                            className="text-[10px]"
                          >
                            {log.status}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground truncate">
                          {log.customerName} • {log.staffName} • {log.productConsumed}
                        </p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {new Date(log.timestamp).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-semibold text-sm text-slate-900">
                          {log.amount} {log.unit}
                        </div>
                        <div className="text-xs text-muted-foreground">{formatCurrency(log.cost)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-12">
                  <Activity className="h-10 w-10 text-muted-foreground/50 mx-auto mb-3" />
                  <h3 className="text-sm font-medium text-slate-700 mb-1">No Consumption Logs</h3>
                  <p className="text-xs text-muted-foreground">No product consumptions have been logged yet.</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="analytics" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="py-0 gap-0 shadow-sm">
              <CardHeader className="px-5 py-4 border-b">
                <CardTitle className="text-base font-semibold">Top Consumed Products</CardTitle>
              </CardHeader>
              <CardContent className="p-5">
                <div className="space-y-3">
                  {stats?.topConsumedProducts && stats.topConsumedProducts.length > 0 ? (
                    stats.topConsumedProducts.map((product: any, index: number) => (
                      <div key={index} className="flex items-center justify-between py-1.5 border-b last:border-0">
                        <div>
                          <div className="font-medium text-sm">{product.productName}</div>
                          <div className="text-xs text-muted-foreground">{product.totalAmount} units consumed</div>
                        </div>
                        <div className="font-semibold text-sm">{formatCurrency(product.totalCost)}</div>
                      </div>
                    ))
                  ) : (
                    <div className="text-center py-8">
                      <TrendingUp className="h-8 w-8 text-muted-foreground/50 mx-auto mb-2" />
                      <p className="text-xs text-muted-foreground">No consumption data available yet.</p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card className="py-0 gap-0 shadow-sm">
              <CardHeader className="px-5 py-4 border-b">
                <CardTitle className="text-base font-semibold">Consumption Overview</CardTitle>
              </CardHeader>
              <CardContent className="p-5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between py-1.5 border-b">
                    <span className="text-sm text-muted-foreground">Total Rules</span>
                    <span className="font-semibold text-sm">{stats?.totalRules || 0}</span>
                  </div>
                  <div className="flex items-center justify-between py-1.5 border-b">
                    <span className="text-sm text-muted-foreground">Active Rules</span>
                    <span className="font-semibold text-sm text-emerald-600">{stats?.activeRules || 0}</span>
                  </div>
                  <div className="flex items-center justify-between py-1.5 border-b">
                    <span className="text-sm text-muted-foreground">Total Consumptions</span>
                    <span className="font-semibold text-sm">{stats?.totalConsumptions || 0}</span>
                  </div>
                  <div className="flex items-center justify-between py-1.5">
                    <span className="text-sm text-muted-foreground">Total Consumption Value</span>
                    <span className="font-semibold text-sm">{formatCurrency(stats?.totalCost || 0)}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      {/* Create Rule Modal */}
      {showCreateModal && (
        <CreateRuleModal
          onClose={() => setShowCreateModal(false)}
          onSave={handleCreateRule}
          availableServices={availableServices}
          availableProducts={availableProducts}
        />
      )}

      {/* Edit Rule Modal */}
      {editingRule && (
        <EditRuleModal
          rule={editingRule}
          onClose={() => setEditingRule(null)}
          onSave={(updates) => handleUpdateRule(editingRule.id, updates)}
          availableServices={availableServices}
          availableProducts={availableProducts}
        />
      )}

      {/* Rule Details Modal */}
      {selectedRule && <RuleDetailsModal rule={selectedRule} onClose={() => setSelectedRule(null)} />}
    </div>
  )
}

function CreateRuleModal({
  onClose,
  onSave,
  availableServices,
  availableProducts,
}: {
  onClose: () => void
  onSave: (rule: {
    name: string
    serviceId: string
    productId: string
    consumptionAmount: number
    unit: string
    triggerType: "automatic" | "manual" | "conditional"
    conditions?: string[]
  }) => void
  availableServices: Array<{ id: string; name: string }>
  availableProducts: Array<{ id: string; name: string; unit: string }>
}) {
  const [formData, setFormData] = useState({
    name: "",
    serviceId: "",
    productId: "",
    consumptionAmount: 0,
    unit: "ml",
    triggerType: "automatic" as const,
    conditions: [] as string[],
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave(formData)
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <CardHeader>
          <CardTitle>Create Auto-Consumption Rule</CardTitle>
          <CardDescription>Set up automatic product consumption for services</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label htmlFor="rule-name">Rule Name</Label>
              <Input
                id="rule-name"
                value={formData.name}
                onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="e.g., Hair Color - Developer Consumption"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="service">Service</Label>
                <Select
                  value={formData.serviceId}
                  onValueChange={(value) => setFormData((prev) => ({ ...prev, serviceId: value }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select service" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableServices.map((service) => (
                      <SelectItem key={service.id} value={service.id}>
                        {service.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="product">Product</Label>
                <Select
                  value={formData.productId}
                  onValueChange={(value) => {
                    const product = availableProducts.find((p) => p.id === value)
                    setFormData((prev) => ({
                      ...prev,
                      productId: value,
                      unit: product?.unit || "ml",
                    }))
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select product" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableProducts.map((product) => (
                      <SelectItem key={product.id} value={product.id}>
                        {product.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="amount">Consumption Amount</Label>
                <Input
                  id="amount"
                  type="number"
                  value={formData.consumptionAmount}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      consumptionAmount: Number.parseFloat(e.target.value) || 0,
                    }))
                  }
                  placeholder="0"
                  required
                />
              </div>

              <div>
                <Label htmlFor="unit">Unit</Label>
                <Select
                  value={formData.unit}
                  onValueChange={(value) => setFormData((prev) => ({ ...prev, unit: value }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ml">ml</SelectItem>
                    <SelectItem value="g">g</SelectItem>
                    <SelectItem value="units">units</SelectItem>
                    <SelectItem value="drops">drops</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label htmlFor="trigger-type">Trigger Type</Label>
              <Select
                value={formData.triggerType}
                onValueChange={(value: any) => setFormData((prev) => ({ ...prev, triggerType: value }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="automatic">Automatic</SelectItem>
                  <SelectItem value="manual">Manual</SelectItem>
                  <SelectItem value="conditional">Conditional</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex justify-end gap-2 pt-4">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit">Create Rule</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}

function EditRuleModal({
  rule,
  onClose,
  onSave,
  availableServices,
  availableProducts,
}: {
  rule: AutoConsumptionRule
  onClose: () => void
  onSave: (updates: Partial<AutoConsumptionRule>) => void
  availableServices: Array<{ id: string; name: string }>
  availableProducts: Array<{ id: string; name: string; unit: string }>
}) {
  const [formData, setFormData] = useState({
    name: rule.name,
    consumptionAmount: rule.consumptionAmount,
    unit: rule.unit,
    triggerType: rule.triggerType,
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave(formData)
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <CardHeader>
          <CardTitle>Edit Auto-Consumption Rule</CardTitle>
          <CardDescription>Update the auto-consumption rule settings</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label htmlFor="rule-name">Rule Name</Label>
              <Input
                id="rule-name"
                value={formData.name}
                onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="amount">Consumption Amount</Label>
                <Input
                  id="amount"
                  type="number"
                  value={formData.consumptionAmount}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      consumptionAmount: Number.parseFloat(e.target.value) || 0,
                    }))
                  }
                  required
                />
              </div>

              <div>
                <Label htmlFor="unit">Unit</Label>
                <Select
                  value={formData.unit}
                  onValueChange={(value) => setFormData((prev) => ({ ...prev, unit: value }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ml">ml</SelectItem>
                    <SelectItem value="g">g</SelectItem>
                    <SelectItem value="units">units</SelectItem>
                    <SelectItem value="drops">drops</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label htmlFor="trigger-type">Trigger Type</Label>
              <Select
                value={formData.triggerType}
                onValueChange={(value: any) => setFormData((prev) => ({ ...prev, triggerType: value }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="automatic">Automatic</SelectItem>
                  <SelectItem value="manual">Manual</SelectItem>
                  <SelectItem value="conditional">Conditional</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex justify-end gap-2 pt-4">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit">Update Rule</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}

// Rule Details Modal Component
function RuleDetailsModal({
  rule,
  onClose,
}: {
  rule: AutoConsumptionRule
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <CardHeader>
          <CardTitle>Rule Details</CardTitle>
          <CardDescription>View auto-consumption rule information</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Rule Name</Label>
              <p className="font-medium">{rule.name}</p>
            </div>
            <div>
              <Label>Status</Label>
              <Badge variant={rule.isActive ? "default" : "secondary"}>{rule.isActive ? "Active" : "Inactive"}</Badge>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Service</Label>
              <p className="font-medium">{rule.serviceName || "Unknown Service"}</p>
            </div>
            <div>
              <Label>Product</Label>
              <p className="font-medium">{rule.productName || "Unknown Product"}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Consumption Amount</Label>
              <p className="font-medium">
                {rule.consumptionAmount} {rule.unit}
              </p>
            </div>
            <div>
              <Label>Trigger Type</Label>
              <Badge variant={rule.triggerType === "automatic" ? "default" : "secondary"}>{rule.triggerType}</Badge>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Total Uses</Label>
              <p className="font-medium">{rule.totalConsumptions}</p>
            </div>
            <div>
              <Label>Estimated Cost</Label>
              <p className="font-medium">{formatCurrency(rule.estimatedCost)}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Created</Label>
              <p className="text-sm">{new Date(rule.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</p>
            </div>
            <div>
              <Label>Last Updated</Label>
              <p className="text-sm">{new Date(rule.updatedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</p>
            </div>
          </div>

          {rule.lastTriggered && (
            <div>
              <Label>Last Triggered</Label>
              <p className="text-sm">{new Date(rule.lastTriggered).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</p>
            </div>
          )}

          <div className="flex justify-end pt-4">
            <Button onClick={onClose}>Close</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
