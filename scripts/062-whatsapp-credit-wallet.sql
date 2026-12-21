-- WhatsApp Credit-Based Wallet & Transaction Ledger Schema
-- Safe to run multiple times (idempotent).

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
);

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
);

CREATE INDEX IF NOT EXISTS idx_wa_credit_wallets_tenant ON whatsapp_credit_wallets(tenant_id);
CREATE INDEX IF NOT EXISTS idx_wa_credit_txn_tenant_created ON whatsapp_credit_transactions(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wa_credit_txn_category ON whatsapp_credit_transactions(tenant_id, message_category);
CREATE INDEX IF NOT EXISTS idx_wa_credit_txn_msg_id ON whatsapp_credit_transactions(msg_id);

-- Automatically adjust total_credited & log transactions when balance is inserted/updated directly in Neon DB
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

DROP TRIGGER IF EXISTS trg_wa_wallet_before_insert ON whatsapp_credit_wallets;
CREATE TRIGGER trg_wa_wallet_before_insert
  BEFORE INSERT ON whatsapp_credit_wallets
  FOR EACH ROW
  EXECUTE FUNCTION fn_wa_wallet_before_insert();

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

DROP TRIGGER IF EXISTS trg_wa_wallet_after_insert ON whatsapp_credit_wallets;
CREATE TRIGGER trg_wa_wallet_after_insert
  AFTER INSERT ON whatsapp_credit_wallets
  FOR EACH ROW
  EXECUTE FUNCTION fn_wa_wallet_after_insert();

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

DROP TRIGGER IF EXISTS trg_wa_wallet_before_update ON whatsapp_credit_wallets;
CREATE TRIGGER trg_wa_wallet_before_update
  BEFORE UPDATE ON whatsapp_credit_wallets
  FOR EACH ROW
  EXECUTE FUNCTION fn_wa_wallet_before_update();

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

DROP TRIGGER IF EXISTS trg_wa_wallet_after_update ON whatsapp_credit_wallets;
CREATE TRIGGER trg_wa_wallet_after_update
  AFTER UPDATE ON whatsapp_credit_wallets
  FOR EACH ROW
  EXECUTE FUNCTION fn_wa_wallet_after_update();

-- Convenience SQL helper for manual DB credits:
-- Example: SELECT add_whatsapp_credits('2', 5000, 'UPI Recharge');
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

-- Seed initial ₹5,000 wallet balance for all existing active tenants (idempotent; supports tenants with or without status column)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tenants' AND column_name = 'status'
  ) THEN
    INSERT INTO whatsapp_credit_wallets (
      tenant_id, balance, total_credited, total_debited,
      utility_rate, marketing_rate, otp_rate, normal_rate, last_txn_nonce
    )
    SELECT
      t.id::text, 5000.00, 5000.00, 0.00, 0.20, 0.90, 0.20, 0.10, 'app_seed_' || t.id::text
    FROM tenants t
    WHERE COALESCE(LOWER(t.status), 'active') = 'active'
    ON CONFLICT (tenant_id) DO NOTHING;
  ELSE
    INSERT INTO whatsapp_credit_wallets (
      tenant_id, balance, total_credited, total_debited,
      utility_rate, marketing_rate, otp_rate, normal_rate, last_txn_nonce
    )
    SELECT
      t.id::text, 5000.00, 5000.00, 0.00, 0.20, 0.90, 0.20, 0.10, 'app_seed_' || t.id::text
    FROM tenants t
    ON CONFLICT (tenant_id) DO NOTHING;
  END IF;
END $$;

INSERT INTO whatsapp_credit_transactions (
  tenant_id, transaction_type, message_category, amount, balance_before, balance_after,
  trigger_source, idempotency_key, status, description, created_by, created_at
)
SELECT
  w.tenant_id,
  'credit',
  'INITIAL_GRANT',
  5000.00,
  0.00,
  5000.00,
  'initial_wallet_grant',
  'initial_grant:' || w.tenant_id,
  'completed',
  'Initial WhatsApp Wallet Credit Grant (₹5,000)',
  'system',
  NOW()
FROM whatsapp_credit_wallets w
WHERE w.last_txn_nonce = 'app_seed_' || w.tenant_id
ON CONFLICT (idempotency_key) DO NOTHING;
