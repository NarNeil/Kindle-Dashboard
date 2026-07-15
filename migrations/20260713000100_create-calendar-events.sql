-- Apple Calendar (incl. Google calendars surfaced inside Apple Calendar) agenda.
-- Only title + timing are stored. Descriptions, attendees and locations are
-- deliberately NOT stored to minimise private data on the backend.
CREATE TABLE IF NOT EXISTS calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source TEXT NOT NULL DEFAULT 'apple_calendar_ios' CHECK (length(trim(source)) > 0),
  external_id TEXT NOT NULL CHECK (length(trim(external_id)) > 0),
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ,
  all_day BOOLEAN NOT NULL DEFAULT FALSE,
  calendar_name TEXT,
  -- Local (Australia/Sydney) calendar date used for fast per-day agenda lookups.
  local_date DATE NOT NULL,
  -- Sortable local start time as minutes-from-midnight (0..1439); -1 for all-day.
  start_minute INTEGER NOT NULL DEFAULT -1 CHECK (start_minute >= -1 AND start_minute <= 1439),
  timezone TEXT NOT NULL DEFAULT 'Australia/Sydney' CHECK (length(trim(timezone)) > 0),
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT calendar_events_source_external_key UNIQUE (source, external_id)
);

CREATE INDEX IF NOT EXISTS calendar_events_local_date_idx
  ON calendar_events (local_date, start_minute);

DROP TRIGGER IF EXISTS calendar_events_updated_at ON calendar_events;
CREATE TRIGGER calendar_events_updated_at
  BEFORE UPDATE ON calendar_events
  FOR EACH ROW
  EXECUTE FUNCTION system.update_updated_at();

-- Match the security posture of the other private tables.
ALTER TABLE calendar_events ENABLE ROW LEVEL SECURITY;
