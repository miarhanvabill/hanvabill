import { randomUUID } from "node:crypto"
import { sql as defaultSql } from "@/lib/db"
import { CANONICAL_SALON_TEMPLATES } from "@/lib/whatsapp-templates-constants"
import {
  DEFAULT_WHATSAPP_RATES,
  INITIAL_ACTIVE_TENANT_WHATSAPP_CREDIT,
  getRateForCategory,
  normalizeBillingCategory,
  resolveWhatsAppBillingCategory,
  fromPaise,
  toPaise,
  roundCreditCurrency,
  type WhatsAppBillingCategory,
  type WhatsAppWalletRates,
} from "@/lib/whatsapp-credit-utils"

export interface WhatsAppCreditWallet extends WhatsAppWalletRates {
  id: number
  tenant_id: string
  balance: number
  total_credited: number
  total_debited: number
  low_balance_threshold: number
  is_unlimited: boolean
  created_at: string
  updated_at: string
}

export interface WhatsAppCreditTransaction {
  id: number
  tenant_id: string
  transaction_type: "credit" | "debit" | "refund" | "adjustment" | string
  message_category: string
  amount: number
  balance_before: number
  balance_after: number
  template_name?: string | null
  trigger_source?: string | null
  recipient_phone?: string | null
  msg_id?: string | null
  status: "completed" | "refunded" | string
  description?: string | null
  created_by?: string | null
  created_at: string
}

export interface ReserveCreditParams {
  sql?: any
  tenantId: string
  category: WhatsAppBillingCategory
  templateName?: string | null
  triggerSource?: string | null
  recipientPhone?: string | null
  idempotencyKey?: string | null
  description?: string | null
}

export type ReserveCreditResult =
  | {
      ok: true
      skipped?: false
      transactionId: number | null
      amountCharged: number
      category: WhatsAppBillingCategory
      balanceBefore: number
      balanceAfter: number
      isUnlimited?: boolean
    }
  | {
      ok: false
      insufficientCredits: boolean
      category: WhatsAppBillingCategory
      requiredAmount: number
      currentBalance: number
      message: string
    }

let schemaInitialized = false
let schemaPromise: Promise<void> | null = null

export async function ensureWhatsAppCreditSchema(sqlClient?: any): Promise<void> {
  if (schemaInitialized) return
  if (schemaPromise) return schemaPromise

  const sql = sqlClient || defaultSql
  schemaPromise = (async () => {
    try {
      await sql`
        CREATE TABLE IF NOT EXISTS whatsapp_credit_wallets (
          id SERIAL PRIMARY KEY,
          tenant_id VARCHAR(100) NOT NULL UNIQUE,
          balance NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (balance >= 0),
          total_credited NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
          total_debited NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
          utility_rate NUMERIC(8, 2) NOT NULL DEFAULT 0.20,
          marketing_rate NUMERIC(8, 2) NOT NULL DEFAULT 0.90,
          otp_rate NUMERIC(8, 2) NOT NULL DEFAULT 0.20,
          normal_rate NUMERIC(8, 2) NOT NULL DEFAULT 0.10,
          low_balance_threshold NUMERIC(10, 2) NOT NULL DEFAULT 100.00,
          is_unlimited BOOLEAN NOT NULL DEFAULT false,
          last_txn_nonce VARCHAR(120),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `

      await sql`
        CREATE TABLE IF NOT EXISTS whatsapp_credit_transactions (
          id BIGSERIAL PRIMARY KEY,
          tenant_id VARCHAR(100) NOT NULL,
          transaction_type VARCHAR(20) NOT NULL,
          message_category VARCHAR(30) NOT NULL,
          amount NUMERIC(12, 2) NOT NULL,
          balance_before NUMERIC(12, 2) NOT NULL,
          balance_after NUMERIC(12, 2) NOT NULL,
          template_name VARCHAR(150),
          trigger_source VARCHAR(100),
          recipient_phone VARCHAR(30),
          msg_id VARCHAR(150),
          idempotency_key VARCHAR(180) UNIQUE,
          status VARCHAR(20) NOT NULL DEFAULT 'completed',
          description TEXT,
          created_by VARCHAR(100) DEFAULT 'system',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `

      // Safe column guards in case partial tables existed previously
      await Promise.all([
        sql`ALTER TABLE whatsapp_credit_wallets ADD COLUMN IF NOT EXISTS otp_rate NUMERIC(8, 2) NOT NULL DEFAULT 0.20`.catch(() => {}),
        sql`ALTER TABLE whatsapp_credit_wallets ADD COLUMN IF NOT EXISTS normal_rate NUMERIC(8, 2) NOT NULL DEFAULT 0.10`.catch(() => {}),
        sql`ALTER TABLE whatsapp_credit_wallets ADD COLUMN IF NOT EXISTS last_txn_nonce VARCHAR(120)`.catch(() => {}),
        sql`ALTER TABLE whatsapp_credit_wallets ADD COLUMN IF NOT EXISTS is_unlimited BOOLEAN NOT NULL DEFAULT false`.catch(() => {}),
        sql`ALTER TABLE whatsapp_credit_wallets ADD COLUMN IF NOT EXISTS low_balance_threshold NUMERIC(10, 2) NOT NULL DEFAULT 100.00`.catch(() => {}),
        sql`CREATE INDEX IF NOT EXISTS idx_wa_credit_wallets_tenant ON whatsapp_credit_wallets(tenant_id)`.catch(() => {}),
        sql`CREATE INDEX IF NOT EXISTS idx_wa_credit_txn_tenant_created ON whatsapp_credit_transactions(tenant_id, created_at DESC)`.catch(() => {}),
        sql`CREATE INDEX IF NOT EXISTS idx_wa_credit_txn_category ON whatsapp_credit_transactions(tenant_id, message_category)`.catch(() => {}),
        sql`CREATE INDEX IF NOT EXISTS idx_wa_credit_txn_msg_id ON whatsapp_credit_transactions(msg_id)`.catch(() => {}),
      ])

      // Install DB-edit sync triggers so direct SQL / Neon updates stay synced in transaction history
      await sql`
        CREATE OR REPLACE FUNCTION fn_wa_wallet_before_insert() RETURNS TRIGGER AS $$
        BEGIN
          IF LEFT(COALESCE(NEW.last_txn_nonce, ''), 4) != 'app_' AND COALESCE(NEW.balance, 0) > 0 THEN
            IF COALESCE(NEW.total_credited, 0) = 0 THEN
              NEW.total_credited := ROUND(NEW.balance::numeric, 2);
            END IF;
          END IF;
          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
      `.catch(() => {})

      await sql`DROP TRIGGER IF EXISTS trg_wa_wallet_before_insert ON whatsapp_credit_wallets`.catch(() => {})
      await sql`
        CREATE TRIGGER trg_wa_wallet_before_insert
          BEFORE INSERT ON whatsapp_credit_wallets
          FOR EACH ROW
          EXECUTE FUNCTION fn_wa_wallet_before_insert()
      `.catch(() => {})

      await sql`
        CREATE OR REPLACE FUNCTION fn_wa_wallet_after_insert() RETURNS TRIGGER AS $$
        BEGIN
          IF LEFT(COALESCE(NEW.last_txn_nonce, ''), 4) != 'app_' AND COALESCE(NEW.balance, 0) > 0 THEN
            INSERT INTO whatsapp_credit_transactions (
              tenant_id, transaction_type, message_category, amount, balance_before, balance_after,
              trigger_source, idempotency_key, status, description, created_by, created_at
            ) VALUES (
              NEW.tenant_id, 'credit', 'DB_TOPUP', ROUND(NEW.balance::numeric, 2), 0.00, ROUND(NEW.balance::numeric, 2),
              'database_insert', 'db_insert:' || NEW.tenant_id || ':' || NEW.id, 'completed',
              'Database Credit Initialization', 'database', NOW()
            )
            ON CONFLICT (idempotency_key) DO NOTHING;
          END IF;
          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
      `.catch(() => {})

      await sql`DROP TRIGGER IF EXISTS trg_wa_wallet_after_insert ON whatsapp_credit_wallets`.catch(() => {})
      await sql`
        CREATE TRIGGER trg_wa_wallet_after_insert
          AFTER INSERT ON whatsapp_credit_wallets
          FOR EACH ROW
          EXECUTE FUNCTION fn_wa_wallet_after_insert()
      `.catch(() => {})

      await sql`
        CREATE OR REPLACE FUNCTION fn_wa_wallet_before_update() RETURNS TRIGGER AS $$
        DECLARE
          v_diff NUMERIC(12, 2);
        BEGIN
          IF NEW.last_txn_nonce IS DISTINCT FROM OLD.last_txn_nonce AND LEFT(COALESCE(NEW.last_txn_nonce, ''), 4) = 'app_' THEN
            RETURN NEW;
          END IF;

          v_diff := ROUND((COALESCE(NEW.balance, 0) - COALESCE(OLD.balance, 0))::numeric, 2);
          IF v_diff > 0 THEN
            NEW.total_credited := ROUND((COALESCE(OLD.total_credited, 0) + v_diff)::numeric, 2);
            NEW.updated_at := NOW();
          ELSIF v_diff < 0 THEN
            NEW.updated_at := NOW();
          END IF;
          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
      `.catch(() => {})

      await sql`DROP TRIGGER IF EXISTS trg_wa_wallet_before_update ON whatsapp_credit_wallets`.catch(() => {})
      await sql`
        CREATE TRIGGER trg_wa_wallet_before_update
          BEFORE UPDATE ON whatsapp_credit_wallets
          FOR EACH ROW
          EXECUTE FUNCTION fn_wa_wallet_before_update()
      `.catch(() => {})

      await sql`
        CREATE OR REPLACE FUNCTION fn_wa_wallet_after_update() RETURNS TRIGGER AS $$
        DECLARE
          v_diff NUMERIC(12, 2);
        BEGIN
          IF NEW.last_txn_nonce IS DISTINCT FROM OLD.last_txn_nonce AND LEFT(COALESCE(NEW.last_txn_nonce, ''), 4) = 'app_' THEN
            RETURN NEW;
          END IF;

          v_diff := ROUND((COALESCE(NEW.balance, 0) - COALESCE(OLD.balance, 0))::numeric, 2);
          IF v_diff > 0 THEN
            INSERT INTO whatsapp_credit_transactions (
              tenant_id, transaction_type, message_category, amount, balance_before, balance_after,
              trigger_source, status, description, created_by, created_at
            ) VALUES (
              NEW.tenant_id, 'credit', 'DB_TOPUP', v_diff, OLD.balance, NEW.balance,
              'database_update', 'completed', 'Database Credit Top-Up', 'database', NOW()
            );
          ELSIF v_diff < 0 THEN
            INSERT INTO whatsapp_credit_transactions (
              tenant_id, transaction_type, message_category, amount, balance_before, balance_after,
              trigger_source, status, description, created_by, created_at
            ) VALUES (
              NEW.tenant_id, 'adjustment', 'DB_ADJUSTMENT', ABS(v_diff), OLD.balance, NEW.balance,
              'database_update', 'completed', 'Database Credit Adjustment', 'database', NOW()
            );
          END IF;
          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
      `.catch(() => {})

      await sql`DROP TRIGGER IF EXISTS trg_wa_wallet_after_update ON whatsapp_credit_wallets`.catch(() => {})
      await sql`
        CREATE TRIGGER trg_wa_wallet_after_update
          AFTER UPDATE ON whatsapp_credit_wallets
          FOR EACH ROW
          EXECUTE FUNCTION fn_wa_wallet_after_update()
      `.catch(() => {})

      await sql`
        CREATE OR REPLACE FUNCTION add_whatsapp_credits(
          p_tenant_id TEXT,
          p_amount NUMERIC,
          p_description TEXT DEFAULT 'Database Credit Top-Up'
        ) RETURNS NUMERIC AS $$
        DECLARE
          v_nonce TEXT;
          v_before NUMERIC(12, 2);
          v_after NUMERIC(12, 2);
          v_amt NUMERIC(12, 2);
        BEGIN
          v_amt := ROUND(p_amount::numeric, 2);
          IF v_amt <= 0 THEN
            RAISE EXCEPTION 'Credit amount must be positive';
          END IF;

          INSERT INTO whatsapp_credit_wallets (tenant_id, balance, total_credited, last_txn_nonce)
          VALUES (p_tenant_id, 0.00, 0.00, 'app_init_' || p_tenant_id)
          ON CONFLICT (tenant_id) DO NOTHING;

          v_nonce := 'app_fn_' || md5(random()::text || clock_timestamp()::text);

          UPDATE whatsapp_credit_wallets
          SET balance = ROUND((balance + v_amt)::numeric, 2),
              total_credited = ROUND((total_credited + v_amt)::numeric, 2),
              last_txn_nonce = v_nonce,
              updated_at = NOW()
          WHERE tenant_id = p_tenant_id
          RETURNING balance, ROUND((balance - v_amt)::numeric, 2) INTO v_after, v_before;

          INSERT INTO whatsapp_credit_transactions (
            tenant_id, transaction_type, message_category, amount, balance_before, balance_after,
            trigger_source, status, description, created_by, created_at
          ) VALUES (
            p_tenant_id, 'credit', 'DB_TOPUP', v_amt, v_before, v_after,
            'database_function', 'completed', COALESCE(NULLIF(TRIM(p_description), ''), 'Database Credit Top-Up'), 'database', NOW()
          );

          RETURN v_after;
        END;
        $$ LANGUAGE plpgsql;
      `.catch(() => {})

      // Idempotent ₹5,000 initial wallet grant for all active tenants (handles tenants table with or without status column)
      const statusColRows = await sql`
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'tenants' AND column_name = 'status'
        LIMIT 1
      `.catch(() => [])
      const hasStatusCol = Array.isArray(statusColRows) && statusColRows.length > 0

      if (hasStatusCol) {
        await sql`
          INSERT INTO whatsapp_credit_wallets (
            tenant_id, balance, total_credited, total_debited,
            utility_rate, marketing_rate, otp_rate, normal_rate, last_txn_nonce
          )
          SELECT
            t.id::text,
            ${INITIAL_ACTIVE_TENANT_WHATSAPP_CREDIT},
            ${INITIAL_ACTIVE_TENANT_WHATSAPP_CREDIT},
            0.00,
            ${DEFAULT_WHATSAPP_RATES.utility_rate},
            ${DEFAULT_WHATSAPP_RATES.marketing_rate},
            ${DEFAULT_WHATSAPP_RATES.otp_rate},
            ${DEFAULT_WHATSAPP_RATES.normal_rate},
            'app_seed_' || t.id::text
          FROM tenants t
          WHERE COALESCE(LOWER(t.status), 'active') = 'active'
          ON CONFLICT (tenant_id) DO NOTHING
        `.catch((err: any) => console.warn("[WA Credits] Seed wallets warning:", err?.message || err))
      } else {
        await sql`
          INSERT INTO whatsapp_credit_wallets (
            tenant_id, balance, total_credited, total_debited,
            utility_rate, marketing_rate, otp_rate, normal_rate, last_txn_nonce
          )
          SELECT
            t.id::text,
            ${INITIAL_ACTIVE_TENANT_WHATSAPP_CREDIT},
            ${INITIAL_ACTIVE_TENANT_WHATSAPP_CREDIT},
            0.00,
            ${DEFAULT_WHATSAPP_RATES.utility_rate},
            ${DEFAULT_WHATSAPP_RATES.marketing_rate},
            ${DEFAULT_WHATSAPP_RATES.otp_rate},
            ${DEFAULT_WHATSAPP_RATES.normal_rate},
            'app_seed_' || t.id::text
          FROM tenants t
          ON CONFLICT (tenant_id) DO NOTHING
        `.catch((err: any) => console.warn("[WA Credits] Seed wallets warning:", err?.message || err))
      }

      await sql`
        INSERT INTO whatsapp_credit_transactions (
          tenant_id, transaction_type, message_category, amount, balance_before, balance_after,
          trigger_source, idempotency_key, status, description, created_by, created_at
        )
        SELECT
          w.tenant_id,
          'credit',
          'INITIAL_GRANT',
          ${INITIAL_ACTIVE_TENANT_WHATSAPP_CREDIT},
          0.00,
          ${INITIAL_ACTIVE_TENANT_WHATSAPP_CREDIT},
          'initial_wallet_grant',
          'initial_grant:' || w.tenant_id,
          'completed',
          'Initial WhatsApp Wallet Credit Grant (₹5,000)',
          'system',
          NOW()
        FROM whatsapp_credit_wallets w
        WHERE w.last_txn_nonce = 'app_seed_' || w.tenant_id
        ON CONFLICT (idempotency_key) DO NOTHING
      `.catch((err: any) => console.warn("[WA Credits] Seed grant txn warning:", err?.message || err))

      schemaInitialized = true
    } catch (err) {
      schemaPromise = null
      console.error("[WA Credits] Error ensuring schema:", err)
    }
  })()

  return schemaPromise
}

function mapWalletRow(row: any): WhatsAppCreditWallet {
  return {
    id: Number(row.id || 0),
    tenant_id: String(row.tenant_id),
    balance: roundCreditCurrency(Number(row.balance || 0)),
    total_credited: roundCreditCurrency(Number(row.total_credited || 0)),
    total_debited: roundCreditCurrency(Number(row.total_debited || 0)),
    utility_rate: roundCreditCurrency(Number(row.utility_rate ?? DEFAULT_WHATSAPP_RATES.utility_rate)),
    marketing_rate: roundCreditCurrency(Number(row.marketing_rate ?? DEFAULT_WHATSAPP_RATES.marketing_rate)),
    otp_rate: roundCreditCurrency(Number(row.otp_rate ?? DEFAULT_WHATSAPP_RATES.otp_rate)),
    normal_rate: roundCreditCurrency(Number(row.normal_rate ?? DEFAULT_WHATSAPP_RATES.normal_rate)),
    low_balance_threshold: roundCreditCurrency(Number(row.low_balance_threshold ?? 100)),
    is_unlimited: Boolean(row.is_unlimited),
    created_at: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updated_at: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  }
}

export async function ensureTenantWhatsAppWallet(sqlClient: any, tenantId: string): Promise<WhatsAppCreditWallet> {
  const sql = sqlClient || defaultSql
  const tid = String(tenantId || "1")
  await ensureWhatsAppCreditSchema(sql)

  const existing = await sql`
    SELECT * FROM whatsapp_credit_wallets WHERE tenant_id = ${tid} LIMIT 1
  `.catch(() => [])

  if (existing && existing.length > 0) {
    return mapWalletRow(existing[0])
  }

  // Check whether this tenant is active -> active tenants start with ₹5,000 idempotently
  const tenantRows = await sql`
    SELECT status FROM tenants WHERE id::text = ${tid} LIMIT 1
  `.catch(() => [])
  const isActive = tenantRows.length === 0 || String(tenantRows[0].status || "active").toLowerCase() === "active"
  const grantAmount = isActive ? INITIAL_ACTIVE_TENANT_WHATSAPP_CREDIT : 0
  const nonce = `app_init_${tid}_${Date.now()}`

  const inserted = await sql`
    INSERT INTO whatsapp_credit_wallets (
      tenant_id, balance, total_credited, total_debited,
      utility_rate, marketing_rate, otp_rate, normal_rate, last_txn_nonce
    ) VALUES (
      ${tid},
      ${grantAmount},
      ${grantAmount},
      0.00,
      ${DEFAULT_WHATSAPP_RATES.utility_rate},
      ${DEFAULT_WHATSAPP_RATES.marketing_rate},
      ${DEFAULT_WHATSAPP_RATES.otp_rate},
      ${DEFAULT_WHATSAPP_RATES.normal_rate},
      ${nonce}
    )
    ON CONFLICT (tenant_id) DO NOTHING
    RETURNING *
  `.catch(() => [])

  if (inserted && inserted.length > 0 && grantAmount > 0) {
    await sql`
      INSERT INTO whatsapp_credit_transactions (
        tenant_id, transaction_type, message_category, amount, balance_before, balance_after,
        trigger_source, idempotency_key, status, description, created_by, created_at
      ) VALUES (
        ${tid},
        'credit',
        'INITIAL_GRANT',
        ${grantAmount},
        0.00,
        ${grantAmount},
        'initial_wallet_grant',
        ${"initial_grant:" + tid},
        'completed',
        'Initial WhatsApp Wallet Credit Grant (₹5,000)',
        'system',
        NOW()
      )
      ON CONFLICT (idempotency_key) DO NOTHING
    `.catch(() => {})
    return mapWalletRow(inserted[0])
  }

  const fallback = await sql`
    SELECT * FROM whatsapp_credit_wallets WHERE tenant_id = ${tid} LIMIT 1
  `.catch(() => [])

  if (fallback && fallback.length > 0) {
    return mapWalletRow(fallback[0])
  }

  return {
    id: 0,
    tenant_id: tid,
    balance: grantAmount,
    total_credited: grantAmount,
    total_debited: 0,
    ...DEFAULT_WHATSAPP_RATES,
    low_balance_threshold: 100,
    is_unlimited: false,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }
}

export async function getTenantWhatsAppWallet(sqlClient: any, tenantId: string): Promise<WhatsAppCreditWallet> {
  return await ensureTenantWhatsAppWallet(sqlClient, tenantId)
}

/**
 * Inspect synced Meta/Fonada templates & canonical template definitions to determine exact
 * billing category (`NORMAL` | `UTILITY` | `OTP` | `MARKETING`).
 */
export async function resolveMetaTemplateBillingCategory(params: {
  accountId?: string | null
  templateName?: string | null
  explicitCategory?: string | null
  eventType?: string | null
  isTemplateMessage?: boolean
}): Promise<WhatsAppBillingCategory> {
  if (params.explicitCategory) {
    return normalizeBillingCategory(params.explicitCategory)
  }

  const cleanTpl = String(params.templateName || "").trim().toLowerCase()
  if (cleanTpl) {
    // 1. Check live synced Fonada templates (bounded 1.2s timeout so sends never stall)
    if (params.accountId) {
      try {
        const { getCachedFonadaTemplates } = await import("@/lib/fonada-ai")
        const templates = await Promise.race([
          getCachedFonadaTemplates(params.accountId).catch(() => []),
          new Promise<any[]>((resolve) => setTimeout(() => resolve([]), 1200)),
        ])
        const matched = (Array.isArray(templates) ? templates : []).find(
          (t: any) => String(t?.template_name || t?.name || "").toLowerCase() === cleanTpl,
        )
        if (matched?.category) {
          return normalizeBillingCategory(matched.category)
        }
      } catch {}
    }

    // 2. Check canonical template table
    const canonical = CANONICAL_SALON_TEMPLATES.find(
      (t) => t.name.toLowerCase() === cleanTpl || String(t.template_name || "").toLowerCase() === cleanTpl,
    )
    if (canonical?.category) {
      return resolveWhatsAppBillingCategory({
        metaCategory: canonical.category,
        templateName: cleanTpl,
        eventType: params.eventType,
        isTemplateMessage: params.isTemplateMessage,
      })
    }
  }

  return resolveWhatsAppBillingCategory({
    templateName: params.templateName,
    eventType: params.eventType,
    isTemplateMessage: params.isTemplateMessage,
  })
}

/**
 * Atomically check balance & debit WhatsApp credits before hitting the external gateway.
 * Returns `insufficientCredits: true` if balance < required message rate.
 */
export async function reserveWhatsAppCredit(params: ReserveCreditParams): Promise<ReserveCreditResult> {
  const sql = params.sql || defaultSql
  const tid = String(params.tenantId || "1")
  const wallet = await ensureTenantWhatsAppWallet(sql, tid)

  const cost = getRateForCategory(params.category, wallet)

  if (wallet.is_unlimited || cost <= 0) {
    return {
      ok: true,
      transactionId: null,
      amountCharged: 0,
      category: params.category,
      balanceBefore: wallet.balance,
      balanceAfter: wallet.balance,
      isUnlimited: wallet.is_unlimited,
    }
  }

  if (params.idempotencyKey) {
    const existingTxn = await sql`
      SELECT id, amount, balance_before, balance_after, status
      FROM whatsapp_credit_transactions
      WHERE idempotency_key = ${params.idempotencyKey}
      LIMIT 1
    `.catch(() => [])
    if (existingTxn && existingTxn.length > 0 && existingTxn[0].status === "completed") {
      return {
        ok: true,
        transactionId: Number(existingTxn[0].id),
        amountCharged: roundCreditCurrency(Number(existingTxn[0].amount)),
        category: params.category,
        balanceBefore: roundCreditCurrency(Number(existingTxn[0].balance_before)),
        balanceAfter: roundCreditCurrency(Number(existingTxn[0].balance_after)),
      }
    }
  }

  const nonce = `app_deb_${randomUUID()}`

  if (wallet.id === 0) {
    return {
      ok: false,
      insufficientCredits: false,
      category: params.category,
      requiredAmount: cost,
      currentBalance: wallet.balance,
      message: "WhatsApp credit wallet table is unavailable in database.",
    }
  }

  let debitError: string | null = null
  const debitedRows = await sql`
    UPDATE whatsapp_credit_wallets
    SET
      balance = ROUND((balance - ${cost})::numeric, 2),
      total_debited = ROUND((total_debited + ${cost})::numeric, 2),
      last_txn_nonce = ${nonce},
      updated_at = NOW()
    WHERE tenant_id = ${tid}
      AND balance >= ${cost}
    RETURNING balance, ROUND((balance + ${cost})::numeric, 2) as balance_before
  `.catch((err: any) => {
    debitError = err?.message || "Failed to update WhatsApp wallet balance"
    console.error("[WA Credits] Debit update SQL error:", debitError)
    return []
  })

  if (debitError) {
    return {
      ok: false,
      insufficientCredits: false,
      category: params.category,
      requiredAmount: cost,
      currentBalance: wallet.balance,
      message: `WhatsApp wallet database error: ${debitError}`,
    }
  }

  if (!debitedRows || debitedRows.length === 0) {
    const latest = await getTenantWhatsAppWallet(sql, tid)
    return {
      ok: false,
      insufficientCredits: true,
      category: params.category,
      requiredAmount: cost,
      currentBalance: latest.balance,
      message: `Insufficient WhatsApp credits (₹${cost.toFixed(2)} needed for ${params.category}, wallet balance: ₹${latest.balance.toFixed(2)}). Please top up your WhatsApp wallet.`,
    }
  }

  const balanceAfter = roundCreditCurrency(Number(debitedRows[0].balance))
  const balanceBefore = roundCreditCurrency(Number(debitedRows[0].balance_before))
  const desc =
    params.description ||
    (params.templateName
      ? `${params.category} template: ${params.templateName}`
      : `${params.category} message`)

  const txnRows = await sql`
    INSERT INTO whatsapp_credit_transactions (
      tenant_id, transaction_type, message_category, amount, balance_before, balance_after,
      template_name, trigger_source, recipient_phone, idempotency_key, status, description, created_by, created_at
    ) VALUES (
      ${tid},
      'debit',
      ${params.category},
      ${cost},
      ${balanceBefore},
      ${balanceAfter},
      ${params.templateName || null},
      ${params.triggerSource || null},
      ${params.recipientPhone || null},
      ${params.idempotencyKey || null},
      'completed',
      ${desc},
      'system',
      NOW()
    )
    RETURNING id
  `.catch(() => [])

  return {
    ok: true,
    transactionId: txnRows?.[0]?.id ? Number(txnRows[0].id) : null,
    amountCharged: cost,
    category: params.category,
    balanceBefore,
    balanceAfter,
  }
}

export interface BatchReserveCreditResult {
  ok: boolean
  insufficientCredits?: boolean
  category: WhatsAppBillingCategory
  unitCost: number
  reservedCount: number
  totalCharged: number
  transactionIds: Array<number | null>
  isUnlimited?: boolean
  message?: string
}

/**
 * Atomically debit WhatsApp credits for a batch of recipients in 2 SQL roundtrips
 * (single wallet UPDATE + multi-row ledger INSERT), capping cleanly at affordable balance.
 */
export async function reserveWhatsAppCreditsBatch(params: {
  sql?: any
  tenantId: string
  category: WhatsAppBillingCategory
  recipientPhones: string[]
  templateName?: string | null
  triggerSource?: string | null
  description?: string | null
}): Promise<BatchReserveCreditResult> {
  const sql = params.sql || defaultSql
  const tid = String(params.tenantId || "1")
  const phones = params.recipientPhones || []
  if (phones.length === 0) {
    return {
      ok: true,
      category: params.category,
      unitCost: 0,
      reservedCount: 0,
      totalCharged: 0,
      transactionIds: [],
    }
  }

  let wallet = await ensureTenantWhatsAppWallet(sql, tid)
  const unitCost = getRateForCategory(params.category, wallet)
  const unitPaise = toPaise(unitCost)

  if (wallet.is_unlimited || unitPaise <= 0) {
    return {
      ok: true,
      category: params.category,
      unitCost: 0,
      reservedCount: phones.length,
      totalCharged: 0,
      transactionIds: phones.map(() => null),
      isUnlimited: wallet.is_unlimited,
    }
  }

  if (wallet.id === 0) {
    return {
      ok: false,
      insufficientCredits: false,
      category: params.category,
      unitCost,
      reservedCount: 0,
      totalCharged: 0,
      transactionIds: [],
      message: "WhatsApp credit wallet table is unavailable in database.",
    }
  }

  let debitedRows: any[] = []
  let countToReserve = 0
  let totalCost = 0

  for (let attempt = 0; attempt < 2; attempt++) {
    const balancePaise = toPaise(wallet.balance)
    countToReserve = Math.min(phones.length, Math.floor(balancePaise / unitPaise))
    if (countToReserve <= 0) {
      return {
        ok: false,
        insufficientCredits: true,
        category: params.category,
        unitCost,
        reservedCount: 0,
        totalCharged: 0,
        transactionIds: [],
        message: `Insufficient WhatsApp credits (₹${unitCost.toFixed(2)}/msg needed for ${params.category}, wallet balance: ₹${wallet.balance.toFixed(2)}). Please top up your WhatsApp wallet.`,
      }
    }

    totalCost = fromPaise(countToReserve * unitPaise)
    const nonce = `app_deb_${randomUUID()}`
    debitedRows = await sql`
      UPDATE whatsapp_credit_wallets
      SET
        balance = ROUND((balance - ${totalCost})::numeric, 2),
        total_debited = ROUND((total_debited + ${totalCost})::numeric, 2),
        last_txn_nonce = ${nonce},
        updated_at = NOW()
      WHERE tenant_id = ${tid}
        AND balance >= ${totalCost}
      RETURNING balance, ROUND((balance + ${totalCost})::numeric, 2) as balance_before
    `.catch(() => [])

    if (debitedRows && debitedRows.length > 0) break
    wallet = await getTenantWhatsAppWallet(sql, tid)
  }

  if (!debitedRows || debitedRows.length === 0) {
    return {
      ok: false,
      insufficientCredits: true,
      category: params.category,
      unitCost,
      reservedCount: 0,
      totalCharged: 0,
      transactionIds: [],
      message: `Insufficient WhatsApp credits for batch send (wallet balance: ₹${wallet.balance.toFixed(2)}).`,
    }
  }

  const startBeforePaise = toPaise(Number(debitedRows[0].balance_before))
  const desc =
    params.description ||
    (params.templateName
      ? `${params.category} template: ${params.templateName}`
      : `${params.category} message`)

  const reservedPhones = phones.slice(0, countToReserve)
  const amounts = reservedPhones.map(() => unitCost)
  const befores = reservedPhones.map((_, i) => fromPaise(startBeforePaise - i * unitPaise))
  const afters = reservedPhones.map((_, i) => fromPaise(startBeforePaise - (i + 1) * unitPaise))

  const inserted = await sql`
    INSERT INTO whatsapp_credit_transactions (
      tenant_id, transaction_type, message_category, amount, balance_before, balance_after,
      template_name, trigger_source, recipient_phone, status, description, created_by, created_at
    )
    SELECT
      ${tid},
      'debit',
      ${params.category},
      t.amt,
      t.b_before,
      t.b_after,
      ${params.templateName || null},
      ${params.triggerSource || null},
      t.phone,
      'completed',
      ${desc},
      'system',
      NOW()
    FROM unnest(
      ${reservedPhones}::text[],
      ${amounts}::numeric[],
      ${befores}::numeric[],
      ${afters}::numeric[]
    ) AS t(phone, amt, b_before, b_after)
    RETURNING id
  `.catch((err: any) => {
    console.warn("[WA Credits] Batch ledger insert warning:", err?.message || err)
    return []
  })

  const transactionIds = reservedPhones.map((_, i) =>
    inserted?.[i]?.id ? Number(inserted[i].id) : null
  )

  return {
    ok: true,
    category: params.category,
    unitCost,
    reservedCount: countToReserve,
    totalCharged: totalCost,
    transactionIds,
  }
}

export async function finalizeWhatsAppCreditMsgIdBatch(
  sqlClient: any,
  transactionIds: Array<number | null | undefined>,
  msgId: string | null | undefined,
): Promise<void> {
  const validIds = (transactionIds || []).filter((id): id is number => Number.isFinite(Number(id)) && Number(id) > 0)
  if (validIds.length === 0 || !msgId) return
  const sql = sqlClient || defaultSql
  await sql`
    UPDATE whatsapp_credit_transactions
    SET msg_id = ${String(msgId)}
    WHERE id = ANY(${validIds}::bigint[])
  `.catch(() => {})
}

export async function refundWhatsAppCreditsBatch(params: {
  sql?: any
  tenantId: string
  transactionIds: Array<number | null | undefined>
  reason?: string
}): Promise<number> {
  const validIds = (params.transactionIds || []).filter((id): id is number => Number.isFinite(Number(id)) && Number(id) > 0)
  if (validIds.length === 0) return 0
  const sql = params.sql || defaultSql
  const tid = String(params.tenantId || "1")

  try {
    const marked = await sql`
      UPDATE whatsapp_credit_transactions
      SET status = 'refunded'
      WHERE id = ANY(${validIds}::bigint[])
        AND tenant_id = ${tid}
        AND transaction_type = 'debit'
        AND status = 'completed'
      RETURNING id, amount, message_category, template_name, trigger_source, recipient_phone, msg_id
    `
    if (!marked || marked.length === 0) return 0

    let totalRefundPaise = 0
    for (const r of marked) {
      totalRefundPaise += toPaise(Number(r.amount || 0))
    }
    const totalRefund = fromPaise(totalRefundPaise)
    if (totalRefund <= 0) return 0

    const nonce = `app_ref_${randomUUID()}`
    const updatedWallet = await sql`
      UPDATE whatsapp_credit_wallets
      SET
        balance = ROUND((balance + ${totalRefund})::numeric, 2),
        total_debited = GREATEST(0.00, ROUND((total_debited - ${totalRefund})::numeric, 2)),
        last_txn_nonce = ${nonce},
        updated_at = NOW()
      WHERE tenant_id = ${tid}
      RETURNING balance, ROUND((balance - ${totalRefund})::numeric, 2) as balance_before
    `
    if (!updatedWallet || updatedWallet.length === 0) return 0

    let runningPaise = toPaise(Number(updatedWallet[0].balance_before))
    const idsToInsert: string[] = []
    const cats: string[] = []
    const amts: number[] = []
    const befores: number[] = []
    const afters: number[] = []
    const tpls: Array<string | null> = []
    const srcs: Array<string | null> = []
    const phones: Array<string | null> = []
    const msgIds: Array<string | null> = []
    const idempKeys: string[] = []
    const descs: string[] = []

    for (const orig of marked) {
      const amtPaise = toPaise(Number(orig.amount || 0))
      if (amtPaise <= 0) continue
      const amt = fromPaise(amtPaise)
      befores.push(fromPaise(runningPaise))
      runningPaise += amtPaise
      afters.push(fromPaise(runningPaise))
      idsToInsert.push(tid)
      cats.push(String(orig.message_category || "MARKETING"))
      amts.push(amt)
      tpls.push(orig.template_name || null)
      srcs.push(orig.trigger_source || null)
      phones.push(orig.recipient_phone || null)
      msgIds.push(orig.msg_id || null)
      idempKeys.push("refund:" + String(orig.id))
      descs.push(
        params.reason
          ? `Refund (${orig.message_category}): ${params.reason}`
          : `Auto-refund for failed ${orig.message_category} dispatch`
      )
    }

    if (amts.length > 0) {
      await sql`
        INSERT INTO whatsapp_credit_transactions (
          tenant_id, transaction_type, message_category, amount, balance_before, balance_after,
          template_name, trigger_source, recipient_phone, msg_id, idempotency_key, status, description, created_by, created_at
        )
        SELECT
          t.tid,
          'refund',
          t.cat,
          t.amt,
          t.b_before,
          t.b_after,
          t.tpl,
          t.src,
          t.phone,
          t.mid,
          t.ikey,
          'completed',
          t.descr,
          'system',
          NOW()
        FROM unnest(
          ${idsToInsert}::varchar[],
          ${cats}::varchar[],
          ${amts}::numeric[],
          ${befores}::numeric[],
          ${afters}::numeric[],
          ${tpls}::varchar[],
          ${srcs}::varchar[],
          ${phones}::varchar[],
          ${msgIds}::varchar[],
          ${idempKeys}::varchar[],
          ${descs}::text[]
        ) AS t(tid, cat, amt, b_before, b_after, tpl, src, phone, mid, ikey, descr)
        ON CONFLICT (idempotency_key) DO NOTHING
      `.catch(() => {})
    }

    return marked.length
  } catch (err) {
    console.error("[WA Credits] refundWhatsAppCreditsBatch error:", err)
    return 0
  }
}

export async function finalizeWhatsAppCreditMsgId(
  sqlClient: any,
  transactionId: number | null | undefined,
  msgId: string | null | undefined,
): Promise<void> {
  if (!transactionId || !msgId) return
  const sql = sqlClient || defaultSql
  await sql`
    UPDATE whatsapp_credit_transactions
    SET msg_id = ${String(msgId)}
    WHERE id = ${transactionId}
  `.catch(() => {})
}

export async function refundWhatsAppCredit(params: {
  sql?: any
  tenantId: string
  transactionId: number | null | undefined
  reason?: string
}): Promise<boolean> {
  if (!params.transactionId) return false
  const sql = params.sql || defaultSql
  const tid = String(params.tenantId || "1")

  try {
    // Conditional transition prevents double-refund under any retry/concurrency
    const marked = await sql`
      UPDATE whatsapp_credit_transactions
      SET status = 'refunded'
      WHERE id = ${params.transactionId}
        AND tenant_id = ${tid}
        AND transaction_type = 'debit'
        AND status = 'completed'
      RETURNING amount, message_category, template_name, trigger_source, recipient_phone, msg_id
    `
    if (!marked || marked.length === 0) return false

    const orig = marked[0]
    const refundAmt = roundCreditCurrency(Number(orig.amount || 0))
    if (refundAmt <= 0) return false

    const nonce = `app_ref_${randomUUID()}`
    const updatedWallet = await sql`
      UPDATE whatsapp_credit_wallets
      SET
        balance = ROUND((balance + ${refundAmt})::numeric, 2),
        total_debited = GREATEST(0.00, ROUND((total_debited - ${refundAmt})::numeric, 2)),
        last_txn_nonce = ${nonce},
        updated_at = NOW()
      WHERE tenant_id = ${tid}
      RETURNING balance, ROUND((balance - ${refundAmt})::numeric, 2) as balance_before
    `
    if (!updatedWallet || updatedWallet.length === 0) return false

    const balanceAfter = roundCreditCurrency(Number(updatedWallet[0].balance))
    const balanceBefore = roundCreditCurrency(Number(updatedWallet[0].balance_before))
    const refundDesc = params.reason
      ? `Refund (${orig.message_category}): ${params.reason}`
      : `Auto-refund for failed ${orig.message_category} dispatch`

    await sql`
      INSERT INTO whatsapp_credit_transactions (
        tenant_id, transaction_type, message_category, amount, balance_before, balance_after,
        template_name, trigger_source, recipient_phone, msg_id, idempotency_key, status, description, created_by, created_at
      ) VALUES (
        ${tid},
        'refund',
        ${orig.message_category},
        ${refundAmt},
        ${balanceBefore},
        ${balanceAfter},
        ${orig.template_name || null},
        ${orig.trigger_source || null},
        ${orig.recipient_phone || null},
        ${orig.msg_id || null},
        ${"refund:" + String(params.transactionId)},
        'completed',
        ${refundDesc},
        'system',
        NOW()
      )
      ON CONFLICT (idempotency_key) DO NOTHING
    `

    return true
  } catch (err) {
    console.error("[WA Credits] refundWhatsAppCredit error:", err)
    return false
  }
}

export async function refundWhatsAppCreditByMsgId(
  sqlClient: any,
  tenantId: string,
  msgId: string | null | undefined,
  reason = "Delivery failure reported by gateway",
): Promise<boolean> {
  if (!msgId || !tenantId) return false
  const sql = sqlClient || defaultSql
  const tid = String(tenantId)

  try {
    const rows = await sql`
      SELECT id FROM whatsapp_credit_transactions
      WHERE tenant_id = ${tid}
        AND msg_id = ${String(msgId)}
        AND transaction_type = 'debit'
        AND status = 'completed'
      ORDER BY id DESC
      LIMIT 1
    `.catch(() => [])

    if (!rows || rows.length === 0) return false
    return await refundWhatsAppCredit({
      sql,
      tenantId: tid,
      transactionId: Number(rows[0].id),
      reason,
    })
  } catch {
    return false
  }
}
