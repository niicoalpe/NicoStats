/**
 * Utilidades de cálculo de rendimiento deportivo para Footbar Personal Analytics.
 */

const MS_PER_DAY = 1000 * 60 * 60 * 24;

const MONTH_LABELS_ES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

function toFiniteNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function normalizeDate(input) {
  const date = input instanceof Date ? new Date(input) : new Date(input);
  if (Number.isNaN(date.getTime())) return null;
  date.setHours(0, 0, 0, 0);
  return date;
}

/**
 * Devuelve la sesión con métricas reales de juego cuando `mode === 'real'`
 * y existe `session.ai_analysis?.real_metrics`, sustituyendo `duration_minutes`,
 * `distance_km`, `high_intensity_km` y `sprints` (conservando `max_speed_kmh`,
 * `max_shot_speed_kmh`, `passes`, `shots` y `workload_score`).
 */
export function getEffectiveSession(session, mode = 'real') {
  if (!session || typeof session !== 'object') return session;
  if (!isMatchSession(session)) return session;
  const realMetrics = session.ai_analysis?.real_metrics;
  if (mode !== 'real' || !realMetrics || typeof realMetrics !== 'object') {
    return session;
  }

  return {
    ...session,
    duration_minutes:
      realMetrics.duration_minutes != null && Number.isFinite(Number(realMetrics.duration_minutes))
        ? Number(realMetrics.duration_minutes)
        : session.duration_minutes,
    distance_km:
      realMetrics.distance_km != null && Number.isFinite(Number(realMetrics.distance_km))
        ? Number(realMetrics.distance_km)
        : session.distance_km,
    high_intensity_km:
      realMetrics.high_intensity_km != null && Number.isFinite(Number(realMetrics.high_intensity_km))
        ? Number(realMetrics.high_intensity_km)
        : session.high_intensity_km,
    sprints:
      realMetrics.sprints != null && Number.isFinite(Number(realMetrics.sprints))
        ? Number(realMetrics.sprints)
        : session.sprints,
    _using_real_metrics: true,
  };
}

export function getEffectiveSessions(sessions = [], mode = 'real') {
  if (!Array.isArray(sessions)) return [];
  return sessions.map((s) => getEffectiveSession(s, mode));
}

/**
 * Calcula el `workload_score` de una sesión combinando duración, distancia,
 * sprints, acciones de alta intensidad y esfuerzo percibido (RPE).
 *
 * @param {Object} session - Datos de la sesión.
 * @returns {number} Puntuación de carga redondeada a 1 decimal.
 */
export function calculateWorkloadScore(session = {}) {
  const durationMin = Math.max(0, toFiniteNumber(session.duration_minutes ?? session.duration));
  const distanceKm = Math.max(
    0,
    toFiniteNumber(
      session.distance_km ?? (session.distance_m != null ? session.distance_m / 1000 : 0)
    )
  );
  const sprints = Math.max(0, toFiniteNumber(session.sprints));
  const highIntensityKm = Math.max(
    0,
    toFiniteNumber(
      session.high_intensity_km ??
        (session.high_intensity_m != null ? session.high_intensity_m / 1000 : 0)
    )
  );
  const rpe = Math.min(10, Math.max(1, toFiniteNumber(session.rpe, 6)));

  if (durationMin === 0 && distanceKm === 0 && sprints === 0) {
    return 0;
  }

  const internalLoad = durationMin * rpe * 0.35;
  const volumeLoad = distanceKm * 12;
  const neuromuscularLoad = sprints * 2.4 + highIntensityKm * 18;

  return Math.round((internalLoad + volumeLoad + neuromuscularLoad) * 10) / 10;
}

/**
 * Devuelve el `workload_score` ya guardado o lo calcula dinámicamente.
 */
export function getSessionWorkload(session = {}) {
  if (session.workload_score != null && Number.isFinite(Number(session.workload_score))) {
    return Number(session.workload_score);
  }
  return calculateWorkloadScore(session);
}

/**
 * Calcula el ratio ACWR (Acute:Chronic Workload Ratio) comparando la carga
 * aguda de los últimos 7 días frente a la media semanal crónica de 28 días.
 *
 * Zonas:
 * - Azul (< 0.8): Carga baja / Infraentrenamiento
 * - Verde (0.8 - 1.3): Zona óptima
 * - Naranja (1.3 - 1.5): Precaución / Sobrecarga moderada
 * - Rojo (> 1.5): Alto riesgo de lesión / Sobrecarga
 *
 * @param {Array<Object>} sessions - Lista de sesiones.
 * @param {Date|string} [referenceDate=new Date()] - Fecha de referencia.
 */
export function calculateACWR(sessions = [], referenceDate = new Date()) {
  const ref = normalizeDate(referenceDate) || normalizeDate(new Date());

  let acuteLoad = 0;
  let chronicTotal28d = 0;
  let acuteSessions = 0;
  let chronicSessions = 0;
  let minDiffDays = Infinity;
  let maxDiffDays = -1;
  const activeWeekBuckets = new Set();

  for (const session of sessions) {
    const sessionDate = normalizeDate(session.date || session.played_at || session.created_at);
    if (!sessionDate) continue;

    const diffDays = Math.floor((ref.getTime() - sessionDate.getTime()) / MS_PER_DAY);
    if (diffDays < 0 || diffDays >= 28) continue;

    const load = getSessionWorkload(session);
    chronicTotal28d += load;
    chronicSessions += 1;

    if (diffDays < minDiffDays) minDiffDays = diffDays;
    if (diffDays > maxDiffDays) maxDiffDays = diffDays;
    activeWeekBuckets.add(Math.floor(diffDays / 7));

    if (diffDays < 7) {
      acuteLoad += load;
      acuteSessions += 1;
    }
  }

  const historySpanDays =
    chronicSessions > 0 ? Math.max(0, maxDiffDays - minDiffDays) : 0;
  const activeWeeks = Math.max(1, Math.min(4, activeWeekBuckets.size));
  const isCalibrating =
    chronicTotal28d > 0 && (chronicSessions < 3 || historySpanDays < 14);

  const chronicDivisor = isCalibrating ? activeWeeks : 4;
  const chronicLoadWeeklyAvg = chronicTotal28d / chronicDivisor;
  const ratio =
    chronicLoadWeeklyAvg > 0
      ? Math.round((acuteLoad / chronicLoadWeeklyAvg) * 100) / 100
      : 0;

  let zone = 'no_data';
  let zoneLabel = 'Sin datos suficientes';
  let recommendation =
    'Sincroniza o registra sesiones en los últimos 28 días para calcular tu estado de forma y recibir recomendaciones de carga.';

  if (isCalibrating) {
    zone = 'calibrating';
    zoneLabel = 'Calibrando carga (fase inicial)';
    recommendation =
      'Fase inicial de calibración: se necesitan al menos 2-3 semanas de sesiones (mínimo 3 sesiones repartidas en 14+ días) para medir tu fatiga real. Mientras tanto, la media crónica se ajusta a tus semanas activas para evitar alertas falsas de sobrecarga.';
  } else if (chronicTotal28d > 0) {
    if (ratio < 0.8) {
      zone = 'undertraining';
      zoneLabel = 'Carga baja (< 0.8)';
      recommendation =
        'Tu carga semanal está por debajo de tu base habitual. Buen momento para incrementar progresivamente el volumen o añadir una sesión de calidad.';
    } else if (ratio <= 1.3) {
      zone = 'optimal';
      zoneLabel = 'Zona óptima (0.8 - 1.3)';
      recommendation =
        'Equilibrio ideal entre estímulo y recuperación. Mantén esta progresión de carga para mejorar tu rendimiento minimizando el riesgo de lesión.';
    } else if (ratio <= 1.5) {
      zone = 'caution';
      zoneLabel = 'Precaución (1.3 - 1.5)';
      recommendation =
        'Has elevado notablemente la carga respecto a tus últimas 4 semanas. Prioriza el descanso, la hidratación y modera la intensidad en el próximo entreno.';
    } else {
      zone = 'high_risk';
      zoneLabel = 'Sobrecarga alta (> 1.5)';
      recommendation =
        'Pico de carga elevado con mayor riesgo de fatiga o lesión muscular. Reduce el volumen durante los próximos días e incluye recuperación activa.';
    }
  }

  return {
    ratio,
    acuteLoad: Math.round(acuteLoad * 10) / 10,
    chronicLoadWeeklyAvg: Math.round(chronicLoadWeeklyAvg * 10) / 10,
    chronicTotal28d: Math.round(chronicTotal28d * 10) / 10,
    acuteSessions,
    chronicSessions,
    activeWeeks: chronicSessions > 0 ? activeWeeks : 0,
    historySpanDays,
    isCalibrating,
    zone,
    zoneLabel,
    recommendation,
  };
}

/**
 * Extrae el nombre del rival a partir de `session.opponent` o, como respaldo,
 * del título de la sesión (p. ej. "Partido Liga F7 vs Atlético Norte").
 */
export function resolveSessionOpponent(session = {}) {
  if (typeof session.opponent === 'string' && session.opponent.trim()) {
    return session.opponent.trim();
  }
  const title = typeof session.title === 'string' ? session.title.trim() : '';
  const vsMatch = title.match(/\b(?:vs\.?|contra)\s+(.+)$/i);
  if (vsMatch && vsMatch[1]?.trim()) {
    return vsMatch[1].trim();
  }
  return title || session.type || 'Sin rival';
}

/**
 * Obtiene la velocidad máxima de tiro en km/h soportando distintos nombres de columna.
 */
export function getSessionShotSpeedKmh(session = {}) {
  const kmhCandidate =
    session.max_shot_speed_kmh ??
    session.shot_speed_kmh ??
    session.fastest_shot_kmh;

  if (kmhCandidate != null && Number.isFinite(Number(kmhCandidate))) {
    return Math.max(0, Number(kmhCandidate));
  }

  if (session.shot_speed != null && Number.isFinite(Number(session.shot_speed))) {
    const raw = Math.max(0, Number(session.shot_speed));
    // Si viene en m/s desde Footbar SI (valores típicos 10-40 m/s), convertir a km/h
    return raw > 0 && raw <= 45 ? Math.round(raw * 3.6 * 10) / 10 : raw;
  }

  return 0;
}

/**
 * Obtiene el tiempo de posesión en segundos soportando distintos nombres de columna.
 */
export function getSessionPossessionSeconds(session = {}) {
  const candidate =
    session.time_with_ball_seconds ??
    session.possession_seconds ??
    session.time_with_ball;

  if (candidate != null && Number.isFinite(Number(candidate))) {
    return Math.max(0, Number(candidate));
  }
  return 0;
}

/**
 * Calcula la intensidad de una sesión en metros por minuto (m/min)
 * a partir de `distance_km` y `duration_minutes`.
 */
export function getSessionIntensityMPerMin(session = {}) {
  const durationMin = Math.max(0, toFiniteNumber(session.duration_minutes ?? session.duration));
  const distanceKm = Math.max(
    0,
    toFiniteNumber(
      session.distance_km ?? (session.distance_m != null ? session.distance_m / 1000 : 0)
    )
  );
  if (durationMin <= 0 || distanceKm <= 0) return 0;
  return Math.round(((distanceKm * 1000) / durationMin) * 10) / 10;
}

/**
 * Definición de métricas disponibles para la gráfica de evolución temporal.
 */
export const EVOLUTION_METRICS = [
  {
    key: 'distance_km',
    label: 'Distancia',
    unit: 'km',
    decimals: 2,
    color: '#10B981',
    avgColor: '#34D399',
    getValue: (s) => Math.max(0, toFiniteNumber(s.distance_km)),
  },
  {
    key: 'high_intensity_km',
    label: 'Alta Intensidad',
    unit: 'km',
    decimals: 2,
    color: '#F43F5E',
    avgColor: '#FB7185',
    getValue: (s) => Math.max(0, toFiniteNumber(s.high_intensity_km)),
  },
  {
    key: 'sprints',
    label: 'Sprints',
    unit: 'sprints',
    decimals: 0,
    color: '#38BDF8',
    avgColor: '#7DD3FC',
    getValue: (s) => Math.max(0, Math.round(toFiniteNumber(s.sprints))),
  },
  {
    key: 'intensity_m_min',
    label: 'Intensidad m/min',
    unit: 'm/min',
    decimals: 1,
    color: '#A855F7',
    avgColor: '#C084FC',
    getValue: (s) => getSessionIntensityMPerMin(s),
  },
  {
    key: 'duration_minutes',
    label: 'Tiempo Jugado',
    unit: 'min',
    decimals: 0,
    color: '#14B8A6',
    avgColor: '#2DD4BF',
    getValue: (s) => Math.max(0, Math.round(toFiniteNumber(s.duration_minutes ?? s.duration))),
  },
  {
    key: 'max_speed_kmh',
    label: 'Velocidad Máxima',
    unit: 'km/h',
    decimals: 1,
    color: '#F59E0B',
    avgColor: '#FBBF24',
    getValue: (s) => Math.max(0, toFiniteNumber(s.max_speed_kmh)),
  },
  {
    key: 'workload_score',
    label: 'Carga',
    unit: 'pts',
    decimals: 1,
    color: '#10B981',
    avgColor: '#F59E0B',
    getValue: (s) => getSessionWorkload(s),
  },
];

function formatShortChartDate(rawDate) {
  if (!rawDate) return '—';
  const dateStr = String(rawDate).slice(0, 10);
  const parts = dateStr.split('-').map(Number);
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    const day = String(parts[2]).padStart(2, '0');
    const month = MONTH_LABELS_ES[parts[1] - 1] || '';
    return `${day} ${month}`;
  }
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return String(rawDate);
  return `${String(parsed.getDate()).padStart(2, '0')} ${MONTH_LABELS_ES[parsed.getMonth()] || ''}`;
}

/**
 * Construye la serie cronológica por sesión con barras y media móvil de las últimas N sesiones.
 */
export function buildSessionEvolutionSeries(
  sessions = [],
  metricKey = 'workload_score',
  windowSize = 4
) {
  const metric =
    EVOLUTION_METRICS.find((m) => m.key === metricKey) || EVOLUTION_METRICS[0];
  const factor = 10 ** metric.decimals;

  const sorted = [...sessions]
    .filter((s) => Boolean(s.date || s.played_at || s.created_at))
    .sort((a, b) =>
      String(a.date || a.played_at || a.created_at).localeCompare(
        String(b.date || b.played_at || b.created_at)
      )
    );

  const values = [];

  return sorted.map((session, idx) => {
    const rawVal = metric.getValue(session);
    const value = Math.round(rawVal * factor) / factor;
    values.push(value);

    const start = Math.max(0, idx - windowSize + 1);
    const slice = values.slice(start, idx + 1);
    const avgRaw = slice.reduce((acc, v) => acc + v, 0) / slice.length;
    const movingAvg = Math.round(avgRaw * Math.max(10, factor)) / Math.max(10, factor);

    const rawDate = session.date || session.played_at || session.created_at;

    return {
      id: session.id ?? `session-${idx}`,
      date: String(rawDate).slice(0, 10),
      shortDate: formatShortChartDate(rawDate),
      title: session.title || session.type || 'Sesión',
      type: session.type || 'Partido',
      usingRealMetrics: Boolean(session._using_real_metrics),
      value,
      movingAvg,
    };
  });
}

function clampRating(val, min = 40, max = 99) {
  if (!Number.isFinite(val)) return 0;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function scaleToRating(value, lowInput, highInput, lowScore = 48, highScore = 99) {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const ratio = (value - lowInput) / (highInput - lowInput);
  return clampRating(lowScore + ratio * (highScore - lowScore), 35, 99);
}

/**
 * Pesos de cálculo del OVR según la posición seleccionada en la carta FIFA.
 */
export const POSITION_OVR_WEIGHTS = {
  CAD: { ritmo: 0.3, fisico: 0.3, pase: 0.25, posesion: 0.1, tiro: 0.05 },
  CAI: { ritmo: 0.3, fisico: 0.3, pase: 0.25, posesion: 0.1, tiro: 0.05 },
  LD: { ritmo: 0.28, fisico: 0.32, pase: 0.22, posesion: 0.12, tiro: 0.06 },
  LI: { ritmo: 0.28, fisico: 0.32, pase: 0.22, posesion: 0.12, tiro: 0.06 },
  DFC: { fisico: 0.4, ritmo: 0.25, pase: 0.2, posesion: 0.1, tiro: 0.05 },
  MCD: { pase: 0.35, posesion: 0.25, fisico: 0.25, ritmo: 0.1, tiro: 0.05 },
  MC: { pase: 0.35, posesion: 0.25, fisico: 0.25, ritmo: 0.1, tiro: 0.05 },
  MCO: { pase: 0.35, posesion: 0.25, tiro: 0.2, ritmo: 0.15, fisico: 0.05 },
  ED: { ritmo: 0.32, tiro: 0.25, pase: 0.23, posesion: 0.12, fisico: 0.08 },
  EI: { ritmo: 0.32, tiro: 0.25, pase: 0.23, posesion: 0.12, fisico: 0.08 },
  DC: { tiro: 0.38, ritmo: 0.27, fisico: 0.2, pase: 0.1, posesion: 0.05 },
  POR: { fisico: 0.35, pase: 0.3, posesion: 0.2, ritmo: 0.1, tiro: 0.05 },
};

const DEFAULT_OVR_WEIGHTS = {
  ritmo: 0.22,
  fisico: 0.24,
  tiro: 0.18,
  pase: 0.2,
  posesion: 0.16,
};

const FIFA_PROFILE_STORAGE_KEY = 'nicostats_fifa_profile_v1';

const PHYSICAL_ALARM_KEYWORDS = [
  { key: 'pinchazo', label: 'pinchazo' },
  { key: 'lesion', label: 'lesión' },
  { key: 'sobrecarga', label: 'sobrecarga' },
  { key: 'molestia', label: 'molestia' },
  { key: 'dolor', label: 'dolor' },
  { key: 'cargado', label: 'carga muscular' },
  { key: 'tobillo', label: 'tobillo' },
  { key: 'rodilla', label: 'rodilla' },
  { key: 'isquio', label: 'isquiotibiales' },
  { key: 'gemelo', label: 'gemelo' },
];

function stripAccents(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function isMatchSession(session = {}) {
  const type = stripAccents(session?.type);
  return type.includes('partido') || type.includes('match');
}

export function isTrainingSession(session = {}) {
  return !isMatchSession(session);
}

function getSavedCardPosition(fallback = 'MC') {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(FIFA_PROFILE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.position === 'string' && parsed.position.trim()) {
      return parsed.position.trim().toUpperCase();
    }
  } catch {
    // ignore storage errors
  }
  return fallback;
}

/**
 * Normaliza una posición (código FIFA o texto en español) al código táctico estándar.
 */
export function normalizePositionCode(rawPosition, fallback = null) {
  const fallbackCode = fallback || getSavedCardPosition('MC');
  if (typeof rawPosition !== 'string' || !rawPosition.trim()) {
    return fallbackCode;
  }

  const upper = rawPosition.trim().toUpperCase();
  if (POSITION_OVR_WEIGHTS[upper]) {
    return upper;
  }

  const normalized = stripAccents(rawPosition);
  if (normalized.includes('portero') || normalized === 'gk') return 'POR';
  if (normalized.includes('carrilero izq')) return 'CAI';
  if (normalized.includes('carrilero')) return 'CAD';
  if (normalized.includes('lateral izq')) return 'LI';
  if (normalized.includes('lateral')) return 'LD';
  if (normalized.includes('central') || normalized.includes('defensa')) return 'DFC';
  if (normalized.includes('pivote') || normalized.includes('defensivo')) return 'MCD';
  if (normalized.includes('mediapunta') || normalized.includes('enganche')) return 'MCO';
  if (normalized.includes('mediocentro') || normalized.includes('centrocampista') || normalized.includes('medio')) return 'MC';
  if (normalized.includes('extremo izq')) return 'EI';
  if (normalized.includes('extremo')) return 'ED';
  if (normalized.includes('delantero') || normalized.includes('punta') || normalized.includes('ariete')) return 'DC';

  return fallbackCode;
}

function getPositionGroup(posCode) {
  if (['CAD', 'CAI', 'LD', 'LI'].includes(posCode)) return 'wingback';
  if (posCode === 'DFC') return 'defender';
  if (posCode === 'POR') return 'goalkeeper';
  if (['MC', 'MCD', 'MCO'].includes(posCode)) return 'midfielder';
  if (['DC', 'ED', 'EI'].includes(posCode)) return 'attacker';
  return 'midfielder';
}

function weightedAverage(items, getVal, getWeight) {
  let weightedSum = 0;
  let totalWeight = 0;
  for (const item of items) {
    const val = getVal(item);
    const weight = getWeight(item);
    if (!Number.isFinite(val) || !Number.isFinite(weight) || weight <= 0) continue;
    weightedSum += val * weight;
    totalWeight += weight;
  }
  return totalWeight > 0 ? weightedSum / totalWeight : 0;
}

/**
 * Calcula las puntuaciones de la Carta FIFA (0-99) usando las medias de los últimos 30 días
 * y pondera el OVR en función de la posición elegida.
 * - Los partidos ponderan con peso 1.0 y los entrenamientos con peso 0.35 para que
 *   entrenamientos suaves no hundan el OVR.
 * - En entrenamientos se prioriza el ritmo por minuto (m/min y sprints/min) en lugar del volumen bruto.
 * - Aplica un bonus controlado en Tiro y Pase por goles y asistencias en partidos recientes.
 */
export function calculateFifaPlayerRatings(
  sessions = [],
  positionOrDate = 'MC',
  referenceDate = new Date(),
  metricsMode = 'real'
) {
  let position = 'MC';
  let refInput = referenceDate;

  if (positionOrDate instanceof Date) {
    refInput = positionOrDate;
  } else if (typeof positionOrDate === 'string' && positionOrDate.trim()) {
    position = normalizePositionCode(positionOrDate, 'MC');
  }

  const effectiveSessions = getEffectiveSessions(sessions, metricsMode);
  const ref = normalizeDate(refInput) || normalizeDate(new Date());

  const recent30d = effectiveSessions.filter((s) => {
    const d = normalizeDate(s.date || s.played_at || s.created_at);
    if (!d) return false;
    const diffDays = Math.floor((ref.getTime() - d.getTime()) / MS_PER_DAY);
    return diffDays >= 0 && diffDays <= 30;
  });

  const windowFallback = recent30d.length === 0 && effectiveSessions.length > 0;
  const scoped = recent30d.length > 0 ? recent30d : effectiveSessions;

  if (scoped.length === 0) {
    return {
      overall: 0,
      position,
      weights: POSITION_OVR_WEIGHTS[position] || DEFAULT_OVR_WEIGHTS,
      ratings: {
        ritmo: 0,
        fisico: 0,
        tiro: 0,
        pase: 0,
        posesion: 0,
      },
      averages: {
        maxSpeedKmh: 0,
        distanceKm: 0,
        highIntensityKm: 0,
        sprints: 0,
        shotSpeedKmh: 0,
        shots: 0,
        passes: 0,
        possessionSeconds: 0,
      },
      bonuses: {
        tiro: 0,
        pase: 0,
        ovr: 0,
        recentMatchGoals: 0,
        recentMatchAssists: 0,
      },
      matchCount: 0,
      trainingCount: 0,
      sessionCount: 0,
      windowDays: 30,
      windowFallback: false,
      fallbacks: {
        shotSpeedEstimated: false,
        possessionEstimated: false,
      },
    };
  }

  const count = scoped.length;
  const matchSessions = scoped.filter((s) => isMatchSession(s));
  const trainingSessions = scoped.filter((s) => !isMatchSession(s));

  const getWeight = (s) => (isMatchSession(s) ? 1.0 : 0.35);

  // Velocidad punta ponderada (solo sesiones con dato > 0)
  const positiveSpeedSessions = scoped.filter((s) => toFiniteNumber(s.max_speed_kmh) > 0);
  const avgMaxSpeedKmh = weightedAverage(
    positiveSpeedSessions.length ? positiveSpeedSessions : scoped,
    (s) => Math.max(0, toFiniteNumber(s.max_speed_kmh)),
    getWeight
  );

  // En entrenamientos proyectamos el ritmo por minuto (m/min y sprints/min) a un bloque de 80 min
  // para valorar la intensidad real y no penalizar por entrenamientos más cortos o suaves.
  const getEffectiveDistanceKm = (s) => {
    const rawDist = Math.max(0, toFiniteNumber(s.distance_km));
    if (isMatchSession(s)) return rawDist;
    const intensity = getSessionIntensityMPerMin(s);
    if (intensity > 0) {
      return Math.min(11.5, Math.max(rawDist, (intensity * 80) / 1000));
    }
    return rawDist;
  };

  const getEffectiveSprints = (s) => {
    const rawSprints = Math.max(0, toFiniteNumber(s.sprints));
    if (isMatchSession(s)) return rawSprints;
    const durationMin = Math.max(0, toFiniteNumber(s.duration_minutes ?? s.duration));
    if (durationMin >= 15 && rawSprints > 0) {
      const projected = (rawSprints / durationMin) * 80;
      return Math.min(38, Math.max(rawSprints, projected));
    }
    return rawSprints;
  };

  const avgDistanceKm = weightedAverage(
    scoped,
    (s) => Math.max(0, toFiniteNumber(s.distance_km)),
    getWeight
  );
  const effectiveDistanceKm = weightedAverage(scoped, getEffectiveDistanceKm, getWeight);

  const avgHighIntensityKm = weightedAverage(
    scoped,
    (s) => Math.max(0, toFiniteNumber(s.high_intensity_km)),
    getWeight
  );
  const avgSprints = weightedAverage(
    scoped,
    (s) => Math.max(0, toFiniteNumber(s.sprints)),
    getWeight
  );
  const effectiveSprints = weightedAverage(scoped, getEffectiveSprints, getWeight);

  const avgShots = weightedAverage(
    scoped,
    (s) => Math.max(0, toFiniteNumber(s.shots)),
    getWeight
  );
  const avgPasses = weightedAverage(
    scoped,
    (s) => Math.max(0, toFiniteNumber(s.passes)),
    getWeight
  );

  // Velocidad de tiro: usar datos reales si existen, si no fallback limpio
  const realShotSpeedSessions = scoped.filter((s) => getSessionShotSpeedKmh(s) > 0);
  const shotSpeedEstimated = realShotSpeedSessions.length === 0;
  const avgShotSpeedKmh = shotSpeedEstimated
    ? avgShots > 0 || avgMaxSpeedKmh > 0
      ? Math.round((64 + Math.min(24, avgMaxSpeedKmh * 0.55) + Math.min(12, avgShots * 1.4)) * 10) / 10
      : 0
    : weightedAverage(realShotSpeedSessions, (s) => getSessionShotSpeedKmh(s), getWeight);

  // Posesión (segundos con balón): usar datos reales si existen, si no estimación limpia desde pases + tiros
  const realPossessionSessions = scoped.filter((s) => getSessionPossessionSeconds(s) > 0);
  const possessionEstimated = realPossessionSessions.length === 0;
  const avgPossessionSeconds = possessionEstimated
    ? Math.round(avgPasses * 2.6 + avgShots * 2.0)
    : weightedAverage(realPossessionSessions, (s) => getSessionPossessionSeconds(s), getWeight);

  // Bonus controlado por goles y asistencias en partidos de los últimos 30 días
  const recentMatchesForBonus = recent30d.filter((s) => isMatchSession(s));
  const recentMatchGoals = recentMatchesForBonus.reduce(
    (sum, s) => sum + Math.max(0, toFiniteNumber(s.goals)),
    0
  );
  const recentMatchAssists = recentMatchesForBonus.reduce(
    (sum, s) => sum + Math.max(0, toFiniteNumber(s.assists)),
    0
  );
  const goalsBonus = recentMatchGoals > 0 ? Math.min(6, Math.round(recentMatchGoals * 2)) : 0;
  const assistsBonus =
    recentMatchAssists > 0 ? Math.min(5, Math.round(recentMatchAssists * 1.8)) : 0;
  const ovrBonus =
    recentMatchGoals > 0 || recentMatchAssists > 0
      ? Math.min(3, Math.round(recentMatchGoals * 0.8 + recentMatchAssists * 0.6))
      : 0;

  // 1. Ritmo (max_speed_kmh: 20 -> 50, 34 -> 99)
  const ritmo = scaleToRating(avgMaxSpeedKmh, 20, 34, 50, 99);

  // 2. Físico (usa distancia y sprints ajustados por ritmo/min en entrenamientos)
  const distScore = scaleToRating(effectiveDistanceKm, 2.5, 10.5, 48, 99);
  const sprintScore = scaleToRating(effectiveSprints, 6, 34, 48, 99);
  const hiBonus = avgHighIntensityKm > 0 ? Math.min(4, avgHighIntensityKm * 1.8) : 0;
  const fisico =
    distScore > 0 || sprintScore > 0
      ? clampRating(distScore * 0.55 + sprintScore * 0.45 + hiBonus, 40, 99)
      : 0;

  // 3. Tiro (max_shot_speed_kmh + shots + bonus controlado por goles recientes)
  const shotsVolScore = scaleToRating(avgShots, 1, 10, 48, 99);
  const shotSpeedScore = scaleToRating(avgShotSpeedKmh, 62, 112, 50, 99);
  const baseTiro = shotSpeedEstimated
    ? avgShots > 0
      ? clampRating(shotsVolScore * 0.72 + shotSpeedScore * 0.28, 40, 95)
      : 0
    : clampRating(shotSpeedScore * 0.6 + shotsVolScore * 0.4, 40, 99);
  const tiro =
    baseTiro > 0
      ? clampRating(baseTiro + goalsBonus, 40, 99)
      : goalsBonus > 0
        ? clampRating(58 + goalsBonus, 40, 99)
        : 0;

  // 4. Pase (passes: 12 -> 50, 72 -> 99 + bonus controlado por asistencias recientes)
  const basePase = scaleToRating(avgPasses, 12, 72, 50, 99);
  const pase =
    basePase > 0
      ? clampRating(basePase + assistsBonus, 40, 99)
      : assistsBonus > 0
        ? clampRating(58 + assistsBonus, 40, 99)
        : 0;

  // 5. Posesión (time_with_ball_seconds: 40s -> 50, 260s -> 99)
  const posesion = scaleToRating(avgPossessionSeconds, 40, 260, 50, 99);

  const weights = POSITION_OVR_WEIGHTS[position] || DEFAULT_OVR_WEIGHTS;
  const nonZeroRatings = [ritmo, fisico, tiro, pase, posesion].filter((v) => v > 0);
  const overall = nonZeroRatings.length
    ? clampRating(
        ritmo * weights.ritmo +
          fisico * weights.fisico +
          tiro * weights.tiro +
          pase * weights.pase +
          posesion * weights.posesion +
          ovrBonus,
        40,
        99
      )
    : 0;

  return {
    overall,
    position,
    weights,
    ratings: {
      ritmo,
      fisico,
      tiro,
      pase,
      posesion,
    },
    averages: {
      maxSpeedKmh: Math.round(avgMaxSpeedKmh * 10) / 10,
      distanceKm: Math.round(avgDistanceKm * 100) / 100,
      highIntensityKm: Math.round(avgHighIntensityKm * 100) / 100,
      sprints: Math.round(avgSprints * 10) / 10,
      shotSpeedKmh: Math.round(avgShotSpeedKmh * 10) / 10,
      shots: Math.round(avgShots * 10) / 10,
      passes: Math.round(avgPasses * 10) / 10,
      possessionSeconds: Math.round(avgPossessionSeconds),
    },
    bonuses: {
      tiro: goalsBonus,
      pase: assistsBonus,
      ovr: ovrBonus,
      recentMatchGoals,
      recentMatchAssists,
    },
    matchCount: matchSessions.length,
    trainingCount: trainingSessions.length,
    sessionCount: count,
    windowDays: 30,
    windowFallback,
    fallbacks: {
      shotSpeedEstimated,
      possessionEstimated,
    },
  };
}

/**
 * Motor de "Análisis del Entrenador" por sesión.
 * Compara la sesión frente a la media histórica del mismo tipo (partido vs partido,
 * entrenamiento vs entrenamiento) e integra todos los campos manuales.
 *
 * @param {Object} session - Sesión a analizar (puede ser un borrador en vivo del modal).
 * @param {Array<Object>} [allSessions=[]] - Historial completo de sesiones.
 * @returns {{ headline: string, positives: string[], warnings: string[], negatives: string[] }}
 */
export function analyzeSessionPerformance(session = {}, allSessions = []) {
  const positives = [];
  const warnings = [];
  const negatives = [];

  if (!session || typeof session !== 'object') {
    return {
      headline: 'Sin datos suficientes para analizar la sesión.',
      positives,
      warnings,
      negatives,
    };
  }

  const isMatch = isMatchSession(session);
  const posCode = normalizePositionCode(session.position);
  const posGroup = getPositionGroup(posCode);
  const isSub = isMatch && session.is_starter === false;

  const rawOpponent =
    typeof session.opponent === 'string' ? session.opponent.trim() : '';
  const opponent =
    isMatch && rawOpponent && rawOpponent.toLowerCase() !== 'entrenamiento'
      ? rawOpponent
      : '';
  const vsSuffix = opponent ? ` ante ${opponent}` : '';

  const durationMin = Math.max(0, toFiniteNumber(session.duration_minutes ?? session.duration));
  const distanceKm = Math.max(0, toFiniteNumber(session.distance_km));
  const maxSpeedKmh = Math.max(0, toFiniteNumber(session.max_speed_kmh));
  const sprints = Math.max(0, toFiniteNumber(session.sprints));
  const passes = Math.max(0, toFiniteNumber(session.passes));
  const shots = Math.max(0, toFiniteNumber(session.shots));
  const possessionSec = getSessionPossessionSeconds(session);
  const intensity = getSessionIntensityMPerMin(session);
  const sprintsPerMin = durationMin > 0 ? sprints / durationMin : 0;
  const workload = getSessionWorkload(session);
  const goals = Math.max(0, toFiniteNumber(session.goals));
  const assists = Math.max(0, toFiniteNumber(session.assists));
  const hasRpe =
    session.rpe != null &&
    session.rpe !== '' &&
    Number.isFinite(Number(session.rpe)) &&
    Number(session.rpe) >= 1;
  const rpe = hasRpe ? Math.min(10, Math.max(1, Number(session.rpe))) : null;

  // 1. Comparativa contextualizada contra el mismo tipo de sesión
  const sameTypePeers = (Array.isArray(allSessions) ? allSessions : []).filter((s) => {
    if (!s) return false;
    if (session.id != null && s.id === session.id) return false;
    return isMatchSession(s) === isMatch;
  });

  const hasHistory = sameTypePeers.length >= 2;
  const meanOf = (list, fn) =>
    list.length ? list.reduce((acc, item) => acc + fn(item), 0) / list.length : 0;

  const baseline = hasHistory
    ? {
        distanceKm: meanOf(sameTypePeers, (s) => Math.max(0, toFiniteNumber(s.distance_km))),
        maxSpeedKmh: meanOf(
          sameTypePeers.filter((s) => toFiniteNumber(s.max_speed_kmh) > 0),
          (s) => toFiniteNumber(s.max_speed_kmh)
        ) || (isMatch ? 28.5 : 27.0),
        sprints: meanOf(sameTypePeers, (s) => Math.max(0, toFiniteNumber(s.sprints))),
        intensity: meanOf(
          sameTypePeers.filter((s) => getSessionIntensityMPerMin(s) > 0),
          (s) => getSessionIntensityMPerMin(s)
        ) || (isMatch ? 92 : 78),
        sprintsPerMin:
          meanOf(
            sameTypePeers.filter((s) => toFiniteNumber(s.duration_minutes) > 0),
            (s) => Math.max(0, toFiniteNumber(s.sprints)) / toFiniteNumber(s.duration_minutes)
          ) || (isMatch ? 0.24 : 0.2),
        passes: meanOf(sameTypePeers, (s) => Math.max(0, toFiniteNumber(s.passes))),
        shots: meanOf(sameTypePeers, (s) => Math.max(0, toFiniteNumber(s.shots))),
        possessionSec: meanOf(sameTypePeers, (s) => getSessionPossessionSeconds(s)),
        workload: meanOf(sameTypePeers, (s) => getSessionWorkload(s)),
      }
    : isMatch
      ? {
          distanceKm: 7.5,
          maxSpeedKmh: 28.5,
          sprints: 20,
          intensity: 92,
          sprintsPerMin: 0.24,
          passes: 34,
          shots: 3,
          possessionSec: 110,
          workload: 235,
        }
      : {
          distanceKm: 5.5,
          maxSpeedKmh: 27.0,
          sprints: 15,
          intensity: 78,
          sprintsPerMin: 0.2,
          passes: 32,
          shots: 3,
          possessionSec: 100,
          workload: 165,
        };

  const isHighWorkload =
    workload >= Math.max(baseline.workload * 1.12, isMatch ? 260 : 195);
  const isLowOrMidWorkload =
    workload <= Math.min(baseline.workload * 0.92, isMatch ? 210 : 155);

  // 2. Prioridad máxima: palabras clave de alarma física en notas
  const normalizedNotes = stripAccents(session.notes);
  if (normalizedNotes) {
    const matchedKeywords = PHYSICAL_ALARM_KEYWORDS.filter((item) =>
      normalizedNotes.includes(item.key)
    ).map((item) => item.label);

    if (matchedKeywords.length > 0) {
      const uniqueLabels = Array.from(new Set(matchedKeywords)).slice(0, 3).join(', ');
      warnings.push(
        `Alerta física en notas (${uniqueLabels}): vigila las sensaciones en las próximas 24-48h y evita forzar si persiste el malestar.`
      );
    }
  }

  // 3. Evaluación específica: PARTIDO vs ENTRENAMIENTO
  if (isMatch) {
    // 3a. Goles y asistencias en partido
    if (goals > 0 || assists > 0) {
      const parts = [];
      if (goals > 0) parts.push(`${goals} ${goals === 1 ? 'gol' : 'goles'}`);
      if (assists > 0)
        parts.push(`${assists} ${assists === 1 ? 'asistencia' : 'asistencias'}`);
      const contribution = parts.join(' y ');

      if (posGroup === 'wingback' || posGroup === 'defender' || posCode === 'MCD' || posCode === 'POR') {
        positives.push(
          `Impacto sobresaliente desde ${posCode}: aportaste ${contribution}${vsSuffix}, un plus enorme para un perfil defensivo/carrilero.`
        );
      } else if (isSub) {
        positives.push(
          `Revulsivo decisivo desde el banquillo: ${contribution}${vsSuffix} aprovechando tus minutos al máximo.`
        );
      } else {
        positives.push(
          `Decisivo en el marcador${vsSuffix} con ${contribution}.`
        );
      }
    } else if (
      (posGroup === 'attacker' || posCode === 'MCO') &&
      shots >= 4
    ) {
      negatives.push(
        `Generaste peligro con ${shots} tiros desde ${posCode}${vsSuffix}, pero sin gol ni asistencia: margen de mejora en la definición.`
      );
    }

    // 3b. Volumen e intensidad según Titular vs Suplente y Posición
    if (isSub) {
      if (intensity >= Math.max(baseline.intensity * 1.05, 95) || sprintsPerMin >= Math.max(baseline.sprintsPerMin * 1.1, 0.28)) {
        positives.push(
          `Gran chispa entrando como suplente (${intensity.toFixed(0)} m/min y ${(sprintsPerMin * 10).toFixed(1)} sprints cada 10 min), metiendo ritmo inmediato al partido.`
        );
      } else if (durationMin > 0 && intensity > 0 && intensity < baseline.intensity * 0.82) {
        negatives.push(
          `Entrando desde el banquillo el ritmo fue algo contenido (${intensity.toFixed(0)} m/min): busca activar antes la intensidad en los primeros minutos.`
        );
      } else if (durationMin > 0) {
        warnings.push(
          `Participación como suplente (${durationMin} min): evaluamos tu intensidad (${intensity.toFixed(0)} m/min) en lugar del volumen total.`
        );
      }
    } else if (posGroup !== 'goalkeeper') {
      // Titular o sin definir en jugador de campo
      const distRatio = baseline.distanceKm > 0 ? distanceKm / baseline.distanceKm : 1;
      if (distanceKm > 0 && (distRatio >= 1.1 || distanceKm >= 9.0)) {
        const extraRole =
          posGroup === 'wingback'
            ? ` clave para dar ida y vuelta como ${posCode}`
            : '';
        positives.push(
          `Despliegue físico destacado${vsSuffix} con ${distanceKm.toFixed(2)} km${extraRole}${hasHistory ? ` (+${Math.round((distRatio - 1) * 100)}% vs tu media en partidos)` : ''}.`
        );
      } else if (distanceKm > 0 && distRatio <= 0.78 && durationMin >= 45) {
        negatives.push(
          `Volumen de carrera por debajo de tu referencia habitual (${distanceKm.toFixed(2)} km vs ${baseline.distanceKm.toFixed(1)} km medios en partido).`
        );
      }

      // Explosividad: velocidad punta y sprints
      const sprintRatio = baseline.sprints > 0 ? sprints / baseline.sprints : 1;
      const speedHigh = maxSpeedKmh >= Math.max(baseline.maxSpeedKmh * 1.04, 30.0);
      const sprintsHigh = sprints >= Math.max(baseline.sprints * 1.15, 22);

      if (speedHigh || sprintsHigh) {
        if (posGroup === 'wingback') {
          positives.push(
            `Banda muy profunda como ${posCode}: ${sprints} sprints y punta de ${maxSpeedKmh.toFixed(1)} km/h para romper líneas.`
          );
        } else {
          positives.push(
            `Alta explosividad${vsSuffix}: ${sprints} sprints con pico de ${maxSpeedKmh.toFixed(1)} km/h.`
          );
        }
      } else if (
        (posGroup === 'wingback' || posGroup === 'attacker') &&
        sprints > 0 &&
        sprintRatio <= 0.72 &&
        durationMin >= 45
      ) {
        negatives.push(
          `Poca producción de sprints para un ${posCode} (${sprints} frente a tu media de ${Math.round(baseline.sprints)}): busca más rupturas al espacio.`
        );
      }
    }

    // 3c. Participación con balón adaptada a la posición
    const passRatio = baseline.passes > 0 ? passes / baseline.passes : 1;
    if (posGroup === 'midfielder') {
      if (passes >= Math.max(baseline.passes * 1.12, 42)) {
        positives.push(
          `Control del juego como ${posCode}: ${passes} pases${possessionSec > 0 ? ` y ${Math.round(possessionSec)}s con balón` : ''}, liderando la circulación.`
        );
      } else if (passes > 0 && passRatio <= 0.75 && !isSub) {
        negatives.push(
          `Menor protagonismo con balón para un ${posCode} (${passes} pases vs ${Math.round(baseline.passes)} de media): intenta ofrecerte más entre líneas.`
        );
      }
    } else if (posGroup === 'wingback') {
      if (passes >= Math.max(baseline.passes * 1.12, 36)) {
        positives.push(
          `Buena salida de balón y asociación desde ${posCode} con ${passes} pases completados.`
        );
      }
    } else if (passes >= Math.max(baseline.passes * 1.18, 40)) {
      positives.push(
        `Alta participación asociativa${vsSuffix} (${passes} pases).`
      );
    }
  } else {
    // ENTRENAMIENTO: no penalizar por falta de goles/asistencias ni por menor distancia total
    const intRatio = baseline.intensity > 0 ? intensity / baseline.intensity : 1;
    if (intensity > 0 && (intRatio >= 1.1 || intensity >= 90)) {
      positives.push(
        `Ritmo de entrenamiento muy alto (${intensity.toFixed(1)} m/min${hasHistory ? `, +${Math.round((intRatio - 1) * 100)}% sobre tu media en entrenos` : ''}).`
      );
    } else if (intensity > 0 && intRatio <= 0.78 && durationMin >= 25) {
      warnings.push(
        `Entrenamiento de ritmo más contenido (${intensity.toFixed(1)} m/min): útil si era sesión táctica o de descarga, pero con margen si buscabas intensidad.`
      );
    }

    if (sprintsPerMin >= Math.max(baseline.sprintsPerMin * 1.15, 0.26) || maxSpeedKmh >= Math.max(baseline.maxSpeedKmh * 1.05, 29.5)) {
      positives.push(
        `Buen estímulo neuromuscular en entreno: pico de ${maxSpeedKmh.toFixed(1)} km/h y ${sprints} sprints (${(sprintsPerMin * 10).toFixed(1)} cada 10 min).`
      );
    }

    // Volumen técnico en entrenamiento
    if (passes >= Math.max(baseline.passes * 1.15, 42) || shots >= Math.max(baseline.shots * 1.25, 6)) {
      positives.push(
        `Alto volumen técnico con balón (${passes} pases y ${shots} tiros), muy productivo para afinar sensaciones como ${posCode}.`
      );
    } else if (posGroup === 'midfielder' && passes > 0 && passes <= baseline.passes * 0.7) {
      negatives.push(
        `Volumen bajo de pases en el entreno (${passes}) para tu rol de ${posCode}: aprovecha las tareas para aumentar contactos con balón.`
      );
    }

    if (isHighWorkload && (!hasRpe || rpe < 8)) {
      positives.push(
        `Carga de entrenamiento sólida (${workload} pts) que suma base física para el próximo partido.`
      );
    }
  }

  // 4. Cruce RPE vs Workload
  if (hasRpe && workload > 0) {
    if (rpe >= 8 && isLowOrMidWorkload) {
      negatives.push(
        `Desajuste RPE/carga (RPE ${rpe}/10 con carga moderada-baja de ${workload} pts): posible fatiga acumulada o malas sensaciones físicas.`
      );
    } else if (rpe <= 5 && isHighWorkload) {
      positives.push(
        `Gran estado de forma y eficiencia física: asimilaste una carga alta (${workload} pts) con sensación cómoda (RPE ${rpe}/10).`
      );
    } else if (rpe >= 8 && isHighWorkload) {
      warnings.push(
        `Sesión muy exigente (RPE ${rpe}/10 y ${workload} pts de carga): prioriza sueño, hidratación y recuperación activa las próximas 24h.`
      );
    }
  }

  // 5. Superficie con alta carga o muchos sprints
  const normalizedSurface = stripAccents(session.surface);
  const isHardSurface =
    normalizedSurface.includes('artificial') ||
    normalizedSurface.includes('sintetico') ||
    normalizedSurface.includes('sala') ||
    normalizedSurface.includes('pista') ||
    normalizedSurface.includes('indoor');

  if (
    isHardSurface &&
    (isHighWorkload || sprints >= Math.max(18, baseline.sprints * 1.12))
  ) {
    warnings.push(
      `Alta exigencia en ${session.surface} (${sprints} sprints · ${workload} pts): incluye estiramientos y descarga muscular/articular para cuidar tendones y gemelos.`
    );
  }

  // Fallback positivo si no se disparó ninguno pero la sesión fue sólida
  if (positives.length === 0 && negatives.length === 0) {
    positives.push(
      isMatch
        ? `Rendimiento equilibrado${vsSuffix} en línea con tu media habitual de partido como ${posCode}.`
        : `Sesión de entrenamiento constante y controlada (${intensity > 0 ? `${intensity.toFixed(0)} m/min` : `${workload} pts de carga`}).`
    );
  }

  // 6. Titular dinámico (headline)
  let headline;
  const hasInjuryNote =
    warnings.length > 0 && warnings[0].startsWith('Alerta física en notas');

  if (hasInjuryNote) {
    headline = `Sesión con aviso físico prioritario${vsSuffix}: conviene monitorizar molestias antes de volver a exigirte.`;
  } else if (isMatch) {
    if (positives.length >= 2 && negatives.length === 0) {
      headline = isSub
        ? `Gran impacto desde el banquillo${vsSuffix} actuando como ${posCode}.`
        : `Partido muy completo${vsSuffix} destacando en tu rol de ${posCode}.`;
    } else if (negatives.length > positives.length) {
      headline = `Partido exigente${vsSuffix} con varios puntos claros a pulir en ${posCode}.`;
    } else if (warnings.length > 0 && positives.length > 0) {
      headline = `Buen partido${vsSuffix}, aunque con detalles de carga/recuperación a vigilar.`;
    } else {
      headline = `Partido sólido${vsSuffix} en línea con tu rendimiento habitual como ${posCode}.`;
    }
  } else {
    if (positives.length >= 2 && negatives.length === 0) {
      headline = `Entrenamiento de gran calidad e intensidad orientado a tu perfil de ${posCode}.`;
    } else if (negatives.length > 0) {
      headline = `Entrenamiento completado con señales a vigilar en sensaciones o ritmo.`;
    } else if (warnings.length > 0) {
      headline = `Entrenamiento exigente: buena base física, prioriza recuperar bien.`;
    } else {
      headline = `Entrenamiento equilibrado para mantener ritmo competitivo como ${posCode}.`;
    }
  }

  return {
    headline,
    positives,
    warnings,
    negatives,
  };
}

/**
 * Genera un resumen breve del entrenador del último mes (1-2 puntos fuertes y 1 aspecto a mejorar)
 * para mostrar junto a la Carta FIFA.
 */
export function analyzePlayerTrend(sessions = [], position = 'MC', referenceDate = new Date()) {
  const posCode = normalizePositionCode(position, 'MC');
  const posGroup = getPositionGroup(posCode);
  const fifa = calculateFifaPlayerRatings(sessions, posCode, referenceDate);

  if (fifa.sessionCount === 0) {
    return {
      headline: 'Sin sesiones suficientes para valorar tu tendencia mensual.',
      strengths: [],
      improvements: [],
      sessionCount: 0,
      matchCount: 0,
      trainingCount: 0,
      windowFallback: false,
    };
  }

  const ref = normalizeDate(referenceDate) || normalizeDate(new Date());
  const recent30d = sessions.filter((s) => {
    const d = normalizeDate(s.date || s.played_at || s.created_at);
    if (!d) return false;
    const diffDays = Math.floor((ref.getTime() - d.getTime()) / MS_PER_DAY);
    return diffDays >= 0 && diffDays <= 30;
  });
  const scoped = recent30d.length > 0 ? recent30d : sessions;

  const strengths = [];
  const improvements = [];

  const { ratings, averages, bonuses } = fifa;
  const ratingEntries = [
    { key: 'ritmo', label: 'Ritmo', value: ratings.ritmo, detail: `${averages.maxSpeedKmh} km/h punta` },
    { key: 'fisico', label: 'Físico', value: ratings.fisico, detail: `${averages.distanceKm} km y ${averages.sprints} sprints` },
    { key: 'tiro', label: 'Tiro', value: ratings.tiro, detail: `${averages.shots} tiros/sesión` },
    { key: 'pase', label: 'Pase', value: ratings.pase, detail: `${averages.passes} pases/sesión` },
    { key: 'posesion', label: 'Posesión', value: ratings.posesion, detail: `${averages.possessionSeconds}s con balón` },
  ].filter((item) => item.value > 0);

  const sortedBest = [...ratingEntries].sort((a, b) => b.value - a.value);
  const sortedWorst = [...ratingEntries].sort((a, b) => a.value - b.value);

  // Punto fuerte 1: contribución directa reciente o mejor atributo para la posición
  if (bonuses.recentMatchGoals > 0 || bonuses.recentMatchAssists > 0) {
    const parts = [];
    if (bonuses.recentMatchGoals > 0) {
      parts.push(`${bonuses.recentMatchGoals} ${bonuses.recentMatchGoals === 1 ? 'gol' : 'goles'}`);
    }
    if (bonuses.recentMatchAssists > 0) {
      parts.push(`${bonuses.recentMatchAssists} ${bonuses.recentMatchAssists === 1 ? 'asistencia' : 'asistencias'}`);
    }
    strengths.push(
      `Impacto directo en los últimos 30 días: ${parts.join(' y ')} en partido (+${bonuses.tiro} TIR / +${bonuses.pase} PAS).`
    );
  }

  if (sortedBest[0]) {
    const top = sortedBest[0];
    strengths.push(
      `Tu punto más diferencial como ${posCode} es el ${top.label} (${top.value} · ${top.detail}).`
    );
  }

  if (strengths.length < 2 && sortedBest[1] && sortedBest[1].value >= 70) {
    const second = sortedBest[1];
    strengths.push(
      `Gran regularidad también en ${second.label} (${second.value} · ${second.detail}).`
    );
  }

  // Aspecto a mejorar (1 punto claro en ámbar o rojo)
  const rpeValues = scoped
    .map((s) => Number(s.rpe))
    .filter((v) => Number.isFinite(v) && v >= 1);
  const avgRpe = rpeValues.length
    ? rpeValues.reduce((a, b) => a + b, 0) / rpeValues.length
    : 0;

  const hasRecentPhysicalAlarm = scoped.some((s) => {
    const n = stripAccents(s.notes);
    return n && PHYSICAL_ALARM_KEYWORDS.some((kw) => n.includes(kw.key));
  });

  if (hasRecentPhysicalAlarm) {
    improvements.push({
      severity: 'negative',
      text: 'Has anotado molestias físicas en sesiones recientes: prioriza descarga y prevención antes de subir la carga.',
    });
  } else if (avgRpe >= 8.2 && rpeValues.length >= 2) {
    improvements.push({
      severity: 'warning',
      text: `Esfuerzo percibido medio elevado (RPE ${avgRpe.toFixed(1)}/10): intercala sesiones más suaves para sostener el pico de forma.`,
    });
  } else {
    // Elegir el atributo más bajo relevante para la posición
    const weights = POSITION_OVR_WEIGHTS[posCode] || DEFAULT_OVR_WEIGHTS;
    const weightedWorst = [...ratingEntries].sort(
      (a, b) => a.value - (weights[a.key] || 0.15) * 40 - (b.value - (weights[b.key] || 0.15) * 40)
    );
    const target = weightedWorst[0] || sortedWorst[0];

    if (target) {
      const tipByKey = {
        ritmo: `Subir tu velocidad punta (${averages.maxSpeedKmh} km/h) con sprints cortos al 95% elevará tu OVR en ${posCode}.`,
        fisico: `Aumentar la continuidad en esfuerzos repetidos (${averages.sprints} sprints medios) reforzará tu Físico (${target.value}).`,
        tiro:
          posGroup === 'attacker'
            ? `Margen de crecimiento en Tiro (${target.value}): busca más finalizaciones de calidad en partido.`
            : `El Tiro (${target.value}) es tu margen más bajo; sumar llegadas desde segunda línea te dará un plus.`,
        pase: `Aumentar tu volumen de pases (${averages.passes}/sesión) consolidará tu influencia con balón como ${posCode}.`,
        posesion: `Ganar protagonismo con balón (${averages.possessionSeconds}s medios) equilibrará aún más tu carta.`,
      };

      improvements.push({
        severity: target.value < 62 ? 'negative' : 'warning',
        text: tipByKey[target.key] || `Margen de mejora en ${target.label} (${target.value}).`,
      });
    }
  }

  const headline =
    fifa.overall >= 80
      ? `Mes de altísimo nivel como ${posCode} (OVR ${fifa.overall}).`
      : fifa.overall >= 70
        ? `Tendencia sólida en los últimos 30 días como ${posCode}.`
        : `Buena base en construcción como ${posCode} (${fifa.matchCount}P · ${fifa.trainingCount}E).`;

  return {
    headline,
    strengths: strengths.slice(0, 2),
    improvements: improvements.slice(0, 1),
    sessionCount: fifa.sessionCount,
    matchCount: fifa.matchCount,
    trainingCount: fifa.trainingCount,
    windowFallback: fifa.windowFallback,
  };
}

/**
 * Calcula los récords históricos personales a partir del historial de sesiones.
 *
 * @param {Array<Object>} sessions
 * @returns {Object} Mapa de récords con valor, fecha, rival y sesión asociada.
 */
export function calculateHistoricalRecords(sessions = []) {
  const createEmptyRecord = () => ({
    value: 0,
    date: null,
    sessionId: null,
    label: '—',
    opponent: '—',
  });

  const records = {
    maxWorkload: createEmptyRecord(),
    maxDistanceKm: createEmptyRecord(),
    maxSpeedKmh: createEmptyRecord(),
    maxShotSpeedKmh: createEmptyRecord(),
    maxSprints: createEmptyRecord(),
    maxShots: createEmptyRecord(),
    maxPasses: createEmptyRecord(),
    longestDurationMin: createEmptyRecord(),
  };

  const updateIfHigher = (key, candidateValue, session, decimals = 1) => {
    const value = toFiniteNumber(candidateValue, 0);
    if (value > records[key].value) {
      const factor = 10 ** decimals;
      records[key] = {
        value: Math.round(value * factor) / factor,
        date: session.date || session.played_at || null,
        sessionId: session.id ?? null,
        label: session.title || session.type || 'Sesión',
        opponent: isMatchSession(session) ? resolveSessionOpponent(session) : null,
        isMatch: isMatchSession(session),
      };
    }
  };

  for (const session of sessions) {
    updateIfHigher('maxWorkload', getSessionWorkload(session), session, 1);
    updateIfHigher('maxDistanceKm', session.distance_km, session, 2);
    updateIfHigher('maxSpeedKmh', session.max_speed_kmh ?? session.sprint_speed_kmh, session, 1);
    updateIfHigher('maxShotSpeedKmh', getSessionShotSpeedKmh(session), session, 1);
    updateIfHigher('maxSprints', session.sprints, session, 0);
    updateIfHigher('maxShots', session.shots, session, 0);
    updateIfHigher('maxPasses', session.passes, session, 0);
    updateIfHigher('longestDurationMin', session.duration_minutes, session, 0);
  }

  return records;
}

/**
 * Calcula el resumen comparativo entre el mes actual y el mes anterior:
 * km totales, sesiones jugadas, sprints y media de metros por minuto.
 */
export function calculateMonthComparison(sessions = [], referenceDate = new Date()) {
  const ref = referenceDate instanceof Date ? new Date(referenceDate) : new Date(referenceDate);
  const currentYear = ref.getFullYear();
  const currentMonth = ref.getMonth();

  const prevDate = new Date(currentYear, currentMonth - 1, 1);
  const prevYear = prevDate.getFullYear();
  const prevMonth = prevDate.getMonth();

  const createAcc = () => ({
    distanceKm: 0,
    sessionsCount: 0,
    sprints: 0,
    durationMin: 0,
  });

  const currentAcc = createAcc();
  const prevAcc = createAcc();

  for (const session of sessions) {
    const rawDate = session.date || session.played_at || session.created_at;
    if (!rawDate) continue;

    // Parseo seguro evitando desfases de zona horaria en YYYY-MM-DD
    const dateStr = String(rawDate).slice(0, 10);
    const parts = dateStr.split('-').map(Number);
    let y;
    let m;
    if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
      y = parts[0];
      m = parts[1] - 1;
    } else {
      const parsed = new Date(rawDate);
      if (Number.isNaN(parsed.getTime())) continue;
      y = parsed.getFullYear();
      m = parsed.getMonth();
    }

    let target = null;
    if (y === currentYear && m === currentMonth) {
      target = currentAcc;
    } else if (y === prevYear && m === prevMonth) {
      target = prevAcc;
    }

    if (!target) continue;

    target.sessionsCount += 1;
    target.distanceKm += Math.max(0, toFiniteNumber(session.distance_km));
    target.sprints += Math.max(0, toFiniteNumber(session.sprints));
    target.durationMin += Math.max(0, toFiniteNumber(session.duration_minutes));
  }

  const finalize = (acc) => {
    const distanceKm = Math.round(acc.distanceKm * 100) / 100;
    const avgMetersPerMin =
      acc.durationMin > 0
        ? Math.round(((acc.distanceKm * 1000) / acc.durationMin) * 10) / 10
        : 0;
    return {
      distanceKm,
      sessionsCount: acc.sessionsCount,
      sprints: Math.round(acc.sprints),
      durationMin: Math.round(acc.durationMin),
      avgMetersPerMin,
    };
  };

  const current = finalize(currentAcc);
  const previous = finalize(prevAcc);

  const calcDeltaPct = (currVal, prevVal) => {
    if (prevVal === 0) {
      return currVal > 0 ? 100 : 0;
    }
    return Math.round(((currVal - prevVal) / prevVal) * 1000) / 10;
  };

  return {
    currentLabel: `${MONTH_LABELS_ES[currentMonth]} ${currentYear}`,
    previousLabel: `${MONTH_LABELS_ES[prevMonth]} ${prevYear}`,
    current,
    previous,
    deltas: {
      distanceKm: calcDeltaPct(current.distanceKm, previous.distanceKm),
      sessionsCount: calcDeltaPct(current.sessionsCount, previous.sessionsCount),
      sprints: calcDeltaPct(current.sprints, previous.sprints),
      avgMetersPerMin: calcDeltaPct(current.avgMetersPerMin, previous.avgMetersPerMin),
    },
  };
}

/**
 * Agrupa las sesiones por mes (`YYYY-MM`) y calcula las medias mensuales
 * de carga, distancia, duración, velocidad máxima, sprints, pases y tiros.
 *
 * @param {Array<Object>} sessions
 * @returns {Array<Object>} Lista ordenada cronológicamente por mes.
 */
export function calculateMonthlyAverages(sessions = []) {
  const buckets = new Map();

  for (const session of sessions) {
    const rawDate = session.date || session.played_at || session.created_at;
    const parsed = rawDate ? new Date(rawDate) : null;
    if (!parsed || Number.isNaN(parsed.getTime())) continue;

    const year = parsed.getFullYear();
    const monthIndex = parsed.getMonth();
    const key = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;

    if (!buckets.has(key)) {
      buckets.set(key, {
        month: key,
        label: `${MONTH_LABELS_ES[monthIndex]} ${year}`,
        sessionsCount: 0,
        totalWorkload: 0,
        totalDistanceKm: 0,
        totalDurationMin: 0,
        totalMaxSpeedKmh: 0,
        totalSprints: 0,
        totalPasses: 0,
        totalShots: 0,
      });
    }

    const bucket = buckets.get(key);
    bucket.sessionsCount += 1;
    bucket.totalWorkload += getSessionWorkload(session);
    bucket.totalDistanceKm += toFiniteNumber(session.distance_km);
    bucket.totalDurationMin += toFiniteNumber(session.duration_minutes);
    bucket.totalMaxSpeedKmh += toFiniteNumber(session.max_speed_kmh);
    bucket.totalSprints += toFiniteNumber(session.sprints);
    bucket.totalPasses += toFiniteNumber(session.passes);
    bucket.totalShots += toFiniteNumber(session.shots);
  }

  return Array.from(buckets.values())
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((b) => {
      const count = b.sessionsCount || 1;
      return {
        month: b.month,
        label: b.label,
        sessionsCount: b.sessionsCount,
        totalWorkload: Math.round(b.totalWorkload * 10) / 10,
        avgWorkload: Math.round((b.totalWorkload / count) * 10) / 10,
        totalDistanceKm: Math.round(b.totalDistanceKm * 100) / 100,
        avgDistanceKm: Math.round((b.totalDistanceKm / count) * 100) / 100,
        avgDurationMin: Math.round((b.totalDurationMin / count) * 10) / 10,
        avgMaxSpeedKmh: Math.round((b.totalMaxSpeedKmh / count) * 10) / 10,
        avgSprints: Math.round((b.totalSprints / count) * 10) / 10,
        avgPasses: Math.round((b.totalPasses / count) * 10) / 10,
        avgShots: Math.round((b.totalShots / count) * 10) / 10,
      };
    });
}

function isFirstHalfLabel(label) {
  const lower = String(label || '').toLowerCase();
  if (/2\.?ª?|segunda|\b2a\b|2\.?º?\s*tiempo/.test(lower)) return false;
  return /1\.?ª|\b1a\b|primera|1er\s*tiempo|1º\s*tiempo/.test(lower);
}

function isSecondHalfLabel(label) {
  const lower = String(label || '').toLowerCase();
  return /2\.?ª|\b2a\b|segunda|2\.?º?\s*tiempo|2do\s*tiempo/.test(lower);
}

/**
 * Resuelve la comparativa de 1.ª vs 2.ª parte desde `session.ai_analysis.halves_comparison`
 * o, si falta, la deriva automáticamente desde `session.ai_analysis.detected_phases` cuando tienen `stats`.
 */
export function getSessionHalvesComparison(session) {
  if (!isMatchSession(session)) return null;
  const ai = session?.ai_analysis;
  if (!ai || typeof ai !== 'object') return null;

  const phases = Array.isArray(ai.detected_phases) ? ai.detected_phases : [];
  const firstPhase = phases.find((p) => isFirstHalfLabel(p?.phase));
  const secondPhase = phases.find((p) => isSecondHalfLabel(p?.phase));

  const buildFromTwo = (fRaw, sRaw, existingDiff = null) => {
    if (!fRaw || !sRaw) return null;
    const fDur = toFiniteNumber(fRaw.duration_minutes, 0);
    const sDur = toFiniteNumber(sRaw.duration_minutes, 0);
    if (fDur <= 0 || sDur <= 0) return null;

    const first_half = {
      time_range:
        (typeof fRaw.time_range === 'string' && fRaw.time_range.trim()) ||
        (typeof firstPhase?.time_range === 'string' && firstPhase.time_range.trim()) ||
        '—',
      duration_minutes: Math.round(fDur),
      distance_km: Math.round(toFiniteNumber(fRaw.distance_km, 0) * 100) / 100,
      intensity_m_min: Math.round(toFiniteNumber(fRaw.intensity_m_min, 0) * 10) / 10,
      sprints: Math.round(toFiniteNumber(fRaw.sprints, 0)),
      balls_played: Math.round(toFiniteNumber(fRaw.balls_played, 0)),
      summary:
        (typeof fRaw.summary === 'string' && fRaw.summary.trim()) ||
        (typeof firstPhase?.summary === 'string' && firstPhase.summary.trim()) ||
        '',
    };

    const second_half = {
      time_range:
        (typeof sRaw.time_range === 'string' && sRaw.time_range.trim()) ||
        (typeof secondPhase?.time_range === 'string' && secondPhase.time_range.trim()) ||
        '—',
      duration_minutes: Math.round(sDur),
      distance_km: Math.round(toFiniteNumber(sRaw.distance_km, 0) * 100) / 100,
      intensity_m_min: Math.round(toFiniteNumber(sRaw.intensity_m_min, 0) * 10) / 10,
      sprints: Math.round(toFiniteNumber(sRaw.sprints, 0)),
      balls_played: Math.round(toFiniteNumber(sRaw.balls_played, 0)),
      summary:
        (typeof sRaw.summary === 'string' && sRaw.summary.trim()) ||
        (typeof secondPhase?.summary === 'string' && secondPhase.summary.trim()) ||
        '',
    };

    const computedPacePct =
      first_half.intensity_m_min > 0
        ? Math.round(
            ((second_half.intensity_m_min - first_half.intensity_m_min) /
              first_half.intensity_m_min) *
              1000
          ) / 10
        : 0;

    const paceChangePct =
      existingDiff?.pace_change_pct != null && Number.isFinite(Number(existingDiff.pace_change_pct))
        ? Number(existingDiff.pace_change_pct)
        : existingDiff?.intensity_pct != null && Number.isFinite(Number(existingDiff.intensity_pct))
          ? Number(existingDiff.intensity_pct)
          : computedPacePct;

    const diff = {
      duration_minutes:
        existingDiff?.duration_minutes != null && Number.isFinite(Number(existingDiff.duration_minutes))
          ? Number(existingDiff.duration_minutes)
          : second_half.duration_minutes - first_half.duration_minutes,
      distance_km:
        existingDiff?.distance_km != null && Number.isFinite(Number(existingDiff.distance_km))
          ? Number(existingDiff.distance_km)
          : Math.round((second_half.distance_km - first_half.distance_km) * 100) / 100,
      intensity_m_min:
        existingDiff?.intensity_m_min != null && Number.isFinite(Number(existingDiff.intensity_m_min))
          ? Number(existingDiff.intensity_m_min)
          : Math.round((second_half.intensity_m_min - first_half.intensity_m_min) * 10) / 10,
      sprints:
        existingDiff?.sprints != null && Number.isFinite(Number(existingDiff.sprints))
          ? Number(existingDiff.sprints)
          : second_half.sprints - first_half.sprints,
      balls_played:
        existingDiff?.balls_played != null && Number.isFinite(Number(existingDiff.balls_played))
          ? Number(existingDiff.balls_played)
          : second_half.balls_played - first_half.balls_played,
      pace_change_pct: paceChangePct,
      intensity_pct: paceChangePct,
    };

    return { first_half, second_half, diff };
  };

  if (ai.halves_comparison?.first_half && ai.halves_comparison?.second_half) {
    const resolved = buildFromTwo(
      ai.halves_comparison.first_half,
      ai.halves_comparison.second_half,
      ai.halves_comparison.diff
    );
    if (resolved) return resolved;
  }

  if (firstPhase?.stats && secondPhase?.stats) {
    return buildFromTwo(
      {
        ...firstPhase.stats,
        time_range: firstPhase.time_range,
        summary: firstPhase.summary,
      },
      {
        ...secondPhase.stats,
        time_range: secondPhase.time_range,
        summary: secondPhase.summary,
      }
    );
  }

  return null;
}

/**
 * Comprueba si una sesión dispone de `raw_json` con series de 5 minutos útiles para re-analizar.
 */
export function hasRawFiveMinData(session) {
  const raw = session?.raw_json;
  if (!raw || typeof raw !== 'object') return false;
  const series = raw.distance_5min ?? raw.sprints_count_5min ?? raw.balls_played_5min;
  if (!series) return false;
  if (Array.isArray(series)) return series.length > 0;
  if (typeof series === 'string') return series.trim().length > 2;
  if (typeof series === 'object') return Object.keys(series).length > 0;
  return false;
}
