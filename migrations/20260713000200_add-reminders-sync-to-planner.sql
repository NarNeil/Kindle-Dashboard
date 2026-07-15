-- Let planner_items carry a stable Apple Reminders identity so the iPhone sync
-- can upsert without creating duplicates. Existing rows (Telegram/manual) keep
-- source='manual' and external_id=NULL, so they are never touched by reminder
-- pruning (see functions/iphone-sync.ts).
ALTER TABLE planner_items
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'manual'
    CHECK (length(trim(source)) > 0),
  ADD COLUMN IF NOT EXISTS external_id TEXT,
  ADD COLUMN IF NOT EXISTS external_updated_at TIMESTAMPTZ;

-- Dedupe key for reminder-sourced items only (partial unique index leaves
-- manual/Telegram items unconstrained).
CREATE UNIQUE INDEX IF NOT EXISTS planner_items_source_external_key
  ON planner_items (source, external_id)
  WHERE external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS planner_items_source_list_idx
  ON planner_items (source, list_key);
