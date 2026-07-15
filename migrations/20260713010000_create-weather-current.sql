-- Single-row cache of current weather (Open-Meteo, no API key). Refreshed
-- server-side in kindle-dashboard-data when older than ~15 min, so the Kindle
-- never calls a weather API directly and refreshes weather with everything else.
CREATE TABLE IF NOT EXISTS weather_current (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  temp_c NUMERIC(5, 1) NOT NULL DEFAULT 0,
  feels_like_c NUMERIC(5, 1) NOT NULL DEFAULT 0,
  weather_code INTEGER NOT NULL DEFAULT 0,
  is_day BOOLEAN NOT NULL DEFAULT TRUE,
  condition TEXT NOT NULL DEFAULT '',
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS weather_current_updated_at ON weather_current;
CREATE TRIGGER weather_current_updated_at
  BEFORE UPDATE ON weather_current
  FOR EACH ROW
  EXECUTE FUNCTION system.update_updated_at();

ALTER TABLE weather_current ENABLE ROW LEVEL SECURITY;
