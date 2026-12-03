/**
 * Helper compartido de Gemini API + cálculo determinista de métricas reales de juego.
 * Usado por `footbar-sync` (auto-análisis) y `analyze-session` (re-análisis bajo demanda).
 */

const GEMINI_API_URL =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

export interface DetectedPhase {
  phase: string;
  time_range: string;
  summary: string;
}

export interface RealMetrics {
  duration_minutes: number;
  distance_km: number;
  high_intensity_km: number;
  sprints: number;
  balls_played: number;
  intensity_m_min: number;
}

export interface SessionAiAnalysis {
  headline: string;
  real_match_summary: string;
  active_block_indices: string[];
  detected_phases: DetectedPhase[];
  positives: string[];
  warnings: string[];
  negatives: string[];
  tactical_tip: string;
  recovery_tip: string;
  real_metrics?: RealMetrics;
  analyzed_at: string;
}

export interface SessionForAi {
  id?: string;
  footbar_session_id?: string | null;
  date?: string | null;
  title?: string | null;
  type?: string | null;
  duration_minutes?: number | null;
  distance_km?: number | null;
  high_intensity_km?: number | null;
  sprints?: number | null;
  max_speed_kmh?: number | null;
  max_shot_speed_kmh?: number | null;
  time_with_ball_seconds?: number | null;
  passes?: number | null;
  shots?: number | null;
  workload_score?: number | null;
  opponent?: string | null;
  position?: string | null;
  is_starter?: boolean | null;
  surface?: string | null;
  goals?: number | null;
  assists?: number | null;
  rpe?: number | null;
  notes?: string | null;
  raw_json?: Record<string, unknown> | null;
}

function toFiniteNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function round(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function normalizeSeriesMap(rawSeries: unknown): Map<string, number> {
  const map = new Map<string, number>();
  if (!rawSeries || typeof rawSeries !== 'object') return map;

  if (Array.isArray(rawSeries)) {
    rawSeries.forEach((entry, idx) => {
      if (typeof entry === 'number' && Number.isFinite(entry)) {
        map.set(String(idx), entry);
      } else if (Array.isArray(entry) && entry.length >= 2) {
        const key = String(entry[0]);
        const val = toFiniteNumber(entry[1], NaN);
        if (Number.isFinite(val)) map.set(key, val);
      } else if (entry && typeof entry === 'object') {
        const rec = entry as Record<string, unknown>;
        const key = String(rec.timestamp ?? rec.time ?? rec.date ?? idx);
        const val = toFiniteNumber(rec.value ?? rec.distance ?? rec.count, NaN);
        if (Number.isFinite(val)) map.set(key, val);
      }
    });
    return map;
  }

  for (const [key, value] of Object.entries(rawSeries as Record<string, unknown>)) {
    const num = toFiniteNumber(value, NaN);
    if (Number.isFinite(num)) {
      map.set(key, num);
    }
  }
  return map;
}

function lookupSeriesValue(seriesMap: Map<string, number>, key: string): number | null {
  if (seriesMap.has(key)) {
    return seriesMap.get(key) ?? null;
  }
  // Fallback: comparar por timestamp en ms si el formato ISO difiere ligeramente
  const targetMs = Date.parse(key);
  if (!Number.isNaN(targetMs)) {
    for (const [k, v] of seriesMap.entries()) {
      const kMs = Date.parse(k);
      if (!Number.isNaN(kMs) && Math.abs(kMs - targetMs) < 1500) {
        return v;
      }
    }
  }
  return null;
}

/**
 * Calcula de forma determinista `real_metrics` filtrando los bloques de 5 minutos
 * identificados por Gemini en `active_block_indices`.
 * Si no hay `distance_5min` o `active_block_indices` está vacío, devuelve `undefined`.
 */
export function computeDeterministicRealMetrics(
  session: SessionForAi,
  activeBlockIndices: string[],
): RealMetrics | undefined {
  const rawJson = session.raw_json;
  if (!rawJson || typeof rawJson !== 'object') return undefined;
  if (!Array.isArray(activeBlockIndices) || activeBlockIndices.length === 0) {
    return undefined;
  }

  const distanceMap = normalizeSeriesMap(rawJson.distance_5min);
  if (distanceMap.size === 0) return undefined;

  const sprintsMap = normalizeSeriesMap(rawJson.sprints_count_5min);
  const ballsMap = normalizeSeriesMap(rawJson.balls_played_5min);

  // Deduplicar índices activos manteniendo el orden
  const uniqueKeys = Array.from(
    new Set(activeBlockIndices.map((k) => String(k).trim()).filter(Boolean)),
  );

  let matchedBlocks = 0;
  let totalDistanceMeters = 0;
  let totalSprints = 0;
  let totalBallsPlayed = 0;

  for (const key of uniqueKeys) {
    const dist = lookupSeriesValue(distanceMap, key);
    if (dist === null) continue;

    matchedBlocks += 1;
    totalDistanceMeters += Math.max(0, dist);

    const sp = lookupSeriesValue(sprintsMap, key);
    if (sp !== null) {
      totalSprints += Math.max(0, sp);
    }

    const bp = lookupSeriesValue(ballsMap, key);
    if (bp !== null) {
      totalBallsPlayed += Math.max(0, bp);
    }
  }

  if (matchedBlocks === 0) return undefined;

  const duration_minutes = matchedBlocks * 5;
  const distance_km = round(totalDistanceMeters / 1000, 2);

  const sessionTotalDistanceKm = Math.max(0, toFiniteNumber(session.distance_km));
  const sessionTotalSprints = Math.max(0, toFiniteNumber(session.sprints));
  const sessionHighIntensityKm = Math.max(0, toFiniteNumber(session.high_intensity_km));

  // Si no existía sprints_count_5min, estimamos sprints reales de forma proporcional a la distancia activa
  const hasSprintsSeries = sprintsMap.size > 0;
  const sprints = hasSprintsSeries
    ? Math.round(totalSprints)
    : sessionTotalDistanceKm > 0
      ? Math.round(
          sessionTotalSprints * Math.min(1, distance_km / sessionTotalDistanceKm),
        )
      : Math.round(sessionTotalSprints);

  // Alta intensidad proporcional a los sprints activos (o distancia activa si no hay sprints)
  const hiRatio =
    hasSprintsSeries && sessionTotalSprints > 0
      ? Math.min(1, sprints / sessionTotalSprints)
      : sessionTotalDistanceKm > 0
        ? Math.min(1, distance_km / sessionTotalDistanceKm)
        : 0;
  const high_intensity_km = round(sessionHighIntensityKm * hiRatio, 2);

  const balls_played = Math.round(totalBallsPlayed);
  const intensity_m_min =
    duration_minutes > 0 ? round(totalDistanceMeters / duration_minutes, 1) : 0;

  return {
    duration_minutes,
    distance_km,
    high_intensity_km,
    sprints,
    balls_played,
    intensity_m_min,
  };
}

function sanitizeStringArray(value: unknown, maxItems = 5): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean)
    .slice(0, maxItems);
}

function sanitizeDetectedPhases(value: unknown): DetectedPhase[] {
  if (!Array.isArray(value)) return [];
  const phases: DetectedPhase[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const phase = typeof rec.phase === 'string' ? rec.phase.trim() : '';
    const time_range = typeof rec.time_range === 'string' ? rec.time_range.trim() : '';
    const summary = typeof rec.summary === 'string' ? rec.summary.trim() : '';
    if (phase || summary) {
      phases.push({
        phase: phase || 'Tramo',
        time_range: time_range || '—',
        summary: summary || '',
      });
    }
  }
  return phases.slice(0, 8);
}

function buildCompactSessionContext(s: SessionForAi) {
  return {
    date: s.date ?? null,
    type: s.type ?? 'Partido',
    title: s.title ?? null,
    opponent: s.opponent ?? null,
    position: s.position ?? null,
    is_starter: s.is_starter ?? null,
    surface: s.surface ?? null,
    duration_minutes: s.duration_minutes ?? 0,
    distance_km: s.distance_km ?? 0,
    high_intensity_km: s.high_intensity_km ?? 0,
    sprints: s.sprints ?? 0,
    max_speed_kmh: s.max_speed_kmh ?? 0,
    max_shot_speed_kmh: s.max_shot_speed_kmh ?? 0,
    time_with_ball_seconds: s.time_with_ball_seconds ?? 0,
    passes: s.passes ?? 0,
    shots: s.shots ?? 0,
    goals: s.goals ?? 0,
    assists: s.assists ?? 0,
    rpe: s.rpe ?? null,
    workload_score: s.workload_score ?? 0,
    notes: s.notes ?? null,
  };
}

/**
 * Llama a Gemini 2.5 Flash para analizar una sesión y devuelve el objeto `SessionAiAnalysis`
 * enriquecido con `real_metrics` calculado de forma determinista y `analyzed_at`.
 * Si falta `GEMINI_API_KEY` o ocurre cualquier error, devuelve `null` con `console.warn`.
 */
export async function generateSessionAiAnalysis(
  session: SessionForAi,
  recentSameTypeSessions: SessionForAi[] = [],
): Promise<SessionAiAnalysis | null> {
  const apiKey = Deno.env.get('GEMINI_API_KEY')?.trim();
  if (!apiKey) {
    console.warn(
      '[gemini] GEMINI_API_KEY no configurada. Se omite el análisis IA sin interrumpir la sincronización.',
    );
    return null;
  }

  const rawJson = session.raw_json && typeof session.raw_json === 'object' ? session.raw_json : null;

  const systemInstruction = [
    'Eres un analista táctico de fútbol y preparador físico de alto rendimiento en España.',
    'Hablas en español de España, de tú a tú, con tono directo, realista, constructivo y exigente (nada de adulación vacía ni frases genéricas).',
    'Adapta el criterio obligatoriamente según si la sesión es Partido o Entrenamiento:',
    '- En Partido evalúa competitividad, gestión de esfuerzo entre 1.ª y 2.ª parte, impacto real (goles, asistencias, tiros, pases, intensidad) y si fue titular o suplente (is_starter).',
    '- En Entrenamiento evalúa ritmo por minuto, calidad de sprints, carga neuromuscular y transferencia al partido, sin penalizar que el volumen total sea menor que un partido.',
    'Ten en cuenta SIEMPRE todos los campos manuales cuando existan: opponent (rival), is_starter (titular/suplente), position (ej. CAD, CAI, MC, DC...), surface (césped artificial/natural/sala/tierra), goals, assists, rpe (1-10) y notes.',
    'Si notes menciona cualquier molestia, dolor, pinchazo, sobrecarga o lesión, destácalo obligatoriamente en warnings y adapta recovery_tip.',
    'Si existen series por bloques de 5 minutos en raw_json (distance_5min, sprints_count_5min, balls_played_5min):',
    '- Analiza los bloques cronológicamente para separar Calentamiento, 1.ª Parte, Descanso (bloques con ~0 m o caída brusca), 2.ª Parte y Final/vuelta a la calma.',
    '- Devuelve en active_block_indices ÚNICAMENTE las claves exactas (timestamps exactos tal cual aparecen en distance_5min) correspondientes al tiempo REAL de juego/entrenamiento efectivo (excluyendo calentamiento previo, descanso/parón largo y tiempo muerto final).',
    '- Si no existe distance_5min en raw_json, devuelve active_block_indices como array vacío [] y detected_phases como [].',
    'Devuelve ESTRICTAMENTE un objeto JSON válido con estas claves exactas:',
    '{',
    '  "headline": "Resumen directo en 1 frase del rendimiento real",',
    '  "real_match_summary": "Lectura breve separando calentamiento/descanso del tiempo real de juego",',
    '  "active_block_indices": ["2026-12-02T09:36:51.483000Z"],',
    '  "detected_phases": [',
    '    { "phase": "Calentamiento | 1.ª Parte | Descanso | 2.ª Parte | Final", "time_range": "09:11 - 09:31", "summary": "Breve lectura de ese tramo" }',
    '  ],',
    '  "positives": ["Punto fuerte concreto con dato"],',
    '  "warnings": ["Aviso de fatiga, RPE, superficie o gestión de esfuerzo"],',
    '  "negatives": ["Aspecto concreto a mejorar con dato"],',
    '  "tactical_tip": "Consejo táctico/físico accionable para la próxima sesión",',
    '  "recovery_tip": "Recomendación breve de recuperación según carga, superficie y RPE"',
    '}',
  ].join('\n');

  const userPayload = {
    session_to_analyze: {
      ...buildCompactSessionContext(session),
      raw_json: rawJson
        ? {
            start_date: rawJson.start_date ?? null,
            stop_date: rawJson.stop_date ?? null,
            duration: rawJson.duration ?? null,
            playing_time: rawJson.playing_time ?? null,
            match_type: rawJson.match_type ?? null,
            position: rawJson.position ?? null,
            own_score: rawJson.own_score ?? null,
            opponent_score: rawJson.opponent_score ?? null,
            acceleration_count: rawJson.acceleration_count ?? null,
            deceleration_count: rawJson.deceleration_count ?? null,
            footbar_load: rawJson.footbar_load ?? null,
            distance_5min: rawJson.distance_5min ?? null,
            sprints_count_5min: rawJson.sprints_count_5min ?? null,
            balls_played_5min: rawJson.balls_played_5min ?? null,
          }
        : null,
    },
    recent_same_type_sessions: recentSameTypeSessions
      .slice(0, 5)
      .map(buildCompactSessionContext),
  };

  try {
    const response = await fetch(`${GEMINI_API_URL}?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: systemInstruction }],
        },
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Analiza esta sesión de NicoStats comparándola con las sesiones recientes del mismo tipo:\n${JSON.stringify(userPayload)}`,
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.4,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.warn(
        `[gemini] Error HTTP ${response.status} al generar análisis IA: ${errorText.slice(0, 300)}`,
      );
      return null;
    }

    const result = await response.json();
    const rawText =
      result?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text ?? '')
        .join('')
        .trim() ?? '';

    if (!rawText) {
      console.warn('[gemini] Respuesta vacía de Gemini API.');
      return null;
    }

    const cleanedText = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(cleanedText);
    } catch (parseErr) {
      console.warn(
        '[gemini] No se pudo parsear el JSON devuelto por Gemini:',
        parseErr instanceof Error ? parseErr.message : String(parseErr),
      );
      return null;
    }

    const active_block_indices = Array.isArray(parsed.active_block_indices)
      ? parsed.active_block_indices
          .map((item) => String(item).trim())
          .filter(Boolean)
      : [];

    const real_metrics = computeDeterministicRealMetrics(session, active_block_indices);

    const analysis: SessionAiAnalysis = {
      headline:
        typeof parsed.headline === 'string' && parsed.headline.trim()
          ? parsed.headline.trim()
          : 'Análisis completado.',
      real_match_summary:
        typeof parsed.real_match_summary === 'string'
          ? parsed.real_match_summary.trim()
          : '',
      active_block_indices,
      detected_phases: sanitizeDetectedPhases(parsed.detected_phases),
      positives: sanitizeStringArray(parsed.positives, 5),
      warnings: sanitizeStringArray(parsed.warnings, 5),
      negatives: sanitizeStringArray(parsed.negatives, 5),
      tactical_tip:
        typeof parsed.tactical_tip === 'string' ? parsed.tactical_tip.trim() : '',
      recovery_tip:
        typeof parsed.recovery_tip === 'string' ? parsed.recovery_tip.trim() : '',
      ...(real_metrics ? { real_metrics } : {}),
      analyzed_at: new Date().toISOString(),
    };

    return analysis;
  } catch (err) {
    console.warn(
      '[gemini] Error de red o excepción llamando a Gemini API:',
      err instanceof Error ? err.message : String(err),
    );
    return null;
  }
}
