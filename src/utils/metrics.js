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

  for (const session of sessions) {
    const sessionDate = normalizeDate(session.date || session.played_at || session.created_at);
    if (!sessionDate) continue;

    const diffDays = Math.floor((ref.getTime() - sessionDate.getTime()) / MS_PER_DAY);
    if (diffDays < 0 || diffDays >= 28) continue;

    const load = getSessionWorkload(session);
    chronicTotal28d += load;
    chronicSessions += 1;

    if (diffDays < 7) {
      acuteLoad += load;
      acuteSessions += 1;
    }
  }

  const chronicLoadWeeklyAvg = chronicTotal28d / 4;
  const ratio =
    chronicLoadWeeklyAvg > 0
      ? Math.round((acuteLoad / chronicLoadWeeklyAvg) * 100) / 100
      : 0;

  let zone = 'no_data';
  let zoneLabel = 'Sin datos suficientes';
  let recommendation =
    'Sincroniza o registra sesiones en los últimos 28 días para calcular tu estado de forma y recibir recomendaciones de carga.';

  if (chronicTotal28d > 0) {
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
