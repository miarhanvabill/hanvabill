"use server"

import { withTenantAuth } from "@/lib/withTenantAuth"
import {
  getTenantWhatsAppWallet,
  type WhatsAppCreditWallet,
  type WhatsAppCreditTransaction,
} from "@/lib/whatsapp-credits"
import {
  computeRemainingCapacity,
  roundCreditCurrency,
} from "@/lib/whatsapp-credit-utils"

export interface WhatsAppWalletUsageSummary {
  todaySpent: number
  monthSpent: number
  monthCredited: number
  totalMessagesDebited: number
  categoryBreakdown: Array<{
    category: string
    count: number
    totalAmount: number
  }>
}

export interface WhatsAppWalletDashboardData {
  wallet: WhatsAppCreditWallet
  capacity: {
    normalCount: number
    utilityCount: number
    otpCount: number
    marketingCount: number
  }
  summary: WhatsAppWalletUsageSummary
  transactions: WhatsAppCreditTransaction[]
  isLowBalance: boolean
  isExhausted: boolean
}

export interface WhatsAppWalletSummary {
  balance: number
  utility_rate: number
  marketing_rate: number
  otp_rate: number
  normal_rate: number
  capacity: {
    normalCount: number
    utilityCount: number
    otpCount: number
    marketingCount: number
  }
  isLowBalance: boolean
  isExhausted: boolean
  isUnlimited: boolean
}

export async function getWhatsAppWalletSummary(): Promise<WhatsAppWalletSummary> {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    const wallet = await getTenantWhatsAppWallet(sql, tenantId)
    return {
      balance: wallet.balance,
      utility_rate: wallet.utility_rate,
      marketing_rate: wallet.marketing_rate,
      otp_rate: wallet.otp_rate,
      normal_rate: wallet.normal_rate,
      capacity: computeRemainingCapacity(wallet.balance, wallet),
      isLowBalance: !wallet.is_unlimited && wallet.balance <= wallet.low_balance_threshold,
      isExhausted: !wallet.is_unlimited && wallet.balance < wallet.normal_rate,
      isUnlimited: wallet.is_unlimited,
    }
  })
}

export async function getWhatsAppWalletDashboard(filters?: {
  type?: string
  category?: string
  search?: string
  limit?: number
}): Promise<WhatsAppWalletDashboardData> {
  return await withTenantAuth(async ({ sql, tenantId }) => {
    const wallet = await getTenantWhatsAppWallet(sql, tenantId)
    const tid = String(tenantId)
    const limit = Math.min(300, Math.max(20, Number(filters?.limit || 150)))

    const [statsRows, breakdownRows, txnRows] = await Promise.all([
      sql`
        SELECT
          COALESCE(SUM(CASE WHEN transaction_type = 'debit' AND status = 'completed' AND (created_at AT TIME ZONE 'Asia/Kolkata')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date THEN amount ELSE 0 END), 0) as today_spent,
          COALESCE(SUM(CASE WHEN transaction_type = 'debit' AND status = 'completed' AND created_at >= DATE_TRUNC('month', CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' THEN amount ELSE 0 END), 0) as month_spent,
          COALESCE(SUM(CASE WHEN transaction_type = 'credit' AND created_at >= DATE_TRUNC('month', CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' THEN amount ELSE 0 END), 0) as month_credited,
          COUNT(*) FILTER (WHERE transaction_type = 'debit' AND status = 'completed') as debit_count
        FROM whatsapp_credit_transactions
        WHERE tenant_id = ${tid}
      `.catch(() => []),

      sql`
        SELECT
          message_category as category,
          COUNT(*) as count,
          COALESCE(SUM(amount), 0) as total_amount
        FROM whatsapp_credit_transactions
        WHERE tenant_id = ${tid}
          AND transaction_type = 'debit'
          AND status = 'completed'
        GROUP BY message_category
        ORDER BY total_amount DESC
      `.catch(() => []),

      sql`
        SELECT
          id, tenant_id, transaction_type, message_category, amount,
          balance_before, balance_after, template_name, trigger_source,
          recipient_phone, msg_id, status, description, created_by, created_at
        FROM whatsapp_credit_transactions
        WHERE tenant_id = ${tid}
        ORDER BY created_at DESC, id DESC
        LIMIT ${limit}
      `.catch(() => []),
    ])

    let transactions: WhatsAppCreditTransaction[] = (txnRows || []).map((r: any) => ({
      id: Number(r.id),
      tenant_id: String(r.tenant_id),
      transaction_type: String(r.transaction_type || "debit"),
      message_category: String(r.message_category || "NORMAL"),
      amount: roundCreditCurrency(Number(r.amount || 0)),
      balance_before: roundCreditCurrency(Number(r.balance_before || 0)),
      balance_after: roundCreditCurrency(Number(r.balance_after || 0)),
      template_name: r.template_name || null,
      trigger_source: r.trigger_source || null,
      recipient_phone: r.recipient_phone || null,
      msg_id: r.msg_id || null,
      status: String(r.status || "completed"),
      description: r.description || null,
      created_by: r.created_by || "system",
      created_at: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    }))

    if (filters?.type && filters.type !== "all") {
      transactions = transactions.filter((t) => t.transaction_type === filters.type)
    }
    if (filters?.category && filters.category !== "ALL") {
      transactions = transactions.filter(
        (t) => t.message_category.toUpperCase() === filters.category!.toUpperCase(),
      )
    }
    if (filters?.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase()
      transactions = transactions.filter(
        (t) =>
          (t.template_name || "").toLowerCase().includes(q) ||
          (t.recipient_phone || "").toLowerCase().includes(q) ||
          (t.description || "").toLowerCase().includes(q) ||
          (t.trigger_source || "").toLowerCase().includes(q) ||
          (t.msg_id || "").toLowerCase().includes(q),
      )
    }

    const stats = statsRows?.[0] || {}
    return {
      wallet,
      capacity: computeRemainingCapacity(wallet.balance, wallet),
      summary: {
        todaySpent: roundCreditCurrency(Number(stats.today_spent || 0)),
        monthSpent: roundCreditCurrency(Number(stats.month_spent || 0)),
        monthCredited: roundCreditCurrency(Number(stats.month_credited || 0)),
        totalMessagesDebited: Number(stats.debit_count || 0),
        categoryBreakdown: (breakdownRows || []).map((b: any) => ({
          category: String(b.category || "OTHER"),
          count: Number(b.count || 0),
          totalAmount: roundCreditCurrency(Number(b.total_amount || 0)),
        })),
      },
      transactions,
      isLowBalance: !wallet.is_unlimited && wallet.balance <= wallet.low_balance_threshold,
      isExhausted: !wallet.is_unlimited && wallet.balance < wallet.normal_rate,
    }
  })
}
