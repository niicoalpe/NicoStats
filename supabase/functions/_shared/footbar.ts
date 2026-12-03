/**
 * Constantes, tipos y utilidades compartidas para la integración con la API oficial de Footbar.
 * Documentación oficial: https://developers.footbar.com/docs/reference/
 */

export const FOOTBAR_TOKEN_URL =
  Deno.env.get('FOOTBAR_TOKEN_URL') ?? 'https://api.footbar.com/oauth/token/';

export const FOOTBAR_SESSIONS_URL =
  Deno.env.get('FOOTBAR_SESSIONS_URL') ?? 'https://api.footbar.com/v2/session/list/';

export const FOOTBAR_SESSION_DETAIL_URL =
  Deno.env.get('FOOTBAR_SESSION_DETAIL_URL') ?? 'https://api.footbar.com/v2/session/detail/';

export interface FootbarTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number; // Por defecto 28800s (8 horas) en Footbar
  token_type?: string;
  scope?: string;
  user?: { id?: number | string };
}

export interface OAuthTokenRow {
  id: number;
  access_token: string;
  refresh_token: string;
  expires_at: string;
  token_type?: string | null;
  scope?: string | null;
  updated_at?: string;
}

export interface FootbarSessionItem {
  id: number | string;
  start_date?: string;
  stop_date?: string;
  duration?: number; // Segundos (SI)
  playing_time?: number; // Segundos (SI)
  title?: string | null;
  description?: string | null;
  match_type?: string | null;
  match_type_count?: number | null;
  position?: string | null;
  deprecated_stats?: boolean;
  distance?: number; // Metros (SI)
  walk_speed_distance?: number; // Metros (SI)
  low_speed_distance?: number; // Metros (SI)
  med_speed_distance?: number; // Metros (SI)
  high_speed_distance?: number; // Metros (SI)
  sprint_distance?: number; // Metros (SI)
  hsr_plus?: number; // Metros (SI, high_speed_distance + sprint_distance)
  sprint_count?: number;
  sprint_duration?: number; // Segundos (SI)
  sprint_speed?: number; // m/s (SI)
  avg_speed?: number; // m/s (SI)
  max_speed?: number; // m/s (fallback)
  pass_count?: number;
  shot_count?: number;
  shot_speed?: number; // m/s (SI)
  avg_shot_speed?: number; // m/s (SI)
  balls_played?: number;
  time_with_ball?: number; // Segundos (SI)
  time_running?: number; // Segundos (SI)
  activity?: number;
  acceleration_count?: number;
  deceleration_count?: number;
  footbar_load?: number;
  rpe?: number | null;
  goals_scored?: number | null;
  assists_delivered?: number | null;
  own_score?: number | null;
  opponent_score?: number | null;
  [key: string]: unknown;
}

export interface FootbarSessionsPage {
  count?: number;
  next?: string | null;
  previous?: string | null;
  results?: FootbarSessionItem[];
}

export type FootbarSessionDetailResponse = FootbarSessionsPage | FootbarSessionItem;

/**
 * Extrae el objeto de sesión real de la respuesta de `/v2/session/detail/`,
 * que Footbar envuelve en `{ count, next, previous, results: [session] }`.
 */
export function unwrapFootbarSessionDetail(
  payload: FootbarSessionDetailResponse | null | undefined,
): FootbarSessionItem | null {
  if (!payload || typeof payload !== 'object') return null;
  if ('results' in payload && Array.isArray(payload.results)) {
    return payload.results[0] ?? null;
  }
  if ('id' in payload && payload.id !== undefined && payload.id !== null) {
    return payload as FootbarSessionItem;
  }
  return null;
}

export interface FootbarRawJsonSubset {
  start_date: string | null;
  stop_date: string | null;
  duration: number | null;
  playing_time: number | null;
  match_type: string | null;
  position: string | null;
  distance_5min: unknown;
  sprints_count_5min: unknown;
  balls_played_5min: unknown;
  pace_per_km: unknown;
  acceleration_count: number | null;
  deceleration_count: number | null;
  footbar_load: number | null;
  own_score: number | null;
  opponent_score: number | null;
}

/**
 * Payload de upsert hacia la tabla `sessions`.
 * IMPORTANTE: Omite deliberadamente los campos manuales (`opponent`, `position`,
 * `is_starter`, `surface`, `goals`, `assists`, `rpe`, `notes`) y `ai_analysis`
 * para que `ON CONFLICT (footbar_session_id) DO UPDATE` nunca sobrescriba las
 * anotaciones del usuario ni el análisis IA ya guardado.
 */
export interface SessionUpsertPayload {
  footbar_session_id: string;
  date: string;
  title: string;
  type: 'Partido' | 'Entrenamiento';
  duration_minutes: number;
  distance_km: number;
  high_intensity_km: number;
  sprints: number;
  max_speed_kmh: number;
  max_shot_speed_kmh: number;
  time_with_ball_seconds: number;
  passes: number;
  shots: number;
  workload_score: number;
  raw_json: FootbarRawJsonSubset;
}

function toFiniteNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function round(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Convierte distancias de Footbar v2 (SI: metros) a kilómetros.
 */
function metersToKm(rawMeters: unknown): number {
  const val = Math.max(0, toFiniteNumber(rawMeters, 0));
  if (val === 0) return 0;
  return round(val / 1000, 2);
}

/**
 * Convierte velocidades de Footbar v2 (SI: m/s) a km/h.
 */
function metersPerSecToKmh(rawMps: unknown): number {
  const val = Math.max(0, toFiniteNumber(rawMps, 0));
  if (val === 0) return 0;
  return round(val * 3.6, 1);
}

/**
 * Convierte duraciones de Footbar v2 (SI: segundos) a minutos.
 */
function secondsToMinutes(rawSeconds: unknown): number {
  const val = Math.max(0, toFiniteNumber(rawSeconds, 0));
  if (val === 0) return 0;
  return Math.round(val / 60);
}

/**
 * Fórmula idéntica a `src/utils/metrics.js` para mantener consistencia total
 * entre frontend y backend.
 */
export function calculateWorkloadScore(params: {
  duration_minutes: number;
  distance_km: number;
  sprints: number;
  high_intensity_km: number;
  rpe?: number | null;
}): number {
  const durationMin = Math.max(0, toFiniteNumber(params.duration_minutes));
  const distanceKm = Math.max(0, toFiniteNumber(params.distance_km));
  const sprints = Math.max(0, toFiniteNumber(params.sprints));
  const highIntensityKm = Math.max(0, toFiniteNumber(params.high_intensity_km));
  const rpe = Math.min(10, Math.max(1, toFiniteNumber(params.rpe ?? 6, 6)));

  if (durationMin === 0 && distanceKm === 0 && sprints === 0) {
    return 0;
  }

  const internalLoad = durationMin * rpe * 0.35;
  const volumeLoad = distanceKm * 12;
  const neuromuscularLoad = sprints * 2.4 + highIntensityKm * 18;

  return round(internalLoad + volumeLoad + neuromuscularLoad, 1);
}

/**
 * Transforma un objeto de sesión de Footbar al esquema de la tabla `sessions`.
 * Si la sesión ya existía y tenía un `rpe` manual, lo usa para recalcular el `workload_score`.
 */
export function mapFootbarSession(
  raw: FootbarSessionItem,
  existingRpe?: number | null,
): SessionUpsertPayload {
  const rawDate = raw.start_date ?? new Date().toISOString();
  const parsedDate = new Date(rawDate);
  const date = Number.isNaN(parsedDate.getTime())
    ? new Date().toISOString().slice(0, 10)
    : parsedDate.toISOString().slice(0, 10);

  const matchType = String(raw.match_type ?? '').toLowerCase();
  const rawTitle = typeof raw.title === 'string' ? raw.title.trim() : '';
  const isTraining =
    matchType.includes('train') ||
    matchType.includes('entren') ||
    matchType === 'running' ||
    rawTitle.toLowerCase().includes('entrenamiento');
  const type: 'Partido' | 'Entrenamiento' = isTraining ? 'Entrenamiento' : 'Partido';

  // Duración en segundos (SI): priorizamos playing_time, luego duration, y por último diferencia entre fechas
  let rawDurationSeconds =
    toFiniteNumber(raw.playing_time) > 0
      ? toFiniteNumber(raw.playing_time)
      : toFiniteNumber(raw.duration);

  if (rawDurationSeconds <= 0 && raw.start_date && raw.stop_date) {
    const startMs = new Date(raw.start_date).getTime();
    const stopMs = new Date(raw.stop_date).getTime();
    if (!Number.isNaN(startMs) && !Number.isNaN(stopMs) && stopMs > startMs) {
      rawDurationSeconds = (stopMs - startMs) / 1000;
    }
  }

  const duration_minutes = secondsToMinutes(rawDurationSeconds);
  const distance_km = metersToKm(raw.distance);

  // Distancia a alta intensidad en metros (SI): hsr_plus (o high_speed_distance + sprint_distance)
  const rawHighIntensityMeters =
    raw.hsr_plus != null
      ? toFiniteNumber(raw.hsr_plus)
      : toFiniteNumber(raw.high_speed_distance) + toFiniteNumber(raw.sprint_distance);
  const high_intensity_km = metersToKm(rawHighIntensityMeters);

  const sprints = Math.max(0, Math.round(toFiniteNumber(raw.sprint_count)));
  const max_speed_kmh = metersPerSecToKmh(raw.sprint_speed ?? raw.max_speed);
  const max_shot_speed_kmh = metersPerSecToKmh(raw.shot_speed ?? raw.avg_shot_speed);
  const time_with_ball_seconds = Math.max(0, Math.round(toFiniteNumber(raw.time_with_ball)));
  const passes = Math.max(0, Math.round(toFiniteNumber(raw.pass_count)));
  const shots = Math.max(0, Math.round(toFiniteNumber(raw.shot_count)));

  const workload_score = calculateWorkloadScore({
    duration_minutes,
    distance_km,
    sprints,
    high_intensity_km,
    rpe: existingRpe,
  });

  const raw_json: FootbarRawJsonSubset = {
    start_date: raw.start_date ?? null,
    stop_date: raw.stop_date ?? null,
    duration: raw.duration != null ? toFiniteNumber(raw.duration) : null,
    playing_time: raw.playing_time != null ? toFiniteNumber(raw.playing_time) : null,
    match_type: raw.match_type ?? null,
    position: raw.position ?? null,
    distance_5min: raw.distance_5min ?? null,
    sprints_count_5min: raw.sprints_count_5min ?? null,
    balls_played_5min: raw.balls_played_5min ?? null,
    pace_per_km: raw.pace_per_km ?? null,
    acceleration_count:
      raw.acceleration_count != null ? toFiniteNumber(raw.acceleration_count) : null,
    deceleration_count:
      raw.deceleration_count != null ? toFiniteNumber(raw.deceleration_count) : null,
    footbar_load: raw.footbar_load != null ? toFiniteNumber(raw.footbar_load) : null,
    own_score: raw.own_score != null ? toFiniteNumber(raw.own_score) : null,
    opponent_score: raw.opponent_score != null ? toFiniteNumber(raw.opponent_score) : null,
  };

  return {
    footbar_session_id: String(raw.id),
    date,
    title: rawTitle || `${type} Footbar (${date})`,
    type,
    duration_minutes,
    distance_km,
    high_intensity_km,
    sprints,
    max_speed_kmh,
    max_shot_speed_kmh,
    time_with_ball_seconds,
    passes,
    shots,
    workload_score,
    raw_json,
  };
}
