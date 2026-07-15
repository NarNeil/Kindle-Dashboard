// Runtime-agnostic tests for the dashboard's pure calculations:
//   - Calories Out = Active + Resting
//   - Net Calories = Calories In - Calories Out
//   - Australia/Sydney UTC offset across daylight-saving boundaries
//   - Agenda time labels and local date/minute derivation
//
// These functions MIRROR the implementations in:
//   functions/kindle-dashboard-data.ts (localOffset, eventTimeLabel)
//   functions/iphone-sync.ts           (localDate, localMinute, energy math)
// Keep them in sync. Run:  node scripts/tests/dashboard-calc.test.mjs
//
// No external dependencies; uses Node's built-in Intl (full ICU).

// ---- mirrored pure functions -------------------------------------------------

function localOffset(timezone, localDate) {
  const [year, month, day] = localDate.split("-").map(Number);
  const utcNoon = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false
  }).formatToParts(utcNoon);
  const b = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(
    Number(b.year), Number(b.month) - 1, Number(b.day),
    Number(b.hour === "24" ? "0" : b.hour), Number(b.minute), Number(b.second)
  );
  const offsetMinutes = Math.round((asUtc - utcNoon.getTime()) / 60000);
  const sign = offsetMinutes < 0 ? "-" : "+";
  const abs = Math.abs(offsetMinutes);
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
}

function eventTimeLabel(allDay, startMinute) {
  if (allDay || !Number.isFinite(Number(startMinute)) || Number(startMinute) < 0) return "ALL DAY";
  const minute = Math.max(0, Math.min(1439, Math.round(Number(startMinute))));
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

function localDate(iso, timezone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date(iso));
  const b = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${b.year}-${b.month}-${b.day}`;
}

function localMinute(iso, timezone) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: false
  }).formatToParts(new Date(iso));
  const b = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = Number(b.hour === "24" ? "0" : b.hour);
  return Math.max(0, Math.min(1439, hour * 60 + Number(b.minute)));
}

function totalEnergyOut(active, resting) { return active + resting; }
function netEnergy(caloriesIn, active, resting) { return caloriesIn - totalEnergyOut(active, resting); }

// ---- tiny test harness -------------------------------------------------------

let passed = 0, failed = 0;
function eq(actual, expected, name) {
  if (actual === expected) { passed++; console.log(`  ok   ${name}`); }
  else { failed++; console.error(`  FAIL ${name}\n         expected ${JSON.stringify(expected)}\n         actual   ${JSON.stringify(actual)}`); }
}

console.log("Calories Out / Net:");
eq(totalEnergyOut(620, 1500), 2120, "out = active(620) + resting(1500)");
eq(netEnergy(1450, 620, 1500), -670, "net = in(1450) - out(2120) = -670 (deficit)");
eq(netEnergy(2600, 300, 1500), 800, "net positive = surplus");
eq(netEnergy(0, 0, 0), 0, "all-zero day");

console.log("Australia/Sydney offset (DST-aware, 2026):");
eq(localOffset("Australia/Sydney", "2026-01-15"), "+11:00", "summer AEDT +11:00");
eq(localOffset("Australia/Sydney", "2026-07-13"), "+10:00", "winter AEST +10:00");
// DST ends first Sunday April 2026 (Apr 5, 3am -> 2am). Starts first Sunday Oct (Oct 4, 2am -> 3am).
eq(localOffset("Australia/Sydney", "2026-04-04"), "+11:00", "day before autumn switch = AEDT");
eq(localOffset("Australia/Sydney", "2026-04-05"), "+10:00", "autumn switch day (noon) = AEST");
eq(localOffset("Australia/Sydney", "2026-10-03"), "+10:00", "day before spring switch = AEST");
eq(localOffset("Australia/Sydney", "2026-10-04"), "+11:00", "spring switch day (noon) = AEDT");

console.log("Agenda time labels:");
eq(eventTimeLabel(false, 600), "10:00", "600 min -> 10:00");
eq(eventTimeLabel(false, 990), "16:30", "990 min -> 16:30");
eq(eventTimeLabel(true, -1), "ALL DAY", "all-day");
eq(eventTimeLabel(false, -1), "ALL DAY", "timed with no minute -> ALL DAY");

console.log("Local date/minute in Sydney:");
// Winter (+10): 2026-07-12T20:00Z -> 2026-07-13 06:00 local
eq(localDate("2026-07-12T20:00:00Z", "Australia/Sydney"), "2026-07-13", "UTC evening -> next Sydney date (winter)");
eq(localMinute("2026-07-12T20:00:00Z", "Australia/Sydney"), 360, "06:00 local = 360 min");
// Summer (+11): 2026-01-14T23:30Z -> 2026-01-15 10:30 local
eq(localDate("2026-01-14T23:30:00Z", "Australia/Sydney"), "2026-01-15", "UTC -> next Sydney date (summer)");
eq(localMinute("2026-01-14T23:30:00Z", "Australia/Sydney"), 630, "10:30 local = 630 min");

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
