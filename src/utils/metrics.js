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
    key: 'max_speed_kmh',
    label: 'Velocidad Máxima',
    unit: 'km/h',
    decimals: 1,
    color: '#F59E0B',
    avgColor: '#FBBF24',
    getValue: (s) => Math.max(0, toFiniteNumber(s.max_speed_kmh)),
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

/**
 * Calcula las puntuaciones de la Carta FIFA (0-99) usando las medias de los últimos 30 días
 * y pondera el OVR en función de la posición elegida.
 * Usa las columnas reales de `sessions` (`max_speed_kmh`, `distance_km`, `high_intensity_km`,
 * `sprints`, `shots`, `passes`, `duration_minutes`) y aplica fallbacks limpios si
 * `max_shot_speed_kmh` o `time_with_ball_seconds` no están presentes aún.
 */
export function calculateFifaPlayerRatings(
  sessions = [],
  positionOrDate = 'MC',
  referenceDate = new Date()
) {
  let position = 'MC';
  let refInput = referenceDate;

  if (positionOrDate instanceof Date) {
    refInput = positionOrDate;
  } else if (typeof positionOrDate === 'string' && positionOrDate.trim()) {
    position = positionOrDate.trim().toUpperCase();
  }

  const ref = normalizeDate(refInput) || normalizeDate(new Date());

  const recent30d = sessions.filter((s) => {
    const d = normalizeDate(s.date || s.played_at || s.created_at);
    if (!d) return false;
    const diffDays = Math.floor((ref.getTime() - d.getTime()) / MS_PER_DAY);
    return diffDays >= 0 && diffDays <= 30;
  });

  const windowFallback = recent30d.length === 0 && sessions.length > 0;
  const scoped = recent30d.length > 0 ? recent30d : sessions;

  if (scoped.length === 0) {
    return {
      overall: 0,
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
  const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);

  const maxSpeeds = scoped.map((s) => Math.max(0, toFiniteNumber(s.max_speed_kmh)));
  const positiveSpeeds = maxSpeeds.filter((v) => v > 0);
  const avgMaxSpeedKmh = avg(positiveSpeeds.length ? positiveSpeeds : maxSpeeds);

  const avgDistanceKm = avg(scoped.map((s) => Math.max(0, toFiniteNumber(s.distance_km))));
  const avgHighIntensityKm = avg(
    scoped.map((s) => Math.max(0, toFiniteNumber(s.high_intensity_km)))
  );
  const avgSprints = avg(scoped.map((s) => Math.max(0, toFiniteNumber(s.sprints))));
  const avgShots = avg(scoped.map((s) => Math.max(0, toFiniteNumber(s.shots))));
  const avgPasses = avg(scoped.map((s) => Math.max(0, toFiniteNumber(s.passes))));

  // Velocidad de tiro: usar datos reales si existen, si no fallback limpio
  const realShotSpeeds = scoped.map((s) => getSessionShotSpeedKmh(s)).filter((v) => v > 0);
  const shotSpeedEstimated = realShotSpeeds.length === 0;
  const avgShotSpeedKmh = shotSpeedEstimated
    ? avgShots > 0 || avgMaxSpeedKmh > 0
      ? Math.round((64 + Math.min(24, avgMaxSpeedKmh * 0.55) + Math.min(12, avgShots * 1.4)) * 10) / 10
      : 0
    : avg(realShotSpeeds);

  // Posesión (segundos con balón): usar datos reales si existen, si no estimación limpia desde pases + tiros
  const realPossession = scoped
    .map((s) => getSessionPossessionSeconds(s))
    .filter((v) => v > 0);
  const possessionEstimated = realPossession.length === 0;
  const avgPossessionSeconds = possessionEstimated
    ? Math.round(avgPasses * 2.6 + avgShots * 2.0)
    : avg(realPossession);

  // 1. Ritmo (max_speed_kmh: 20 -> 50, 34 -> 99)
  const ritmo = scaleToRating(avgMaxSpeedKmh, 20, 34, 50, 99);

  // 2. Físico (distance_km + sprints + leve aporte de high_intensity_km)
  const distScore = scaleToRating(avgDistanceKm, 2.5, 10.5, 48, 99);
  const sprintScore = scaleToRating(avgSprints, 6, 34, 48, 99);
  const hiBonus = avgHighIntensityKm > 0 ? Math.min(4, avgHighIntensityKm * 1.8) : 0;
  const fisico =
    distScore > 0 || sprintScore > 0
      ? clampRating(distScore * 0.55 + sprintScore * 0.45 + hiBonus, 40, 99)
      : 0;

  // 3. Tiro (max_shot_speed_kmh + shots; si no hay velocidad de tiro real, mayor peso a shots)
  const shotsVolScore = scaleToRating(avgShots, 1, 10, 48, 99);
  const shotSpeedScore = scaleToRating(avgShotSpeedKmh, 62, 112, 50, 99);
  const tiro = shotSpeedEstimated
    ? avgShots > 0
      ? clampRating(shotsVolScore * 0.72 + shotSpeedScore * 0.28, 40, 95)
      : 0
    : clampRating(shotSpeedScore * 0.6 + shotsVolScore * 0.4, 40, 99);

  // 4. Pase (passes: 12 -> 50, 72 -> 99)
  const pase = scaleToRating(avgPasses, 12, 72, 50, 99);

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
          posesion * weights.posesion,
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
        opponent: resolveSessionOpponent(session),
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
