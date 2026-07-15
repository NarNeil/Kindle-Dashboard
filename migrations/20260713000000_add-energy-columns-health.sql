-- Additive: add Active/Resting energy so Calories Out can be derived.
-- Existing dietary_energy_kcal (Calories In) and other columns are untouched.
ALTER TABLE health_daily_summaries
  ADD COLUMN IF NOT EXISTS active_energy_kcal NUMERIC(10, 2) NOT NULL DEFAULT 0
    CHECK (active_energy_kcal >= 0),
  ADD COLUMN IF NOT EXISTS resting_energy_kcal NUMERIC(10, 2) NOT NULL DEFAULT 0
    CHECK (resting_energy_kcal >= 0);

-- total_energy_out_kcal and net_energy_kcal are intentionally NOT stored:
-- they are derived server-side in the dashboard payload so every client
-- (Kindle, future web) uses the identical calculation:
--   total_energy_out_kcal = active_energy_kcal + resting_energy_kcal
--   net_energy_kcal       = dietary_energy_kcal - total_energy_out_kcal
