import { createAdminClient } from "npm:@insforge/sdk";

type ListKey = "grocery" | "todo";

type PlannerItem = {
  id: string;
  list_key: ListKey;
  text: string;
  done: boolean;
  created_at: string;
  updated_at: string;
};

type HealthSummary = {
  date: string;
  steps: number;
  dietary_energy_kcal: string | number;
  active_energy_kcal: string | number;
  resting_energy_kcal: string | number;
  protein_g: string | number;
  carbs_g: string | number;
  fat_g: string | number;
  synced_at: string;
  updated_at: string;
};

type CalendarEventRow = {
  external_id: string;
  title: string;
  start_at: string;
  end_at: string | null;
  all_day: boolean;
  calendar_name: string | null;
  local_date: string;
  start_minute: number;
};

type HealthTarget = {
  metric: "steps" | "calories";
  label: string;
  target_value: string | number;
  unit: string;
  updated_at: string;
};

type RecipeRow = {
  id: string;
  title: string;
  photo_url: string | null;
  photo_key: string | null;
  total_calories: string | number;
  carbs_g: string | number;
  fat_g: string | number;
  protein_g: string | number;
  rating: string | number;
  instructions: string;
  created_at: string;
  updated_at: string;
};

type RecipeIngredientRow = {
  recipe_id: string;
  name: string;
  amount: string;
  calories: string | number | null;
  sort_order: number;
};

type MealPlanEntryRow = {
  date: string;
  recipe_id: string;
  sort_order: number;
  updated_at: string;
};

type RecipePayload = {
  id: string;
  title: string;
  photo_url: string | null;
  photo_key: string | null;
  total_calories: number;
  carbs_g: number;
  fat_g: number;
  protein_g: number;
  rating: number;
  instructions: string;
  ingredients: Array<{
    name: string;
    amount: string;
    calories: number | null;
    sort_order: number;
  }>;
};

type DashboardPayload = {
  ok: true;
  generated_at: string;
  version: string;
  health: {
    date: string | null;
    steps: number;
    calories: number;
    calories_in: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    active_energy_kcal: number;
    resting_energy_kcal: number;
    total_energy_out_kcal: number;
    net_energy_kcal: number;
    steps_target: number;
    calories_target: number;
    steps_unit: string;
    calories_unit: string;
    synced_at: string | null;
  };
  calendar: {
    date: string;
    events: Array<{
      external_id: string;
      title: string;
      time: string;
      start_minute: number;
      all_day: boolean;
      start_at: string;
      end_at: string | null;
      calendar_name: string | null;
    }>;
  };
  weather: {
    has_data: boolean;
    temp_c: number;
    feels_like_c: number;
    condition: string;
    icon: string;
    is_day: boolean;
  };
  lists: Array<{
    key: ListKey;
    title: string;
    items: Array<{
      id: string;
      text: string;
      done: boolean;
      updated_at: string;
    }>;
  }>;
  meal_plan: RecipePayload[];
  recipes: RecipePayload[];
};

const LIST_TITLES: Record<ListKey, string> = {
  todo: "Chores",
  grocery: "Grocery"
};
const COMPLETED_ITEM_HIDE_AFTER_MS = 24 * 60 * 60 * 1000;

export default async function(req: Request): Promise<Response> {
  const requestStarted = timeMs();
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }

  if (req.method !== "GET") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
  }

  if (!isAuthorizedDashboardRead(req)) {
    return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
  }

  try {
    const requestedDate = dashboardRequestedDate(req);
    const payload = await loadDashboardPayload(requestedDate);
    return jsonResponse(payload);
  } catch (error) {
    return jsonResponse({ ok: false, error: errorMessage(error) }, 500);
  } finally {
    logTiming("kindle-dashboard-data", { total_ms: elapsedMs(requestStarted) });
  }
}

async function loadDashboardPayload(today = dashboardLocalDate()): Promise<DashboardPayload> {
  const admin = createAdminClient({
    baseUrl: requiredEnv("INSFORGE_BASE_URL"),
    apiKey: requiredEnv("INSFORGE_API_KEY")
  });

  const baseStarted = timeMs();
  const [
    itemsResult,
    healthResult,
    calendarResult,
    mealPlanResult,
    targetsResult,
    recipesResult
  ] = await Promise.all([
    admin.database
      .from("planner_items")
      .select("id,list_key,text,done,created_at,updated_at")
      .in("list_key", ["todo", "grocery"])
      .order("created_at", { ascending: false }),
    admin.database
      .from("health_daily_summaries")
      .select("date,steps,dietary_energy_kcal,active_energy_kcal,resting_energy_kcal,protein_g,carbs_g,fat_g,synced_at,updated_at")
      .eq("source", "apple_health_ios")
      .eq("date", today)
      .limit(1),
    admin.database
      .from("calendar_events")
      .select("external_id,title,start_at,end_at,all_day,calendar_name,local_date,start_minute")
      .eq("local_date", today)
      .order("start_minute", { ascending: true })
      .order("start_at", { ascending: true })
      .limit(20),
    admin.database
      .from("meal_plan_entries")
      .select("date,recipe_id,sort_order,updated_at")
      .eq("date", today)
      .order("sort_order", { ascending: true }),
    admin.database
      .from("health_targets")
      .select("metric,label,target_value,unit,updated_at")
      .order("metric", { ascending: true }),
    admin.database
      .from("recipes")
      .select("id,title,photo_url,photo_key,total_calories,carbs_g,fat_g,protein_g,rating,instructions,created_at,updated_at")
      .order("title", { ascending: true })
  ]);
  const baseQueryMs = elapsedMs(baseStarted);

  const { data: items, error: itemsError } = itemsResult;
  if (itemsError) throw itemsError;

  const { data: healthRows, error: healthError } = healthResult;
  if (healthError) throw healthError;

  const { data: calendarRows, error: calendarError } = calendarResult;
  if (calendarError) throw calendarError;

  const { data: mealPlanRows, error: mealPlanError } = mealPlanResult;
  if (mealPlanError) throw mealPlanError;

  const { data: targets, error: targetsError } = targetsResult;
  if (targetsError) throw targetsError;

  const { data: recipes, error: recipesError } = recipesResult;
  if (recipesError) throw recipesError;

  const recipeRows = recipes as RecipeRow[];
  const recipeIds = recipeRows.map((recipe) => recipe.id);
  let ingredientRows: RecipeIngredientRow[] = [];
  const ingredientsStarted = timeMs();

  if (recipeIds.length > 0) {
    const { data: recipeIngredients, error: ingredientsError } = await admin.database
      .from("recipe_ingredients")
      .select("recipe_id,name,amount,calories,sort_order")
      .in("recipe_id", recipeIds)
      .order("sort_order", { ascending: true });

    if (ingredientsError) throw ingredientsError;
    ingredientRows = recipeIngredients as RecipeIngredientRow[];
  }
  const ingredientsQueryMs = elapsedMs(ingredientsStarted);

  const buildStarted = timeMs();
  const staleCompletedCutoff = Date.now() - COMPLETED_ITEM_HIDE_AFTER_MS;
  const plannerItems = (items as PlannerItem[]).filter((item) => shouldShowPlannerItem(item, staleCompletedCutoff));
  const health = firstRow<HealthSummary>(healthRows);
  const calendarEvents = (calendarRows as CalendarEventRow[]) ?? [];
  const healthTargets = targets as HealthTarget[];
  const mealPlanEntries = mealPlanRows as MealPlanEntryRow[];
  const stepsTarget = metricTarget(healthTargets, "steps", 10000, "steps");
  const caloriesTarget = metricTarget(healthTargets, "calories", 2000, "kcal");
  const ingredientsByRecipeId = groupIngredientsByRecipeId(ingredientRows);
  const recipePayloads = recipeRows.map((recipe) => recipePayload(recipe, ingredientsByRecipeId));
  const recipesById = new Map(recipePayloads.map((recipe) => [recipe.id, recipe]));

  const caloriesIn = Math.round(Math.max(0, Number(health?.dietary_energy_kcal ?? 0)));
  const activeEnergy = Math.round(Math.max(0, Number(health?.active_energy_kcal ?? 0)));
  const restingEnergy = Math.round(Math.max(0, Number(health?.resting_energy_kcal ?? 0)));
  const totalEnergyOut = activeEnergy + restingEnergy;
  const netEnergy = caloriesIn - totalEnergyOut;

  const weather = await loadWeather(admin);

  const payloadWithoutVersion = {
    ok: true as const,
    generated_at: `${today}T00:00:00${localOffset(dashboardTimezone(), today)}`,
    health: {
      date: health?.date ?? null,
      steps: Math.max(0, Number(health?.steps ?? 0)),
      calories: caloriesIn,
      calories_in: caloriesIn,
      protein_g: Math.round(Math.max(0, Number(health?.protein_g ?? 0))),
      carbs_g: Math.round(Math.max(0, Number(health?.carbs_g ?? 0))),
      fat_g: Math.round(Math.max(0, Number(health?.fat_g ?? 0))),
      active_energy_kcal: activeEnergy,
      resting_energy_kcal: restingEnergy,
      total_energy_out_kcal: totalEnergyOut,
      net_energy_kcal: netEnergy,
      steps_target: Math.max(0, Number(stepsTarget.target_value)),
      calories_target: Math.max(0, Number(caloriesTarget.target_value)),
      steps_unit: stepsTarget.unit,
      calories_unit: caloriesTarget.unit,
      synced_at: health?.synced_at ?? null
    },
    calendar: {
      date: today,
      events: calendarEvents.map((event) => ({
        external_id: event.external_id,
        title: event.title,
        time: eventTimeLabel(event.all_day, event.start_minute),
        start_minute: Number.isFinite(Number(event.start_minute)) ? Number(event.start_minute) : -1,
        all_day: Boolean(event.all_day),
        start_at: event.start_at,
        end_at: event.end_at,
        calendar_name: event.calendar_name
      }))
    },
    weather,
    lists: (["todo", "grocery"] as const).map((key) => ({
      key,
      title: LIST_TITLES[key],
      items: plannerItems
        .filter((item) => item.list_key === key)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((item) => ({
          id: item.id,
          text: item.text,
          done: item.done,
          updated_at: item.updated_at
        }))
    })),
    meal_plan: mealPlanEntries
      .map((entry) => recipesById.get(entry.recipe_id))
      .filter((recipe): recipe is RecipePayload => Boolean(recipe)),
    recipes: recipePayloads
  };

  const payload = {
    ...payloadWithoutVersion,
    version: hashText(JSON.stringify({
      health: payloadWithoutVersion.health,
      calendar: payloadWithoutVersion.calendar,
      weather: weatherSignature(payloadWithoutVersion.weather),
      lists: payloadWithoutVersion.lists,
      meal_plan: payloadWithoutVersion.meal_plan,
      recipes: payloadWithoutVersion.recipes
    }))
  };
  logTiming("kindle-dashboard-data", {
    base_query_ms: baseQueryMs,
    ingredients_query_ms: ingredientsQueryMs,
    payload_build_ms: elapsedMs(buildStarted),
    recipe_count: recipeRows.length,
    ingredient_count: ingredientRows.length
  });
  return payload;
}

function groupIngredientsByRecipeId(ingredientRows: RecipeIngredientRow[]): Map<string, RecipeIngredientRow[]> {
  const ingredientsByRecipeId = new Map<string, RecipeIngredientRow[]>();
  for (const ingredient of ingredientRows) {
    const existing = ingredientsByRecipeId.get(ingredient.recipe_id);
    if (existing) existing.push(ingredient);
    else ingredientsByRecipeId.set(ingredient.recipe_id, [ingredient]);
  }
  return ingredientsByRecipeId;
}

function recipePayload(recipe: RecipeRow, ingredientsByRecipeId: Map<string, RecipeIngredientRow[]>): RecipePayload {
  const ingredients = ingredientsByRecipeId.get(recipe.id) ?? [];
  return {
    id: recipe.id,
    title: recipe.title,
    photo_url: recipe.photo_url,
    photo_key: recipe.photo_key,
    total_calories: Math.max(0, Number(recipe.total_calories ?? 0)),
    carbs_g: Math.max(0, Number(recipe.carbs_g ?? 0)),
    fat_g: Math.max(0, Number(recipe.fat_g ?? 0)),
    protein_g: Math.max(0, Number(recipe.protein_g ?? 0)),
    rating: clampRating(recipe.rating),
    instructions: recipe.instructions,
    ingredients: [...ingredients]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((ingredient) => ({
        name: ingredient.name,
        amount: ingredient.amount,
        calories: ingredient.calories == null ? null : Math.max(0, Number(ingredient.calories)),
        sort_order: ingredient.sort_order
      }))
  };
}

function clampRating(value: string | number): number {
  const rating = Number(value ?? 0);
  if (!Number.isFinite(rating)) return 0;
  return Math.max(0, Math.min(5, Math.round(rating * 10) / 10));
}

type WeatherPayload = DashboardPayload["weather"];

const WEATHER_REFRESH_MS = 15 * 60 * 1000;

// Read the cached weather row; if missing or stale, refresh from Open-Meteo
// (free, no API key). Never throws — weather must never break the dashboard.
async function loadWeather(admin: any): Promise<WeatherPayload> {
  const empty: WeatherPayload = {
    has_data: false, temp_c: 0, feels_like_c: 0, condition: "NO DATA", icon: "none", is_day: true
  };
  try {
    const { data: rows } = await admin.database
      .from("weather_current")
      .select("temp_c,feels_like_c,weather_code,is_day,condition,fetched_at")
      .eq("id", 1)
      .limit(1);
    let row = Array.isArray(rows) ? rows[0] : undefined;

    const fetchedMs = row?.fetched_at ? Date.parse(row.fetched_at) : 0;
    const stale = !row || !Number.isFinite(fetchedMs) || (Date.now() - fetchedMs) > WEATHER_REFRESH_MS;
    if (stale) {
      const fresh = await fetchOpenMeteo();
      if (fresh) {
        const patch = { ...fresh, fetched_at: new Date().toISOString() };
        if (row) await admin.database.from("weather_current").update(patch).eq("id", 1);
        else await admin.database.from("weather_current").insert([{ id: 1, ...patch }]);
        row = { ...(row ?? {}), ...patch };
      }
    }
    if (!row) return empty;
    const code = Number(row.weather_code ?? 0);
    const isDay = Boolean(row.is_day);
    return {
      has_data: true,
      temp_c: Math.round(Number(row.temp_c ?? 0)),
      feels_like_c: Math.round(Number(row.feels_like_c ?? 0)),
      condition: String(row.condition ?? weatherConditionText(code)),
      icon: weatherIcon(code, isDay),
      is_day: isDay
    };
  } catch (_error) {
    return empty;
  }
}

async function fetchOpenMeteo(): Promise<{ temp_c: number; feels_like_c: number; weather_code: number; is_day: boolean; condition: string } | null> {
  const lat = Deno.env.get("WEATHER_LAT") || "-33.8688";
  const lon = Deno.env.get("WEATHER_LON") || "151.2093";
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,apparent_temperature,is_day,weather_code&timezone=${encodeURIComponent(dashboardTimezone())}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const json = await res.json();
    const current = json?.current;
    if (!current) return null;
    const code = Number(current.weather_code ?? 0);
    return {
      temp_c: Math.round((Number(current.temperature_2m ?? 0)) * 10) / 10,
      feels_like_c: Math.round((Number(current.apparent_temperature ?? 0)) * 10) / 10,
      weather_code: code,
      is_day: Number(current.is_day ?? 1) === 1,
      condition: weatherConditionText(code)
    };
  } catch (_error) {
    return null;
  }
}

// Map WMO weather codes to a simple icon key the renderer knows how to draw.
function weatherIcon(code: number, isDay: boolean): string {
  if (code === 0) return isDay ? "sun" : "moon";
  if (code >= 1 && code <= 2) return isDay ? "partly_day" : "partly_night";
  if (code === 3) return "cloud";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 67) return "rain";
  if (code >= 71 && code <= 77) return "snow";
  if (code >= 80 && code <= 82) return "rain";
  if (code >= 85 && code <= 86) return "snow";
  if (code >= 95) return "storm";
  return "cloud";
}

function weatherConditionText(code: number): string {
  if (code === 0) return "CLEAR";
  if (code >= 1 && code <= 2) return "PARTLY CLOUDY";
  if (code === 3) return "OVERCAST";
  if (code === 45 || code === 48) return "FOG";
  if (code >= 51 && code <= 57) return "DRIZZLE";
  if (code >= 61 && code <= 67) return "RAIN";
  if (code >= 71 && code <= 77) return "SNOW";
  if (code >= 80 && code <= 82) return "SHOWERS";
  if (code >= 85 && code <= 86) return "SNOW SHOWERS";
  if (code >= 95) return "THUNDERSTORM";
  return "CLOUDY";
}

function weatherSignature(weather: WeatherPayload): string {
  return `${weather.has_data ? 1 : 0}:${weather.icon}:${weather.temp_c}:${weather.feels_like_c}`;
}

function dashboardTimezone(): string {
  return Deno.env.get("DASHBOARD_TIMEZONE") || "Australia/Sydney";
}

function dashboardLocalDate(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: dashboardTimezone(),
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${byType.year}-${byType.month}-${byType.day}`;
}

// Real UTC offset (e.g. "+11:00" AEDT / "+10:00" AEST) for the given local
// date in the given IANA zone. Computed, never hardcoded, so daylight-saving
// transitions are always correct.
function localOffset(timezone: string, localDate: string): string {
  const [year, month, day] = localDate.split("-").map(Number);
  // Noon avoids the DST-transition edge where midnight can be ambiguous.
  const utcNoon = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).formatToParts(utcNoon);
  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const asUtc = Date.UTC(
    Number(byType.year),
    Number(byType.month) - 1,
    Number(byType.day),
    Number(byType.hour === "24" ? "0" : byType.hour),
    Number(byType.minute),
    Number(byType.second)
  );
  const offsetMinutes = Math.round((asUtc - utcNoon.getTime()) / 60000);
  const sign = offsetMinutes < 0 ? "-" : "+";
  const abs = Math.abs(offsetMinutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, "0");
  const mm = String(abs % 60).padStart(2, "0");
  return `${sign}${hh}:${mm}`;
}

// "10:00", "16:30", or "ALL DAY" for the Kindle agenda line.
function eventTimeLabel(allDay: boolean, startMinute: number): string {
  if (allDay || !Number.isFinite(Number(startMinute)) || Number(startMinute) < 0) {
    return "ALL DAY";
  }
  const minute = Math.max(0, Math.min(1439, Math.round(Number(startMinute))));
  const hh = String(Math.floor(minute / 60)).padStart(2, "0");
  const mm = String(minute % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

function dashboardRequestedDate(req: Request): string {
  const url = new URL(req.url);
  const explicitDate = url.searchParams.get("date");
  if (explicitDate && /^\d{4}-\d{2}-\d{2}$/.test(explicitDate)) {
    return explicitDate;
  }

  const offset = Number(url.searchParams.get("offset") ?? 0);
  if (!Number.isFinite(offset) || !Number.isInteger(offset) || offset === 0) {
    return dashboardLocalDate();
  }

  return addLocalDays(dashboardLocalDate(), Math.max(-365, Math.min(365, offset)));
}

function addLocalDays(date: string, offset: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(Date.UTC(year, month - 1, day + offset));
  const y = value.getUTCFullYear();
  const m = String(value.getUTCMonth() + 1).padStart(2, "0");
  const d = String(value.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function metricTarget(
  targets: HealthTarget[],
  metric: HealthTarget["metric"],
  fallbackValue: number,
  fallbackUnit: string
): HealthTarget {
  return targets.find((target) => target.metric === metric) ?? {
    metric,
    label: metric,
    target_value: fallbackValue,
    unit: fallbackUnit,
    updated_at: ""
  };
}

function firstRow<T>(rows: unknown): T | null {
  return Array.isArray(rows) && rows.length > 0 ? rows[0] as T : null;
}

function shouldShowPlannerItem(item: PlannerItem, staleCompletedCutoff: number): boolean {
  if (!item.done) return true;
  const updatedAt = Date.parse(item.updated_at);
  if (!Number.isFinite(updatedAt)) return true;
  return updatedAt > staleCompletedCutoff;
}

function corsHeaders(): HeadersInit {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Dashboard-Read-Token, Authorization"
  };
}

function isAuthorizedDashboardRead(req: Request): boolean {
  const configuredToken = requiredEnv("DASHBOARD_READ_TOKEN");
  const receivedToken =
    req.headers.get("x-dashboard-read-token") ||
    bearerToken(req.headers.get("authorization")) ||
    new URL(req.url).searchParams.get("read_token");
  return Boolean(receivedToken) && receivedToken === configuredToken;
}

function bearerToken(header: string | null): string {
  const match = /^Bearer\s+(.+)$/i.exec(header || "");
  return match?.[1]?.trim() || "";
}

function requiredEnv(key: string): string {
  const value = Deno.env.get(key);
  if (!value) throw new Error(`Missing ${key}`);
  return value;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function timeMs(): number {
  return performance.now();
}

function elapsedMs(started: number): number {
  return Math.round(performance.now() - started);
}

function logTiming(label: string, timing: Record<string, number>): void {
  console.log(`${label} timing ${JSON.stringify(timing)}`);
}

function hashText(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
