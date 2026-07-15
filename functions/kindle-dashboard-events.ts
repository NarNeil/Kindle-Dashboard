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
  synced_at: string;
  updated_at: string;
};

type HealthTarget = {
  metric: "steps" | "calories";
  label: string;
  target_value: string | number;
  unit: string;
  updated_at: string;
};

type CalendarEvent = {
  external_id: string;
  title: string;
  start_at: string;
  all_day: boolean;
  start_minute: number;
  updated_at?: string;
};

type MealPlanEntry = {
  date: string;
  recipe_id: string;
  sort_order: number;
  updated_at: string;
};

type RecipeVersion = {
  id: string;
  rating: string | number;
  updated_at: string;
};

type WeatherRow = {
  temp_c: string | number;
  feels_like_c: string | number;
  weather_code: number;
  is_day: boolean;
  fetched_at: string;
};

type DashboardData = {
  items: PlannerItem[];
  health: HealthSummary | null;
  targets: HealthTarget[];
  calendar: CalendarEvent[];
  weather: WeatherRow | null;
  mealPlan: MealPlanEntry[];
  recipes: RecipeVersion[];
};

export default function(req: Request): Response {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }

  if (req.method !== "GET") {
    return new Response("Method not allowed", {
      status: 405,
      headers: { ...corsHeaders(), "Content-Type": "text/plain; charset=utf-8" }
    });
  }

  if (!isAuthorizedDashboardRead(req)) {
    return new Response(JSON.stringify({ ok: false, error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders(), "Content-Type": "application/json; charset=utf-8" }
    });
  }

  const encoder = new TextEncoder();
  let lastVersion = "";
  let intervalId: ReturnType<typeof setInterval> | undefined;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  const stream = new ReadableStream({
    start(controller) {
      async function pushIfChanged(force = false) {
        if (closed) return;
        try {
          const data = await loadDashboardData();
          if (closed) return;
          const version = getDashboardVersion(data);
          if (!force && version === lastVersion) {
            controller.enqueue(encoder.encode(`: heartbeat ${new Date().toISOString()}\n\n`));
            return;
          }

          lastVersion = version;
          controller.enqueue(encoder.encode(`event: planner\n`));
          controller.enqueue(encoder.encode(`data: ${version}\n\n`));
        } catch (error) {
          controller.enqueue(encoder.encode(`event: planner-error\n`));
          controller.enqueue(encoder.encode(`data: ${errorMessage(error)}\n\n`));
        }
      }

      controller.enqueue(encoder.encode(`: connected ${new Date().toISOString()}\n\n`));
      void pushIfChanged(true);
      intervalId = setInterval(() => void pushIfChanged(), 2000);
      timeoutId = setTimeout(() => {
        closed = true;
        if (intervalId) clearInterval(intervalId);
        controller.close();
      }, 55000);
    },
    cancel() {
      closed = true;
      if (intervalId) clearInterval(intervalId);
      if (timeoutId) clearTimeout(timeoutId);
    }
  });

  return new Response(stream, {
    status: 200,
    headers: {
      ...corsHeaders(),
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no"
    }
  });
}

async function loadDashboardData(): Promise<DashboardData> {
  const started = timeMs();
  const admin = createAdminClient({
    baseUrl: requiredEnv("INSFORGE_BASE_URL"),
    apiKey: requiredEnv("INSFORGE_API_KEY")
  });
  const today = dashboardLocalDate();

  const baseStarted = timeMs();
  const [
    itemsResult,
    healthResult,
    calendarResult,
    weatherResult,
    targetsResult,
    mealPlanResult,
    recipesResult
  ] = await Promise.all([
    admin.database
      .from("planner_items")
      .select("id,list_key,text,done,created_at,updated_at")
      .in("list_key", ["todo", "grocery"])
      .order("created_at", { ascending: false }),
    admin.database
      .from("health_daily_summaries")
      .select("date,steps,dietary_energy_kcal,active_energy_kcal,resting_energy_kcal,synced_at,updated_at")
      .eq("source", "apple_health_ios")
      .eq("date", today)
      .limit(1),
    admin.database
      .from("calendar_events")
      .select("external_id,title,start_at,all_day,start_minute,updated_at")
      .eq("local_date", today)
      .order("start_minute", { ascending: true })
      .limit(20),
    admin.database
      .from("weather_current")
      .select("temp_c,feels_like_c,weather_code,is_day,fetched_at")
      .eq("id", 1)
      .limit(1),
    admin.database
      .from("health_targets")
      .select("metric,label,target_value,unit,updated_at")
      .order("metric", { ascending: true }),
    admin.database
      .from("meal_plan_entries")
      .select("date,recipe_id,sort_order,updated_at")
      .eq("date", today)
      .order("sort_order", { ascending: true }),
    admin.database
      .from("recipes")
      .select("id,rating,updated_at")
      .order("id", { ascending: true })
  ]);
  const baseQueryMs = elapsedMs(baseStarted);

  const { data: items, error: itemsError } = itemsResult;
  if (itemsError) throw itemsError;

  const { data: healthRows, error: healthError } = healthResult;
  if (healthError) throw healthError;

  const { data: calendarRows, error: calendarError } = calendarResult;
  if (calendarError) throw calendarError;

  const { data: weatherRows, error: weatherError } = weatherResult;
  if (weatherError) throw weatherError;

  const { data: targets, error: targetsError } = targetsResult;
  if (targetsError) throw targetsError;

  const { data: mealPlanRows, error: mealPlanError } = mealPlanResult;
  if (mealPlanError) throw mealPlanError;

  const { data: recipeRows, error: recipesError } = recipesResult;
  if (recipesError) throw recipesError;

  const payload = {
    items: items as PlannerItem[],
    health: firstRow<HealthSummary>(healthRows),
    targets: targets as HealthTarget[],
    calendar: (calendarRows as CalendarEvent[]) ?? [],
    weather: firstRow<WeatherRow>(weatherRows),
    mealPlan: mealPlanRows as MealPlanEntry[],
    recipes: recipeRows as RecipeVersion[]
  };
  logTiming("kindle-dashboard-events", {
    base_query_ms: baseQueryMs,
    payload_build_ms: elapsedMs(started) - baseQueryMs,
    total_ms: elapsedMs(started)
  });
  return payload;
}

function getDashboardVersion(data: DashboardData): string {
  return hashText(JSON.stringify({
    items: [...data.items].sort((a, b) => a.updated_at.localeCompare(b.updated_at)),
    health: data.health,
    calendar: [...data.calendar].sort((a, b) => a.external_id.localeCompare(b.external_id)),
    weather: data.weather
      ? `${Math.round(Number(data.weather.temp_c))}:${Math.round(Number(data.weather.feels_like_c))}:${data.weather.weather_code}:${data.weather.is_day}`
      : "none",
    mealPlan: data.mealPlan,
    recipes: data.recipes,
    targets: [...data.targets].sort((a, b) => a.metric.localeCompare(b.metric))
  }));
}

function firstRow<T>(rows: unknown): T | null {
  return Array.isArray(rows) && rows.length > 0 ? rows[0] as T : null;
}

function dashboardLocalDate(): string {
  const timezone = Deno.env.get("DASHBOARD_TIMEZONE") || "Australia/Sydney";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${byType.year}-${byType.month}-${byType.day}`;
}

function hashText(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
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

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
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
