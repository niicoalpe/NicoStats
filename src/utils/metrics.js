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
 * @param {Array<Object>} sessions - Lista de sesiones.
 * @param {Date|string} [referenceDate=new Date()] - Fecha de referencia.
 * @returns {{
 *   ratio: number,
 *   acuteLoad: number,
 *   chronicLoadWeeklyAvg: number,
 *   chronicTotal28d: number,
 *   zone: 'optimal' | 'undertraining' | 'high_risk' | 'no_data',
 *   zoneLabel: string
 * }}
 */
export function calculateACWR(sessions = [], referenceDate = new Date()) {
  const ref = normalizeDate(referenceDate) || normalizeDate(new Date());

  let acuteLoad = 0;
  let chronicTotal28d = 0;

  for (const session of sessions) {
    const sessionDate = normalizeDate(session.date || session.played_at || session.created_at);
    if (!sessionDate) continue;

    const diffDays = Math.floor((ref.getTime() - sessionDate.getTime()) / MS_PER_DAY);
    if (diffDays < 0 || diffDays >= 28) continue;

    const load = getSessionWorkload(session);
    chronicTotal28d += load;

    if (diffDays < 7) {
      acuteLoad += load;
    }
  }

  const chronicLoadWeeklyAvg = chronicTotal28d / 4;
  const ratio =
    chronicLoadWeeklyAvg > 0
      ? Math.round((acuteLoad / chronicLoadWeeklyAvg) * 100) / 100
      : 0;

  let zone = 'no_data';
  let zoneLabel = 'Sin datos suficientes';

  if (chronicTotal28d > 0) {
    if (ratio < 0.8) {
      zone = 'undertraining';
      zoneLabel = 'Carga baja (Infraentrenamiento)';
    } else if (ratio <= 1.3) {
      zone = 'optimal';
      zoneLabel = 'Zona óptima (0.8 - 1.3)';
    } else {
      zone = 'high_risk';
      zoneLabel = 'Riesgo de sobrecarga (> 1.3)';
    }
  }

  return {
    ratio,
    acuteLoad: Math.round(acuteLoad * 10) / 10,
    chronicLoadWeeklyAvg: Math.round(chronicLoadWeeklyAvg * 10) / 10,
    chronicTotal28d: Math.round(chronicTotal28d * 10) / 10,
    zone,
    zoneLabel,
  };
}

/**
 * Calcula los récords históricos personales a partir del historial de sesiones.
 *
 * @param {Array<Object>} sessions
 * @returns {Object} Mapa de récords con valor, fecha y sesión asociada.
 */
export function calculateHistoricalRecords(sessions = []) {
  const createEmptyRecord = () => ({
    value: 0,
    date: null,
    sessionId: null,
    label: '—',
  });

  const records = {
    maxWorkload: createEmptyRecord(),
    maxDistanceKm: createEmptyRecord(),
    maxSpeedKmh: createEmptyRecord(),
    maxSprints: createEmptyRecord(),
    maxShots: createEmptyRecord(),
    maxPasses: createEmptyRecord(),
    longestDurationMin: createEmptyRecord(),
  };

  const updateIfHigher = (key, candidateValue, session) => {
    const value = toFiniteNumber(candidateValue, 0);
    if (value > records[key].value) {
      records[key] = {
        value: Math.round(value * 10) / 10,
        date: session.date || session.played_at || null,
        sessionId: session.id ?? null,
        label: session.title || session.type || 'Sesión',
      };
    }
  };

  for (const session of sessions) {
    updateIfHigher('maxWorkload', getSessionWorkload(session), session);
    updateIfHigher('maxDistanceKm', session.distance_km, session);
    updateIfHigher('maxSpeedKmh', session.max_speed_kmh, session);
    updateIfHigher('maxSprints', session.sprints, session);
    updateIfHigher('maxShots', session.shots, session);
    updateIfHigher('maxPasses', session.passes, session);
    updateIfHigher('longestDurationMin', session.duration_minutes, session);
  }

  return records;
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
