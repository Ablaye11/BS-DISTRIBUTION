-- =============================================================================
-- BS ALVÉOLES DU SÉNÉGAL SARL — Schéma PostgreSQL Production
-- Compatible Supabase, Neon, Railway Postgres, Render Postgres, VPS Postgres
-- =============================================================================

CREATE TABLE IF NOT EXISTS erp_records (
  table_name  TEXT NOT NULL,
  record_id   TEXT NOT NULL,
  data        JSONB NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (table_name, record_id)
);

CREATE INDEX IF NOT EXISTS idx_erp_records_table_name
  ON erp_records (table_name);

CREATE INDEX IF NOT EXISTS idx_erp_records_updated_at
  ON erp_records (updated_at DESC);

CREATE TABLE IF NOT EXISTS sync_events (
  id          BIGSERIAL PRIMARY KEY,
  mutation_id TEXT,
  table_name  TEXT NOT NULL,
  record_id   TEXT,
  operation   TEXT NOT NULL CHECK (operation IN ('PUT', 'DELETE', 'BULK_PUT')),
  user_nom    TEXT,
  user_role   TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sync_events_created_at
  ON sync_events (created_at DESC);

