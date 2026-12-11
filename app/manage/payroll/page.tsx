"use client"

import { useState, useEffect, useMemo } from "react"
import Link from "next/link"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { PageLoader } from "@/components/ui/page-loader"
import { toast } from "@/hooks/use-toast"
import {
  ArrowLeft,
  Play,
  Eye,
  Edit2,
  Calendar,
  CheckCircle2,
  FileText,
  Clock,
  Download,
  Wallet,
} from "lucide-react"
import {
  generatePayrollRun,
  getPayrollRuns,
  getPayrollRunDetails,
  updatePayrollEntry,
  finalizePayrollRun,
} from "@/app/actions/payroll"
import { formatCurrency } from "@/lib/currency"

export default function PayrollPage() {
  const [runs, setRuns] = useState<any[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isGenerating, setIsGenerating] = useState(false)
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null)
  const [statusFilter, setStatusFilter] = useState<"all" | "completed" | "draft">("all")

  // New Run State
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [isNewRunOpen, setIsNewRunOpen] = useState(false)

  // Detail State
  const [runDetails, setRunDetails] = useState<any>(null)
  const [entries, setEntries] = useState<any[]>([])

  // Edit Entry State
  const [editingEntry, setEditingEntry] = useState<any>(null)
  const [bonuses, setBonuses] = useState("0")
  const [deductions, setDeductions] = useState("0")

  useEffect(() => {
    fetchRuns()
  }, [])

  useEffect(() => {
    if (selectedRunId) {
      fetchRunDetails(selectedRunId)
    }
  }, [selectedRunId])

  const fetchRuns = async () => {
    setIsLoading(true)
    const res = await getPayrollRuns()
    if (res.success) {
      setRuns(res.runs)
    } else {
      toast({ title: "Error fetching runs", description: res.message, variant: "destructive" })
    }
    setIsLoading(false)
  }

  const fetchRunDetails = async (id: number) => {
    const res = await getPayrollRunDetails(id)
    if (res.success) {
      setRunDetails(res.run)
      setEntries(res.entries)
    } else {
      toast({ title: "Error fetching details", description: res.message, variant: "destructive" })
    }
  }

  const applyPresetRange = (preset: "this_month" | "last_month" | "last_15") => {
    const now = new Date()
    const fmt = (d: Date) => d.toISOString().slice(0, 10)
    if (preset === "this_month") {
      const start = new Date(now.getFullYear(), now.getMonth(), 1)
      setStartDate(fmt(start))
      setEndDate(fmt(now))
    } else if (preset === "last_month") {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1)
      const end = new Date(now.getFullYear(), now.getMonth(), 0)
      setStartDate(fmt(start))
      setEndDate(fmt(end))
    } else {
      const start = new Date(now.getTime() - 14 * 86400000)
      setStartDate(fmt(start))
      setEndDate(fmt(now))
    }
  }

  const handleGenerateRun = async () => {
    if (!startDate || !endDate) {
      toast({ title: "Validation Error", description: "Start and end dates are required", variant: "destructive" })
      return
    }
    setIsGenerating(true)
    const res = await generatePayrollRun(startDate, endDate)
    setIsGenerating(false)
    if (res.success) {
      toast({ title: "Success", description: "Payroll run generated successfully" })
      setIsNewRunOpen(false)
      fetchRuns()
    } else {
      toast({ title: "Error", description: res.message, variant: "destructive" })
    }
  }

  const handleUpdateEntry = async () => {
    if (!editingEntry) return
    const res = await updatePayrollEntry(editingEntry.id, parseFloat(bonuses) || 0, parseFloat(deductions) || 0)
    if (res.success) {
      toast({ title: "Success", description: "Entry updated" })
      setEditingEntry(null)
      fetchRunDetails(selectedRunId!)
    } else {
      toast({ title: "Error", description: res.message, variant: "destructive" })
    }
  }

  const handleFinalize = async () => {
    if (!selectedRunId) return
    const res = await finalizePayrollRun(selectedRunId)
    if (res.success) {
      toast({ title: "Success", description: "Payroll run finalized" })
      fetchRunDetails(selectedRunId)
      fetchRuns()
    } else {
      toast({ title: "Error", description: res.message, variant: "destructive" })
    }
  }

  const exportEntriesCsv = () => {
    const headers = ["Staff Name", "Base Pay", "Commission", "Bonuses", "Deductions", "Total Pay"]
    const rows = entries.map((e) => [
      `"${(e.staff_name || "").replace(/"/g, '""')}"`,
      Number(e.base_pay) || 0,
      Number(e.commission_pay) || 0,
      Number(e.bonuses) || 0,
      Number(e.deductions) || 0,
      Number(e.total_pay) || 0,
    ])
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n")
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `payroll-run-${selectedRunId}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const filteredRuns = useMemo(() => {
    if (statusFilter === "all") return runs
    return runs.filter((r) => String(r.status || "").toLowerCase() === statusFilter)
  }, [runs, statusFilter])

  const completedCount = runs.filter((r) => r.status === "completed").length
  const draftCount = runs.filter((r) => r.status === "draft").length
  const latestRun = runs[0]

  if (isLoading && !selectedRunId) {
    return <PageLoader fullScreen label="Loading payroll runs..." />
  }

  if (selectedRunId) {
    const totalPayout = entries.reduce((acc, e) => acc + (Number(e.total_pay) || 0), 0)
    const totalBase = entries.reduce((acc, e) => acc + (Number(e.base_pay) || 0), 0)
    const totalComm = entries.reduce((acc, e) => acc + (Number(e.commission_pay) || 0), 0)
    const totalBonus = entries.reduce((acc, e) => acc + (Number(e.bonuses) || 0), 0)
    const totalDeduct = entries.reduce((acc, e) => acc + (Number(e.deductions) || 0), 0)

    return (
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={() => setSelectedRunId(null)}>
              <ArrowLeft className="h-4 w-4" />
              Back to Runs
            </Button>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Payroll Run #{selectedRunId}</h1>
              {runDetails && (
                <p className="text-sm text-muted-foreground">
                  {new Date(runDetails.period_start).toLocaleDateString()} –{" "}
                  {new Date(runDetails.period_end).toLocaleDateString()}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={exportEntriesCsv}>
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
            {runDetails?.status === "draft" && (
              <Button size="sm" className="h-9 gap-1.5" onClick={handleFinalize}>
                <CheckCircle2 className="h-4 w-4" />
                Finalize Run
              </Button>
            )}
          </div>
        </div>

        {runDetails && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              <Card variant="neumorphic">
                <CardContent className="p-4">
                  <div className="text-xs font-medium text-muted-foreground">Total Payout</div>
                  <div className="text-xl font-bold text-slate-900 mt-1">{formatCurrency(totalPayout)}</div>
                </CardContent>
              </Card>
              <Card variant="neumorphic">
                <CardContent className="p-4">
                  <div className="text-xs font-medium text-muted-foreground">Base Salary</div>
                  <div className="text-xl font-semibold text-slate-700 mt-1">{formatCurrency(totalBase)}</div>
                </CardContent>
              </Card>
              <Card variant="neumorphic">
                <CardContent className="p-4">
                  <div className="text-xs font-medium text-muted-foreground">Commissions</div>
                  <div className="text-xl font-semibold text-blue-600 mt-1">{formatCurrency(totalComm)}</div>
                </CardContent>
              </Card>
              <Card variant="neumorphic">
                <CardContent className="p-4">
                  <div className="text-xs font-medium text-muted-foreground">Bonuses</div>
                  <div className="text-xl font-semibold text-emerald-600 mt-1">{formatCurrency(totalBonus)}</div>
                </CardContent>
              </Card>
              <Card variant="neumorphic">
                <CardContent className="p-4">
                  <div className="text-xs font-medium text-muted-foreground">Deductions</div>
                  <div className="text-xl font-semibold text-rose-600 mt-1">{formatCurrency(totalDeduct)}</div>
                </CardContent>
              </Card>
            </div>

            <Card className="py-0 gap-0 shadow-sm">
              <CardHeader className="px-5 py-4 border-b flex flex-row items-center justify-between">
                <CardTitle className="text-base font-semibold">Staff Payslip Breakdown ({entries.length})</CardTitle>
                <Badge variant={runDetails.status === "completed" ? "default" : "secondary"}>
                  {runDetails.status.toUpperCase()}
                </Badge>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-slate-50/70">
                      <TableHead>Staff Name</TableHead>
                      <TableHead>Base Pay</TableHead>
                      <TableHead>Commission</TableHead>
                      <TableHead>Bonuses</TableHead>
                      <TableHead>Deductions</TableHead>
                      <TableHead>Total Pay</TableHead>
                      {runDetails.status === "draft" && <TableHead className="text-right">Actions</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {entries.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                          No entries found.
                        </TableCell>
                      </TableRow>
                    ) : (
                      entries.map((entry) => (
                        <TableRow key={entry.id}>
                          <TableCell className="font-medium">{entry.staff_name}</TableCell>
                          <TableCell>{formatCurrency(Number(entry.base_pay) || 0)}</TableCell>
                          <TableCell>{formatCurrency(Number(entry.commission_pay) || 0)}</TableCell>
                          <TableCell className="text-emerald-600">{formatCurrency(Number(entry.bonuses) || 0)}</TableCell>
                          <TableCell className="text-rose-600">{formatCurrency(Number(entry.deductions) || 0)}</TableCell>
                          <TableCell className="font-bold">{formatCurrency(Number(entry.total_pay) || 0)}</TableCell>
                          {runDetails.status === "draft" && (
                            <TableCell className="text-right">
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8 gap-1"
                                onClick={() => {
                                  setEditingEntry(entry)
                                  setBonuses(String(entry.bonuses ?? 0))
                                  setDeductions(String(entry.deductions ?? 0))
                                }}
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                                Adjust
                              </Button>
                            </TableCell>
                          )}
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        )}

        <Dialog open={Boolean(editingEntry)} onOpenChange={(open) => !open && setEditingEntry(null)}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Adjust Pay: {editingEntry?.staff_name}</DialogTitle>
              <DialogDescription className="text-xs">Update bonuses or deductions for this payroll period</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Bonuses</Label>
                <Input type="number" value={bonuses} onChange={(e) => setBonuses(e.target.value)} className="h-9" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Deductions</Label>
                <Input type="number" value={deductions} onChange={(e) => setDeductions(e.target.value)} className="h-9" />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setEditingEntry(null)}>
                Cancel
              </Button>
              <Button size="sm" onClick={handleUpdateEntry}>
                Save Changes
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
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
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Payroll Processing</h1>
            <p className="text-sm text-muted-foreground">
              Generate monthly payroll runs, calculate staff commissions, and track payouts
            </p>
          </div>
        </div>
        <Button size="sm" className="h-9 gap-1.5" onClick={() => setIsNewRunOpen(true)}>
          <Play className="h-4 w-4" />
          Run Payroll
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Payroll Runs</p>
              <p className="text-2xl font-bold tracking-tight mt-0.5">{runs.length}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
              <FileText className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Finalized Runs</p>
              <p className="text-2xl font-bold tracking-tight text-emerald-600 mt-0.5">{completedCount}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Draft Runs</p>
              <p className="text-2xl font-bold tracking-tight text-amber-600 mt-0.5">{draftCount}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Clock className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card variant="neumorphic">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Latest Period</p>
              <p className="text-sm font-semibold text-slate-900 mt-1">
                {latestRun
                  ? `${new Date(latestRun.period_start).toLocaleDateString()} – ${new Date(latestRun.period_end).toLocaleDateString()}`
                  : "No runs yet"}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Calendar className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Runs Table */}
      <Card className="py-0 gap-0 shadow-sm">
        <div className="px-5 py-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Past Payroll Runs</h2>
            <p className="text-xs text-muted-foreground">Review draft calculations or download finalized payslips</p>
          </div>
          <div className="flex items-center gap-1.5">
            {(
              [
                { key: "all", label: `All (${runs.length})` },
                { key: "completed", label: `Finalized (${completedCount})` },
                { key: "draft", label: `Draft (${draftCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  statusFilter === tab.key
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <CardContent className="p-0">
          {filteredRuns.length === 0 ? (
            <div className="text-center py-12 px-4">
              <div className="h-12 w-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
                <Wallet className="h-6 w-6" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900 mb-1">No Payroll Runs Found</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto mb-4">
                Generate your first payroll run to automatically calculate base salary and staff commissions.
              </p>
              <Button size="sm" onClick={() => setIsNewRunOpen(true)}>
                <Play className="h-4 w-4 mr-1.5" />
                Run Payroll
              </Button>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50/70">
                  <TableHead>Run ID</TableHead>
                  <TableHead>Period Start</TableHead>
                  <TableHead>Period End</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRuns.map((run) => (
                  <TableRow key={run.id}>
                    <TableCell className="font-mono font-medium">#{run.id}</TableCell>
                    <TableCell>{new Date(run.period_start).toLocaleDateString()}</TableCell>
                    <TableCell>{new Date(run.period_end).toLocaleDateString()}</TableCell>
                    <TableCell>
                      <Badge variant={run.status === "completed" ? "default" : "secondary"}>
                        {run.status.toUpperCase()}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="outline" size="sm" className="h-8 gap-1.5" onClick={() => setSelectedRunId(run.id)}>
                        <Eye className="h-3.5 w-3.5" />
                        View Details
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Run Payroll Dialog */}
      <Dialog open={isNewRunOpen} onOpenChange={setIsNewRunOpen}>
        <DialogContent className="sm:max-w-md p-0 gap-0 overflow-hidden">
          <DialogHeader className="px-6 py-4 border-b bg-slate-50/70">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                <Wallet className="h-4 w-4" />
              </div>
              <div>
                <DialogTitle className="text-base font-semibold">Generate New Payroll Run</DialogTitle>
                <DialogDescription className="text-xs mt-0.5">
                  Select a pay period to calculate staff salaries & commissions
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <div className="p-6 space-y-4">
            <div className="flex flex-wrap gap-1.5">
              <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => applyPresetRange("this_month")}>
                This Month
              </Button>
              <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => applyPresetRange("last_month")}>
                Last Month
              </Button>
              <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => applyPresetRange("last_15")}>
                Last 15 Days
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Start Date *</Label>
                <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-9" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">End Date *</Label>
                <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-9" />
              </div>
            </div>
            <DialogFooter className="pt-3 border-t gap-2 sm:gap-2">
              <Button variant="outline" size="sm" onClick={() => setIsNewRunOpen(false)}>
                Cancel
              </Button>
              <Button size="sm" onClick={handleGenerateRun} disabled={isGenerating}>
                {isGenerating ? "Processing..." : "Generate Run"}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
