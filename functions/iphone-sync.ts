import { createAdminClient } from "npm:@insforge/sdk";

// Single authenticated endpoint the iPhone Apple Shortcut posts to.
// It ingests Apple Health, Apple Calendar and Apple Reminders in one request.
// Auth: strong shared secret in the `x-iphone-sync-token` header (IPHONE_SYNC_TOKEN).
// It NEVER receives or exposes InsForge admin keys.

const DEFAULT_TIMEZONE = "Australia/Sydney";
const MAX_CALENDAR_EVENTS = 200;
const MAX_REMINDERS_PER_LIST = 300;
const MAX_TEXT_LEN = 300;

const HEALTH_SOURCE = "apple_health_ios";
const CALENDAR_SOURCE = "apple_calendar_ios";
const REMINDER_SOURCE = "apple_reminders_ios";

type HealthInput = {
  date?: string;
  steps?: number;
  dietary_energy_kcal?: number;
  active_energy_kcal?: number;
  resting_energy_kcal?: number;
  protein_g?: number;
  carbs_g?: number;
  fat_g?: number;
};

type CalendarEventInput = {
  external_id?: string;
  title?: string;
  start_at?: string;
  end_at?: string | null;
  all_day?: boolean;
  calendar_name?: string | null;
};

type ReminderInput = {
  external_id?: string;
  text?: string;
  completed?: boolean;
  updated_at?: string | null;
};

type SyncPayload = {
  timezone?: string;
  health?: HealthInput;
  calendar_events?: CalendarEventInput[];
  // Optional inclusive local-date window [start, end] the calendar covers.
  // When present the sync replaces ALL apple_calendar events in that window,
  // so removed/moved events and empty days are handled cleanly.
  calendar_window?: { start?: string; end?: string };
  reminders?: {
    chores?: ReminderInput[];
    groceries?: ReminderInput[];
  };
  // ---- Simple text form (much easier to build in Apple Shortcuts) ----
  // Newline-separated reminder names. Each non-empty line becomes one item.
  chores_text?: string;
  groceries_text?: string;
  // Newline-separated calendar lines, each "ISO8601_START|Title" (a line with
  // no "|" or no start time is treated as an all-day event titled by the line).
  calendar_text?: string;
};

export default async function(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  if (req.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
  }

  const configuredToken = requiredEnv("IPHONE_SYNC_TOKEN");
  const receivedToken = req.headers.get("x-iphone-sync-token");
  if (!receivedToken || receivedToken !== configuredToken) {
    return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
  }

  let payload: SyncPayload;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON body" }, 400);
  }

  // Diagnostic: log which keys arrived (names/sizes only, never values), so a
  // misassembled Shortcut payload can be spotted from the function logs.
  try {
    const keys = payload && typeof payload === "object" ? Object.keys(payload) : [];
    console.log(`iphone-sync received keys=[${keys.join(",")}]` +
      ` health=${payload?.health ? Object.keys(payload.health).length + "keys" : "none"}` +
      ` chores_text=${typeof payload?.chores_text === "string" ? payload.chores_text.length + "ch" : "none"}` +
      ` groceries_text=${typeof payload?.groceries_text === "string" ? payload.groceries_text.length + "ch" : "none"}` +
      ` calendar_text=${typeof payload?.calendar_text === "string" ? payload.calendar_text.length + "ch" : "none"}` +
      ` reminders=${payload?.reminders ? "yes" : "none"} calendar_events=${Array.isArray(payload?.calendar_events) ? payload.calendar_events.length : "none"}`);
  } catch (_e) { /* logging must never break the sync */ }

  const timezone = cleanText(payload.timezone || DEFAULT_TIMEZONE, "timezone", 80);

  try {
    const admin = createAdminClient({
      baseUrl: requiredEnv("INSFORGE_BASE_URL"),
      apiKey: requiredEnv("INSFORGE_API_KEY")
    });

    // Accept the simple text form and normalise it into the structured form,
    // so the Apple Shortcut never has to build dictionary arrays.
    const chores = payload.reminders?.chores ?? (typeof payload.chores_text === "string" ? linesToReminders(payload.chores_text) : undefined);
    const groceries = payload.reminders?.groceries ?? (typeof payload.groceries_text === "string" ? linesToReminders(payload.groceries_text) : undefined);
    const calendarEvents = payload.calendar_events ?? (typeof payload.calendar_text === "string" ? linesToEvents(payload.calendar_text) : undefined);
    const calendarWindow = payload.calendar_window ?? (typeof payload.calendar_text === "string" ? todayWindow(timezone) : undefined);

    const result = {
      ok: true as const,
      health: await syncHealth(admin, payload.health, timezone),
      calendar: await syncCalendar(admin, calendarEvents, calendarWindow, timezone),
      reminders: {
        chores: await syncReminderList(admin, "todo", chores),
        groceries: await syncReminderList(admin, "grocery", groceries)
      }
    };
    return jsonResponse(result);
  } catch (error) {
    return jsonResponse({ ok: false, error: errorMessage(error) }, 400);
  }
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

async function syncHealth(admin: any, health: HealthInput | undefined, timezone: string) {
  if (!health || typeof health !== "object") return { updated: false };
  const today = localDate(new Date().toISOString(), timezone);
  let date: string;
  try {
    date = cleanDate(health.date ?? today);
  } catch {
    date = today; // unparseable client date: assume "today's totals"
  }
  // A future date is never right for daily totals (mis-set Format Date in the
  // Shortcut); clamp to the current Sydney day so the dashboard can find it.
  if (date > today) date = today;

  const row = {
    date,
    timezone,
    source: HEALTH_SOURCE,
    steps: cleanInt(health.steps ?? 0, "steps"),
    dietary_energy_kcal: cleanNum(health.dietary_energy_kcal ?? 0, "dietary_energy_kcal"),
    active_energy_kcal: cleanNum(health.active_energy_kcal ?? 0, "active_energy_kcal"),
    resting_energy_kcal: cleanNum(health.resting_energy_kcal ?? 0, "resting_energy_kcal"),
    protein_g: cleanNum(health.protein_g ?? 0, "protein_g"),
    carbs_g: cleanNum(health.carbs_g ?? 0, "carbs_g"),
    fat_g: cleanNum(health.fat_g ?? 0, "fat_g"),
    synced_at: new Date().toISOString()
  };

  const { data: existingRows, error: selectError } = await admin.database
    .from("health_daily_summaries")
    .select("id,dietary_energy_kcal,active_energy_kcal,resting_energy_kcal,protein_g,carbs_g,fat_g")
    .eq("date", date)
    .eq("source", HEALTH_SOURCE)
    .limit(1);
  if (selectError) throw selectError;

  const existing = Array.isArray(existingRows) ? existingRows[0] : undefined;
  if (existing?.id) {
    // Never overwrite a real prior value with an incoming 0 (partial sync safety).
    const merged = {
      ...row,
      dietary_energy_kcal: preserve(row.dietary_energy_kcal, existing.dietary_energy_kcal),
      active_energy_kcal: preserve(row.active_energy_kcal, existing.active_energy_kcal),
      resting_energy_kcal: preserve(row.resting_energy_kcal, existing.resting_energy_kcal),
      protein_g: preserve(row.protein_g, existing.protein_g),
      carbs_g: preserve(row.carbs_g, existing.carbs_g),
      fat_g: preserve(row.fat_g, existing.fat_g)
    };
    const { error } = await admin.database
      .from("health_daily_summaries")
      .update(merged)
      .eq("id", existing.id);
    if (error) throw error;
  } else {
    const { error } = await admin.database.from("health_daily_summaries").insert([row]);
    if (error) throw error;
  }

  return { updated: true, date };
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------

async function syncCalendar(
  admin: any,
  events: CalendarEventInput[] | undefined,
  window: SyncPayload["calendar_window"],
  timezone: string
) {
  if (!Array.isArray(events)) return { updated: false, count: 0 };
  if (events.length > MAX_CALENDAR_EVENTS) {
    throw new Error(`A sync request can include at most ${MAX_CALENDAR_EVENTS} calendar events.`);
  }

  // Dedupe the incoming batch by external_id (last one wins).
  const byExternalId = new Map<string, any>();
  for (const event of events) {
    const externalId = cleanText(String(event.external_id ?? ""), "calendar external_id", 200);
    const title = cleanText(String(event.title ?? ""), "calendar title", MAX_TEXT_LEN);
    const startAt = cleanIso(event.start_at, "calendar start_at");
    const allDay = Boolean(event.all_day);
    const localStartDate = localDate(startAt, timezone);
    byExternalId.set(externalId, {
      source: CALENDAR_SOURCE,
      external_id: externalId,
      title,
      start_at: startAt,
      end_at: event.end_at ? cleanIso(event.end_at, "calendar end_at") : null,
      all_day: allDay,
      calendar_name: event.calendar_name ? cleanText(String(event.calendar_name), "calendar_name", 120) : null,
      local_date: localStartDate,
      start_minute: allDay ? -1 : localMinute(startAt, timezone),
      timezone,
      synced_at: new Date().toISOString()
    });
  }
  const rows = Array.from(byExternalId.values());

  const start = window?.start && /^\d{4}-\d{2}-\d{2}$/.test(window.start) ? window.start : null;
  const end = window?.end && /^\d{4}-\d{2}-\d{2}$/.test(window.end) ? window.end : null;

  if (start && end) {
    // Replace-in-window: clean removal of moved/deleted events + empty days.
    const { error: delError } = await admin.database
      .from("calendar_events")
      .delete()
      .eq("source", CALENDAR_SOURCE)
      .gte("local_date", start)
      .lte("local_date", end);
    if (delError) throw delError;
    if (rows.length > 0) {
      const { error: insError } = await admin.database.from("calendar_events").insert(rows);
      if (insError) throw insError;
    }
    return { updated: true, count: rows.length, mode: "window", window: { start, end } };
  }

  // No window: upsert each event by (source, external_id).
  for (const row of rows) {
    const { data: existingRows, error: selectError } = await admin.database
      .from("calendar_events")
      .select("id")
      .eq("source", CALENDAR_SOURCE)
      .eq("external_id", row.external_id)
      .limit(1);
    if (selectError) throw selectError;
    const existing = Array.isArray(existingRows) ? existingRows[0] : undefined;
    if (existing?.id) {
      const { error } = await admin.database.from("calendar_events").update(row).eq("id", existing.id);
      if (error) throw error;
    } else {
      const { error } = await admin.database.from("calendar_events").insert([row]);
      if (error) throw error;
    }
  }
  return { updated: true, count: rows.length, mode: "upsert" };
}

// ---------------------------------------------------------------------------
// Reminders  (one-way: Apple Reminders -> dashboard)
// ---------------------------------------------------------------------------

async function syncReminderList(admin: any, listKey: "todo" | "grocery", reminders: ReminderInput[] | undefined) {
  if (!Array.isArray(reminders)) return { updated: false, count: 0 };
  if (reminders.length > MAX_REMINDERS_PER_LIST) {
    throw new Error(`A reminder list can include at most ${MAX_REMINDERS_PER_LIST} items.`);
  }

  // Dedupe incoming by external_id.
  const byExternalId = new Map<string, { external_id: string; text: string; done: boolean; external_updated_at: string | null }>();
  for (const reminder of reminders) {
    const externalId = cleanText(String(reminder.external_id ?? ""), "reminder external_id", 200);
    const text = cleanText(String(reminder.text ?? ""), "reminder text", MAX_TEXT_LEN);
    byExternalId.set(externalId, {
      external_id: externalId,
      text,
      done: Boolean(reminder.completed),
      external_updated_at: reminder.updated_at ? cleanIso(reminder.updated_at, "reminder updated_at") : null
    });
  }
  const incoming = Array.from(byExternalId.values());
  const incomingIds = new Set(incoming.map((r) => r.external_id));

  // Existing reminder-sourced rows for this list.
  const { data: existingRows, error: selectError } = await admin.database
    .from("planner_items")
    .select("id,external_id,text,done")
    .eq("source", REMINDER_SOURCE)
    .eq("list_key", listKey);
  if (selectError) throw selectError;

  const existingByExternalId = new Map<string, { id: string; text: string; done: boolean }>();
  for (const row of (Array.isArray(existingRows) ? existingRows : [])) {
    if (row.external_id) existingByExternalId.set(String(row.external_id), { id: String(row.id), text: String(row.text), done: Boolean(row.done) });
  }

  let inserted = 0;
  let changed = 0;
  for (const reminder of incoming) {
    const existing = existingByExternalId.get(reminder.external_id);
    if (existing) {
      if (existing.text !== reminder.text || existing.done !== reminder.done) {
        const { error } = await admin.database
          .from("planner_items")
          .update({
            text: reminder.text,
            done: reminder.done,
            external_updated_at: reminder.external_updated_at
          })
          .eq("id", existing.id);
        if (error) throw error;
        changed += 1;
      }
    } else {
      const { error } = await admin.database.from("planner_items").insert([{
        list_key: listKey,
        text: reminder.text,
        done: reminder.done,
        source: REMINDER_SOURCE,
        external_id: reminder.external_id,
        external_updated_at: reminder.external_updated_at
      }]);
      if (error) throw error;
      inserted += 1;
    }
  }

  // Prune reminder-sourced rows Apple no longer sent (deleted/completed-away).
  // Only ever touches apple_reminders rows — Telegram/manual items are safe.
  let pruned = 0;
  for (const [externalId, row] of existingByExternalId) {
    if (!incomingIds.has(externalId)) {
      const { error } = await admin.database.from("planner_items").delete().eq("id", row.id);
      if (error) throw error;
      pruned += 1;
    }
  }

  return { updated: true, count: incoming.length, inserted, changed, pruned };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function preserve(incoming: number, existing: number | string): number {
  const existingNumber = Number(existing ?? 0);
  if (incoming === 0 && Number.isFinite(existingNumber) && existingNumber > 0) return existingNumber;
  return incoming;
}

// "Milk\nEggs\nBread" -> reminder items. Identity is derived from the text so
// re-sending the same list does not create duplicates, and dropped lines are
// pruned by syncReminderList.
function linesToReminders(text: string): ReminderInput[] {
  const seen = new Set<string>();
  const items: ReminderInput[] = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const name = raw.replace(/\s+/g, " ").trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ external_id: `txt:${key}`, text: name, completed: false });
    if (items.length >= MAX_REMINDERS_PER_LIST) break;
  }
  return items;
}

// "2026-07-14T10:00:00+10:00|COMP lecture" per line -> calendar events.
function linesToEvents(text: string): CalendarEventInput[] {
  const events: CalendarEventInput[] = [];
  const lines = String(text).split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const bar = line.indexOf("|");
    const startRaw = bar >= 0 ? line.slice(0, bar).trim() : "";
    const title = (bar >= 0 ? line.slice(bar + 1) : line).replace(/\s+/g, " ").trim();
    if (!title) continue;
    const parsed = startRaw ? new Date(startRaw) : null;
    const hasStart = parsed !== null && !Number.isNaN(parsed.getTime());
    events.push({
      external_id: `line:${i}:${title}`.slice(0, 200),
      title,
      start_at: hasStart ? parsed!.toISOString() : new Date().toISOString(),
      all_day: !hasStart,
      calendar_name: null
    });
    if (events.length >= MAX_CALENDAR_EVENTS) break;
  }
  return events;
}

function todayWindow(timezone: string): { start: string; end: string } {
  const today = localDate(new Date().toISOString(), timezone);
  return { start: today, end: today };
}

function localDate(iso: string, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date(iso));
  const byType = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${byType.year}-${byType.month}-${byType.day}`;
}

function localMinute(iso: string, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(new Date(iso));
  const byType = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = Number(byType.hour === "24" ? "0" : byType.hour);
  const minute = Number(byType.minute);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return -1;
  return Math.max(0, Math.min(1439, hour * 60 + minute));
}

function cleanText(value: string, field: string, maxLen: number): string {
  const trimmed = String(value).replace(/\s+/g, " ").trim();
  if (!trimmed) throw new Error(`Missing ${field}.`);
  return trimmed.slice(0, maxLen);
}

function cleanDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) throw new Error("Invalid date.");
  return value;
}

function cleanIso(value: unknown, field: string): string {
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid ${field}.`);
  return date.toISOString();
}

function cleanInt(value: number, field: string): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) throw new Error(`Invalid ${field}.`);
  return Math.round(numeric);
}

function cleanNum(value: number, field: string): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) throw new Error(`Invalid ${field}.`);
  return Math.round(numeric * 100) / 100;
}

function corsHeaders(): HeadersInit {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Iphone-Sync-Token"
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(), "Content-Type": "application/json; charset=utf-8" }
  });
}

function requiredEnv(key: string): string {
  const value = Deno.env.get(key);
  if (!value) throw new Error(`Missing ${key}`);
  return value;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
