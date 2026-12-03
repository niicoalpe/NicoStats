/**
 * Constantes, tipos y utilidades compartidas para la integración con la API oficial de Footbar.
 * Documentación oficial: https://developers.footbar.com/docs/reference/
 */

export const FOOTBAR_TOKEN_URL =
  Deno.env.get('FOOTBAR_TOKEN_URL') ?? 'https://api.footbar.com/oauth/token/';

export const FOOTBAR_SESSIONS_URL =
  Deno.env.get('FOOTBAR_SESSIONS_URL') ?? 'https://api.footbar.com/v2/session/list/';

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
  duration?: number; // Segundos
  playing_time?: number; // Segundos
  title?: string | null;
  description?: string | null;
  match_type?: string | null;
  position?: string | null;
  distance?: number; // Metros (o km según versión)
  high_speed_distance?: number;
  sprint_distance?: number;
  hsr_plus?: number;
  sprint_count?: number;
  sprint_speed?: number; // m/s o km/h
  max_speed?: number;
  pass_count?: number;
  shot_count?: number;
  [key: string]: unknown;
}

export interface FootbarSessionsPage {
  count?: number;
  next?: string | null;
  previous?: string | null;
  results?: FootbarSessionItem[];
}

/**
 * Payload de upsert hacia la tabla `sessions`.
 * IMPORTANTE: Omite deliberadamente los campos manuales (`opponent`, `goals`,
 * `assists`, `rpe`, `notes`) para que `ON CONFLICT (footbar_session_id) DO UPDATE`
 * nunca sobrescriba las anotaciones del usuario.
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
  passes: number;
  shots: number;
  workload_score: number;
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
 * Normaliza distancias a kilómetros.
 * Footbar v2 suele devolver distancias en metros (ej. 6400 -> 6.4 km).
 */
function normalizeDistanceToKm(rawValue: unknown): number {
  const val = Math.max(0, toFiniteNumber(rawValue, 0));
  if (val === 0) return 0;
  // Si supera 50, asumimos que viene en metros (ningún partido supera 50 km)
  return val > 50 ? round(val / 1000, 2) : round(val, 2);
}

/**
 * Normaliza velocidad máxima a km/h.
 * Si Footbar la entrega en m/s (ej. 8.3 m/s), la convierte a km/h (* 3.6).
 */
function normalizeSpeedToKmh(rawValue: unknown): number {
  const val = Math.max(0, toFiniteNumber(rawValue, 0));
  if (val === 0) return 0;
  return val < 15 ? round(val * 3.6, 1) : round(val, 1);
}

/**
 * Normaliza duración a minutos.
 * Footbar devuelve `duration` / `playing_time` en segundos (ej. 3600 -> 60 min).
 */
function normalizeDurationToMinutes(rawSeconds: unknown): number {
  const val = Math.max(0, toFiniteNumber(rawSeconds, 0));
  if (val === 0) return 0;
  return val > 240 ? Math.round(val / 60) : Math.round(val);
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
    rawTitle.toLowerCase().includes('entrenamiento');
  const type: 'Partido' | 'Entrenamiento' = isTraining ? 'Entrenamiento' : 'Partido';

  const duration_minutes = normalizeDurationToMinutes(
    raw.playing_time && raw.playing_time > 0 ? raw.playing_time : raw.duration,
  );
  const distance_km = normalizeDistanceToKm(raw.distance);

  const rawHighIntensity =
    raw.hsr_plus != null
      ? toFiniteNumber(raw.hsr_plus)
      : toFiniteNumber(raw.high_speed_distance) + toFiniteNumber(raw.sprint_distance);
  const high_intensity_km = normalizeDistanceToKm(rawHighIntensity);

  const sprints = Math.max(0, Math.round(toFiniteNumber(raw.sprint_count)));
  const max_speed_kmh = normalizeSpeedToKmh(raw.sprint_speed ?? raw.max_speed);
  const passes = Math.max(0, Math.round(toFiniteNumber(raw.pass_count)));
  const shots = Math.max(0, Math.round(toFiniteNumber(raw.shot_count)));

  const workload_score = calculateWorkloadScore({
    duration_minutes,
    distance_km,
    sprints,
    high_intensity_km,
    rpe: existingRpe,
  });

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
    passes,
    shots,
    workload_score,
  };
}
