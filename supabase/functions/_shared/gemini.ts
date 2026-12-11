/**
 * Helper compartido de Gemini API + cálculo determinista de métricas reales de juego,
 * estadísticas por fase y comparativa 1.ª vs 2.ª parte.
 * Usado por `footbar-sync` (auto-análisis) y `analyze-session` (re-análisis bajo demanda).
 */

const GEMINI_API_URL =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent';

const DEFAULT_TIMEZONE = 'Europe/Madrid';

export interface NormalizedBlock {
  index: number;
  rawKey: string;
  timestampMs: number | null;
  localTime: string;
  minutesOfDay: number;
  distanceMeters: number;
  highIntensityMeters: number;
  sprints: number;
  ballsPlayed: number;
}

export interface NormalizedBlocksResult {
  blocks: NormalizedBlock[];
  hasHighIntensitySeries: boolean;
  hasSprintsSeries: boolean;
  hasBallsSeries: boolean;
}

export interface PhaseStats {
  duration_minutes: number;
  distance_km: number;
  high_intensity_km: number;
  intensity_m_min: number;
  sprints: number;
  balls_played: number;
}

export interface DetectedPhase {
  phase: string;
  is_playing_time: boolean;
  time_range: string;
  block_indices: number[];
  summary: string;
  stats?: PhaseStats;
}

export interface HalfSummary {
  time_range: string;
  duration_minutes: number;
  distance_km: number;
  high_intensity_km: number;
  intensity_m_min: number;
  sprints: number;
  balls_played: number;
  summary: string;
}

export interface HalvesComparisonDiff {
  duration_minutes: number;
  distance_km: number;
  high_intensity_km: number;
  intensity_m_min: number;
  sprints: number;
  balls_played: number;
  pace_change_pct: number;
  intensity_pct: number;
}

export interface HalvesComparison {
  first_half: HalfSummary;
  second_half: HalfSummary;
  diff: HalvesComparisonDiff;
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
  active_block_indices: number[];
  detected_phases: DetectedPhase[];
  positives: string[];
  warnings: string[];
  negatives: string[];
  tactical_tip: string;
  recovery_tip: string;
  real_metrics?: RealMetrics;
  halves_comparison?: HalvesComparison;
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

interface RawSeriesEntry {
  rawKey: string;
  timestampMs: number | null;
  numericKey: number | null;
  value: number;
  highIntensity: number;
  hasHighIntensity: boolean;
  originalOrder: number;
}

function toFiniteNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function round(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function pad2(n: number): string {
  return String(Math.floor(Math.abs(n))).padStart(2, '0');
}

function formatMinutesOfDay(minutes: number): string {
  const normalized = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

function parseClockToMinutes(text: string): number | null {
  const m = text.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 24 || min < 0 || min > 59) {
    return null;
  }
  return (h % 24) * 60 + min;
}

function formatTimestampToMadridClock(ms: number): { localTime: string; minutesOfDay: number } {
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: DEFAULT_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(new Date(ms));
    const hRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const mRaw = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    const h = Number.isFinite(hRaw) ? hRaw % 24 : 0;
    const m = Number.isFinite(mRaw) ? mRaw % 60 : 0;
    return {
      localTime: `${pad2(h)}:${pad2(m)}`,
      minutesOfDay: h * 60 + m,
    };
  } catch {
    const d = new Date(ms);
    const h = d.getUTCHours();
    const m = d.getUTCMinutes();
    return {
      localTime: `${pad2(h)}:${pad2(m)}`,
      minutesOfDay: h * 60 + m,
    };
  }
}

function parseTimestampMs(rawKey: string): number | null {
  const trimmed = rawKey.trim();
  if (!trimmed) return null;

  // Epoch numérico en segundos o milisegundos (evitar confundir índices pequeños 0..9999)
  if (/^\d{10,13}$/.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num)) {
      return trimmed.length <= 10 ? num * 1000 : num;
    }
  }

  // Cadenas tipo fecha ISO o YYYY-MM-DD HH:MM:SS
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const ms = Date.parse(trimmed);
    if (!Number.isNaN(ms)) return ms;
  }

  return null;
}

function extractExplicitIsoOffsetMinutes(rawKey: string): number | null {
  // Si el ISO tiene offset explícito distinto de Z (ej. 2026-12-02T19:29:51+01:00),
  // respetamos directamente la hora local que venía grabada en el propio string.
  const match = rawKey
    .trim()
    .match(/^\d{4}-\d{2}-\d{2}[T\s](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?([+-]\d{2}:?\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return (h % 24) * 60 + (m % 60);
}

function resolveBlockClock(
  rawKey: string,
  timestampMs: number | null,
  startDateStr: string | null,
  blockIdx: number,
): { localTime: string; minutesOfDay: number } {
  // 1. Clave ya es "HH:MM"
  const directClock = parseClockToMinutes(rawKey);
  if (directClock !== null) {
    return {
      localTime: formatMinutesOfDay(directClock),
      minutesOfDay: directClock,
    };
  }

  // 2. Clave ISO con offset horario local explícito (+01:00, +02:00, etc.)
  const explicitIsoMin = extractExplicitIsoOffsetMinutes(rawKey);
  if (explicitIsoMin !== null) {
    return {
      localTime: formatMinutesOfDay(explicitIsoMin),
      minutesOfDay: explicitIsoMin,
    };
  }

  // 3. Timestamp válido (UTC Z o epoch) -> hora local Europe/Madrid
  if (timestampMs !== null) {
    return formatTimestampToMadridClock(timestampMs);
  }

  // 4. Derivar desde raw_json.start_date + blockIdx * 5 min
  if (startDateStr) {
    const startExplicitMin = extractExplicitIsoOffsetMinutes(startDateStr);
    if (startExplicitMin !== null) {
      const m = (startExplicitMin + blockIdx * 5) % 1440;
      return {
        localTime: formatMinutesOfDay(m),
        minutesOfDay: m,
      };
    }
    const startMs = Date.parse(startDateStr);
    if (!Number.isNaN(startMs)) {
      return formatTimestampToMadridClock(startMs + blockIdx * 5 * 60_000);
    }
  }

  // 5. Fallback limpio por offset relativo de 5 minutos
  const fallbackMin = (blockIdx * 5) % 1440;
  return {
    localTime: formatMinutesOfDay(fallbackMin),
    minutesOfDay: fallbackMin,
  };
}

function extractNumericValue(rawVal: unknown): number | null {
  if (rawVal === null || rawVal === undefined || rawVal === '') return null;
  if (typeof rawVal === 'number') {
    return Number.isFinite(rawVal) ? rawVal : null;
  }
  if (typeof rawVal === 'string') {
    const cleaned = rawVal.trim().replace(',', '.');
    if (!cleaned) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  if (typeof rawVal === 'object' && !Array.isArray(rawVal)) {
    const rec = rawVal as Record<string, unknown>;
    const candidate =
      rec.sprints_count ??
      rec.balls_played ??
      rec.distance ??
      rec.distance_m ??
      rec.value ??
      rec.meters ??
      rec.count ??
      rec.sprints ??
      rec.balls ??
      rec.y ??
      rec.total;
    if (candidate !== undefined) {
      return extractNumericValue(candidate);
    }
  }
  return null;
}

function extractDistanceBlockValues(
  rawVal: unknown,
): { value: number; highIntensity: number; hasHighIntensity: boolean } | null {
  if (rawVal && typeof rawVal === 'object' && !Array.isArray(rawVal)) {
    const rec = rawVal as Record<string, unknown>;
    const hasZoneFields =
      rec.low !== undefined || rec.normal !== undefined || rec.high !== undefined;
    if (hasZoneFields) {
      const low = Math.max(0, toFiniteNumber(rec.low, 0));
      const normal = Math.max(0, toFiniteNumber(rec.normal, 0));
      const high = Math.max(0, toFiniteNumber(rec.high, 0));
      return {
        value: low + normal + high,
        highIntensity: high,
        hasHighIntensity: true,
      };
    }
  }

  const fallbackVal = extractNumericValue(rawVal);
  if (fallbackVal === null) return null;
  return {
    value: Math.max(0, fallbackVal),
    highIntensity: 0,
    hasHighIntensity: false,
  };
}

function unwrapSeriesInput(rawSeries: unknown): unknown {
  if (typeof rawSeries === 'string') {
    const trimmed = rawSeries.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return null;
      }
    }
    return null;
  }
  if (rawSeries && typeof rawSeries === 'object' && !Array.isArray(rawSeries)) {
    const rec = rawSeries as Record<string, unknown>;
    const keys = Object.keys(rec);
    if (keys.length === 1 && ['data', 'values', 'results', 'series', 'items'].includes(keys[0])) {
      return rec[keys[0]];
    }
  }
  return rawSeries;
}

function parseRawSeriesEntries(
  rawSeriesInput: unknown,
  mode: 'distance' | 'scalar' = 'scalar',
): RawSeriesEntry[] {
  const rawSeries = unwrapSeriesInput(rawSeriesInput);
  if (!rawSeries || typeof rawSeries !== 'object') return [];

  const entries: RawSeriesEntry[] = [];

  const extract = (
    rawVal: unknown,
  ): { value: number; highIntensity: number; hasHighIntensity: boolean } | null => {
    if (mode === 'distance') {
      return extractDistanceBlockValues(rawVal);
    }
    const val = extractNumericValue(rawVal);
    if (val === null) return null;
    return {
      value: Math.max(0, val),
      highIntensity: 0,
      hasHighIntensity: false,
    };
  };

  if (Array.isArray(rawSeries)) {
    rawSeries.forEach((item, idx) => {
      if (typeof item === 'number' || typeof item === 'string') {
        const extracted = extract(item);
        if (extracted !== null) {
          entries.push({
            rawKey: String(idx),
            timestampMs: null,
            numericKey: idx,
            value: extracted.value,
            highIntensity: extracted.highIntensity,
            hasHighIntensity: extracted.hasHighIntensity,
            originalOrder: idx,
          });
        }
        return;
      }

      if (Array.isArray(item) && item.length >= 2) {
        const keyStr = String(item[0] ?? idx).trim();
        const extracted = extract(item[1]);
        if (extracted !== null) {
          const tsMs = parseTimestampMs(keyStr);
          const numKey = tsMs === null && /^-?\d+(?:\.\d+)?$/.test(keyStr) ? Number(keyStr) : null;
          entries.push({
            rawKey: keyStr,
            timestampMs: tsMs,
            numericKey: numKey,
            value: extracted.value,
            highIntensity: extracted.highIntensity,
            hasHighIntensity: extracted.hasHighIntensity,
            originalOrder: idx,
          });
        }
        return;
      }

      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        const keyCandidate =
          rec.index ??
          rec.timestamp ??
          rec.time ??
          rec.date ??
          rec.start_date ??
          rec.start_time ??
          rec.datetime ??
          rec.t ??
          rec.x ??
          rec.minute ??
          rec.min ??
          idx;
        const keyStr = String(keyCandidate).trim();
        const extracted = extract(rec);
        if (extracted !== null) {
          const tsMs = parseTimestampMs(keyStr);
          const numKey = tsMs === null && /^-?\d+(?:\.\d+)?$/.test(keyStr) ? Number(keyStr) : null;
          entries.push({
            rawKey: keyStr,
            timestampMs: tsMs,
            numericKey: numKey,
            value: extracted.value,
            highIntensity: extracted.highIntensity,
            hasHighIntensity: extracted.hasHighIntensity,
            originalOrder: idx,
          });
        }
      }
    });
  } else {
    let idx = 0;
    for (const [key, rawVal] of Object.entries(rawSeries as Record<string, unknown>)) {
      const extracted = extract(rawVal);
      if (extracted !== null) {
        const keyStr = String(key).trim();
        const tsMs = parseTimestampMs(keyStr);
        const numKey = tsMs === null && /^-?\d+(?:\.\d+)?$/.test(keyStr) ? Number(keyStr) : null;
        entries.push({
          rawKey: keyStr,
          timestampMs: tsMs,
          numericKey: numKey,
          value: extracted.value,
          highIntensity: extracted.highIntensity,
          hasHighIntensity: extracted.hasHighIntensity,
          originalOrder: idx,
        });
      }
      idx += 1;
    }
  }

  if (entries.length <= 1) return entries;

  const allHaveTimestamp = entries.every((e) => e.timestampMs !== null);
  if (allHaveTimestamp) {
    return entries.sort((a, b) => (a.timestampMs ?? 0) - (b.timestampMs ?? 0));
  }

  const allHaveNumericKey = entries.every((e) => e.numericKey !== null);
  if (allHaveNumericKey) {
    return entries.sort((a, b) => (a.numericKey ?? 0) - (b.numericKey ?? 0));
  }

  return entries.sort((a, b) => a.originalOrder - b.originalOrder);
}

function lookupAlignedValue(
  target: { rawKey: string; timestampMs: number | null; localTime: string; index: number },
  seriesEntries: RawSeriesEntry[],
  seriesClocks: string[],
  exactMap: Map<string, number>,
  totalPrimaryBlocks: number,
  selector: (entry: RawSeriesEntry) => number = (entry) => entry.value,
): number {
  if (seriesEntries.length === 0) return 0;

  // 1. Coincidencia exacta por clave original ("index" / timestamp ISO)
  if (exactMap.has(target.rawKey)) {
    return exactMap.get(target.rawKey) ?? 0;
  }

  // 2. Coincidencia por timestamp dentro de ±60 segundos
  const seriesHasTimestamps = seriesEntries.some((e) => e.timestampMs !== null);
  if (target.timestampMs !== null && seriesHasTimestamps) {
    let bestVal: number | null = null;
    let bestDiff = 60_001;
    for (const entry of seriesEntries) {
      if (entry.timestampMs === null) continue;
      const diff = Math.abs(entry.timestampMs - target.timestampMs);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestVal = selector(entry);
      }
    }
    if (bestVal !== null) return bestVal;
    // Si ambas series usan timestamps/index ISO y no coincide ninguno, devolver 0 (nunca desplazar por posición)
    return 0;
  }

  // 3. Coincidencia por hora local "HH:MM"
  if (seriesHasTimestamps || seriesEntries.some((e) => parseClockToMinutes(e.rawKey) !== null)) {
    const clockIdx = seriesClocks.indexOf(target.localTime);
    if (clockIdx !== -1) {
      return selector(seriesEntries[clockIdx]);
    }
    if (seriesEntries.length !== totalPrimaryBlocks) {
      return 0;
    }
  }

  // 4. Respaldo posicional por índice (solo arrays numéricos o series sin claves horarias)
  if (target.index < seriesEntries.length) {
    return selector(seriesEntries[target.index]);
  }

  return 0;
}

/**
 * Normaliza `raw_json.distance_5min`, `sprints_count_5min` y `balls_played_5min`
 * (formato Footbar v2 `{ index, low, normal, high }`, `{ index, sprints_count }`,
 * `{ index, balls_played }`, así como formatos legados) a una lista ordenada de
 * bloques con índice entero `0..N-1`, hora local `HH:MM`, distancia en metros,
 * alta intensidad en metros, sprints y balones.
 */
export function normalizeFiveMinBlocks(session: SessionForAi): NormalizedBlocksResult {
  const rawJson = session.raw_json;
  if (!rawJson || typeof rawJson !== 'object') {
    return {
      blocks: [],
      hasHighIntensitySeries: false,
      hasSprintsSeries: false,
      hasBallsSeries: false,
    };
  }

  const startDateStr =
    typeof rawJson.start_date === 'string' && rawJson.start_date.trim()
      ? rawJson.start_date.trim()
      : null;

  const distEntries = parseRawSeriesEntries(rawJson.distance_5min, 'distance');
  const sprintsEntries = parseRawSeriesEntries(rawJson.sprints_count_5min, 'scalar');
  const ballsEntries = parseRawSeriesEntries(rawJson.balls_played_5min, 'scalar');

  const primaryEntries =
    distEntries.length > 0
      ? distEntries
      : sprintsEntries.length > 0
        ? sprintsEntries
        : ballsEntries;

  if (primaryEntries.length === 0) {
    return {
      blocks: [],
      hasHighIntensitySeries: false,
      hasSprintsSeries: false,
      hasBallsSeries: false,
    };
  }

  const hasHighIntensitySeries = distEntries.some((e) => e.hasHighIntensity);

  // Comprobar si distance_5min viniera en km en vez de metros (Footbar v2 siempre devuelve
  // low/normal/high en metros, pero protegemos contra formatos antiguos en km).
  let distanceScale = 1;
  if (distEntries.length > 0 && !hasHighIntensitySeries) {
    const sumDist = distEntries.reduce((acc, e) => acc + e.value, 0);
    const maxDist = distEntries.reduce((acc, e) => Math.max(acc, e.value), 0);
    const sessionDistKm = Math.max(0, toFiniteNumber(session.distance_km));
    if (
      sumDist > 0 &&
      maxDist < 3 &&
      sessionDistKm > 0.5 &&
      sumDist <= sessionDistKm * 1.5
    ) {
      distanceScale = 1000;
    }
  }

  // Cruce por clave "index" mediante Map para que nunca se desfasen aunque un array sea más corto
  const distMap = new Map<string, number>(
    distEntries.map((e) => [e.rawKey, e.value * distanceScale]),
  );
  const highIntensityMap = new Map<string, number>(
    distEntries.map((e) => [e.rawKey, e.highIntensity * distanceScale]),
  );
  const sprintsMap = new Map<string, number>(
    sprintsEntries.map((e) => [e.rawKey, e.value]),
  );
  const ballsMap = new Map<string, number>(
    ballsEntries.map((e) => [e.rawKey, e.value]),
  );

  const distClocks = distEntries.map(
    (e, idx) => resolveBlockClock(e.rawKey, e.timestampMs, startDateStr, idx).localTime,
  );
  const sprintsClocks = sprintsEntries.map(
    (e, idx) => resolveBlockClock(e.rawKey, e.timestampMs, startDateStr, idx).localTime,
  );
  const ballsClocks = ballsEntries.map(
    (e, idx) => resolveBlockClock(e.rawKey, e.timestampMs, startDateStr, idx).localTime,
  );

  const blocks: NormalizedBlock[] = primaryEntries.map((entry, idx) => {
    const clock = resolveBlockClock(entry.rawKey, entry.timestampMs, startDateStr, idx);
    const target = {
      rawKey: entry.rawKey,
      timestampMs: entry.timestampMs,
      localTime: clock.localTime,
      index: idx,
    };

    const distanceMeters =
      distEntries.length > 0
        ? distEntries === primaryEntries
          ? Math.max(0, entry.value * distanceScale)
          : lookupAlignedValue(
              target,
              distEntries,
              distClocks,
              distMap,
              primaryEntries.length,
              (e) => e.value * distanceScale,
            )
        : 0;

    const highIntensityMeters =
      distEntries.length > 0
        ? distEntries === primaryEntries
          ? Math.max(0, entry.highIntensity * distanceScale)
          : lookupAlignedValue(
              target,
              distEntries,
              distClocks,
              highIntensityMap,
              primaryEntries.length,
              (e) => e.highIntensity * distanceScale,
            )
        : 0;

    const sprints =
      sprintsEntries.length > 0
        ? sprintsEntries === primaryEntries
          ? Math.max(0, entry.value)
          : lookupAlignedValue(target, sprintsEntries, sprintsClocks, sprintsMap, primaryEntries.length)
        : 0;

    const ballsPlayed =
      ballsEntries.length > 0
        ? ballsEntries === primaryEntries
          ? Math.max(0, entry.value)
          : lookupAlignedValue(target, ballsEntries, ballsClocks, ballsMap, primaryEntries.length)
        : 0;

    return {
      index: idx,
      rawKey: entry.rawKey,
      timestampMs: entry.timestampMs,
      localTime: clock.localTime,
      minutesOfDay: clock.minutesOfDay,
      distanceMeters: round(Math.max(0, distanceMeters), 1),
      highIntensityMeters: round(Math.max(0, highIntensityMeters), 1),
      sprints: Math.max(0, Math.round(sprints)),
      ballsPlayed: Math.max(0, Math.round(ballsPlayed)),
    };
  });

  return {
    blocks,
    hasHighIntensitySeries,
    hasSprintsSeries: sprintsEntries.length > 0,
    hasBallsSeries: ballsEntries.length > 0,
  };
}

function formatBlocksForPrompt(blocks: NormalizedBlock[]): string[] {
  return blocks.map(
    (b) =>
      `[${b.index}] ${b.localTime} | dist: ${Math.round(b.distanceMeters)}m (alta: ${Math.round(b.highIntensityMeters)}m) | sprints: ${b.sprints} | balones: ${b.ballsPlayed}`,
  );
}

function parseBlockIndexItem(item: unknown, blocks: NormalizedBlock[]): number | null {
  if (typeof item === 'number' && Number.isInteger(item)) {
    return item >= 0 && item < blocks.length ? item : null;
  }

  const str = String(item ?? '').trim();
  if (!str) return null;

  // Entero directo o con corchetes: "2", "[2]"
  const intMatch = str.match(/^\[?(\d+)\]?$/);
  if (intMatch) {
    const idx = Number(intMatch[1]);
    if (Number.isInteger(idx) && idx >= 0 && idx < blocks.length) {
      return idx;
    }
  }

  // Coincidencia exacta por rawKey
  const byKey = blocks.find((b) => b.rawKey === str);
  if (byKey) return byKey.index;

  // Coincidencia por hora local "HH:MM"
  const clockMin = parseClockToMinutes(str);
  if (clockMin !== null) {
    const clockStr = formatMinutesOfDay(clockMin);
    const byClock = blocks.find((b) => b.localTime === clockStr);
    if (byClock) return byClock.index;
  }

  // Coincidencia por timestamp ISO (±60s)
  const tsMs = parseTimestampMs(str);
  if (tsMs !== null) {
    let bestIdx: number | null = null;
    let bestDiff = 60_001;
    for (const b of blocks) {
      if (b.timestampMs === null) continue;
      const diff = Math.abs(b.timestampMs - tsMs);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = b.index;
      }
    }
    if (bestIdx !== null) return bestIdx;
  }

  return null;
}

function parseTimeRangeBounds(timeRange: string): { startMin: number; endMin: number } | null {
  if (!timeRange) return null;
  const cleaned = timeRange.trim();
  // Soporta "19:29 - 20:09", "19:29–20:09", "19:29 a 20:09", "19:29 / 20:09"
  const rangeMatch = cleaned.match(
    /(\d{1,2}:\d{2})(?::\d{2})?\s*(?:-|–|—|a|al|hasta|to|\/)\s*(\d{1,2}:\d{2})(?::\d{2})?/i,
  );
  if (rangeMatch) {
    const startMin = parseClockToMinutes(rangeMatch[1]);
    const endMin = parseClockToMinutes(rangeMatch[2]);
    if (startMin !== null && endMin !== null) {
      return { startMin, endMin };
    }
  }

  // Rango de un solo punto horario (ej. "20:09")
  const singleMatch = cleaned.match(/(\d{1,2}:\d{2})/);
  if (singleMatch) {
    const singleMin = parseClockToMinutes(singleMatch[1]);
    if (singleMin !== null) {
      return { startMin: singleMin, endMin: singleMin };
    }
  }

  return null;
}

function circularMinutesDiff(a: number, b: number): number {
  const diff = Math.abs(a - b) % 1440;
  return Math.min(diff, 1440 - diff);
}

function isMinuteInRange(
  blockMin: number,
  startMin: number,
  endMin: number,
  exclusiveEnd: boolean,
): boolean {
  if (startMin === endMin) {
    return blockMin === startMin;
  }
  if (startMin < endMin) {
    return exclusiveEnd
      ? blockMin >= startMin && blockMin < endMin
      : blockMin >= startMin && blockMin <= endMin;
  }
  // Cruce de medianoche (ej. 23:45 - 00:30)
  return exclusiveEnd
    ? blockMin >= startMin || blockMin < endMin
    : blockMin >= startMin || blockMin <= endMin;
}

/**
 * RESPALDO OBLIGATORIO: si una fase llega sin block_indices válidos,
 * empareja los bloques normalizados usando `time_range` ("HH:MM - HH:MM").
 */
function matchBlocksByTimeRange(
  timeRange: string,
  blocks: NormalizedBlock[],
  nextPhaseStartMin: number | null,
): number[] {
  if (blocks.length === 0) return [];
  const bounds = parseTimeRangeBounds(timeRange);
  if (!bounds) return [];

  const { startMin, endMin } = bounds;
  const exclusiveEnd =
    nextPhaseStartMin !== null &&
    nextPhaseStartMin === endMin &&
    endMin !== startMin;

  // 1. Emparejamiento directo en rango [startMin, endMin] (o [startMin, endMin) si la siguiente fase empieza justo en endMin)
  let matched = blocks
    .filter((b) => isMinuteInRange(b.minutesOfDay, startMin, endMin, exclusiveEnd))
    .map((b) => b.index);

  // 2. Si exclusiveEnd dejó 0 resultados (p. ej. rango de 1 bloque), probar inclusivo
  if (matched.length === 0 && exclusiveEnd) {
    matched = blocks
      .filter((b) => isMinuteInRange(b.minutesOfDay, startMin, endMin, false))
      .map((b) => b.index);
  }

  // 3. Tolerancia de ±2 minutos por redondeos de segundos en las horas de Gemini
  if (matched.length === 0) {
    const tolStart = (startMin - 2 + 1440) % 1440;
    const tolEnd = (endMin + 2) % 1440;
    matched = blocks
      .filter((b) => isMinuteInRange(b.minutesOfDay, tolStart, tolEnd, false))
      .map((b) => b.index);
  }

  // 4. Último respaldo: bloque más cercano al inicio (dentro de 5 min)
  if (matched.length === 0) {
    let bestIdx: number | null = null;
    let bestDiff = 6;
    for (const b of blocks) {
      const diff = circularMinutesDiff(b.minutesOfDay, startMin);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = b.index;
      }
    }
    if (bestIdx !== null) {
      matched = [bestIdx];
    }
  }

  return matched;
}

function buildTimeRangeFromBlocks(
  blockIndices: number[],
  blocks: NormalizedBlock[],
): string {
  if (blockIndices.length === 0 || blocks.length === 0) return '—';
  const sorted = [...blockIndices].sort((a, b) => a - b);
  const first = blocks[sorted[0]];
  const last = blocks[sorted[sorted.length - 1]];
  if (!first || !last) return '—';
  return `${first.localTime} - ${formatMinutesOfDay(last.minutesOfDay + 5)}`;
}

function computeStatsFromBlockIndices(
  session: SessionForAi,
  blockIndices: number[],
  normalized: NormalizedBlocksResult,
): (PhaseStats & {
  matchedBlocks: number;
  totalDistanceMeters: number;
  totalHighIntensityMeters: number;
}) | null {
  if (normalized.blocks.length === 0 || blockIndices.length === 0) return null;

  const uniqueValid = Array.from(
    new Set(
      blockIndices.filter(
        (idx) => Number.isInteger(idx) && idx >= 0 && idx < normalized.blocks.length,
      ),
    ),
  ).sort((a, b) => a - b);

  if (uniqueValid.length === 0) return null;

  let totalDistanceMeters = 0;
  let totalHighIntensityMeters = 0;
  let totalSprints = 0;
  let totalBallsPlayed = 0;

  for (const idx of uniqueValid) {
    const block = normalized.blocks[idx];
    totalDistanceMeters += Math.max(0, block.distanceMeters);
    totalHighIntensityMeters += Math.max(0, block.highIntensityMeters);
    totalSprints += Math.max(0, block.sprints);
    totalBallsPlayed += Math.max(0, block.ballsPlayed);
  }

  const duration_minutes = uniqueValid.length * 5;
  const distance_km = Number((totalDistanceMeters / 1000).toFixed(2));
  const intensity_m_min =
    duration_minutes > 0 ? round(totalDistanceMeters / duration_minutes, 1) : 0;

  const sessionTotalDistanceKm = Math.max(0, toFiniteNumber(session.distance_km));
  const sessionTotalSprints = Math.max(0, toFiniteNumber(session.sprints));
  const sessionHighIntensityKm = Math.max(0, toFiniteNumber(session.high_intensity_km));

  const sprints = normalized.hasSprintsSeries
    ? Math.round(totalSprints)
    : sessionTotalDistanceKm > 0
      ? Math.round(
          sessionTotalSprints * Math.min(1, distance_km / sessionTotalDistanceKm),
        )
      : Math.round(sessionTotalSprints);

  const high_intensity_km = normalized.hasHighIntensitySeries
    ? Number((totalHighIntensityMeters / 1000).toFixed(2))
    : Number(
        (
          sessionHighIntensityKm *
          (normalized.hasSprintsSeries && sessionTotalSprints > 0
            ? Math.min(1, sprints / sessionTotalSprints)
            : sessionTotalDistanceKm > 0
              ? Math.min(1, distance_km / sessionTotalDistanceKm)
              : 0)
        ).toFixed(2),
      );

  const balls_played = Math.round(totalBallsPlayed);

  return {
    matchedBlocks: uniqueValid.length,
    totalDistanceMeters,
    totalHighIntensityMeters,
    duration_minutes,
    distance_km,
    high_intensity_km,
    intensity_m_min,
    sprints,
    balls_played,
  };
}

/**
 * Calcula de forma determinista `real_metrics` a partir de índices de bloques
 * normalizados (o sumando las fases con `is_playing_time === true`).
 */
export function computeDeterministicRealMetrics(
  session: SessionForAi,
  activeBlockIndices: number[],
  normalizedInput?: NormalizedBlocksResult,
): RealMetrics | undefined {
  const normalized = normalizedInput ?? normalizeFiveMinBlocks(session);
  if (normalized.blocks.length === 0 || activeBlockIndices.length === 0) {
    return undefined;
  }

  const grouped = computeStatsFromBlockIndices(session, activeBlockIndices, normalized);
  if (!grouped) return undefined;

  return {
    duration_minutes: grouped.duration_minutes,
    distance_km: grouped.distance_km,
    high_intensity_km: grouped.high_intensity_km,
    sprints: grouped.sprints,
    balls_played: grouped.balls_played,
    intensity_m_min: grouped.intensity_m_min,
  };
}

function isFirstHalfPhaseName(phaseName: string): boolean {
  const lower = phaseName.toLowerCase();
  if (/2\.?ª?|segunda|\b2a\b|2\.?º?\s*tiempo/.test(lower)) return false;
  return /1\.?ª|\b1a\b|primera|1er\s*tiempo|1º\s*tiempo/.test(lower);
}

function isSecondHalfPhaseName(phaseName: string): boolean {
  const lower = phaseName.toLowerCase();
  return /2\.?ª|\b2a\b|segunda|2\.?º?\s*tiempo|2do\s*tiempo/.test(lower);
}

function inferIsPlayingTime(phaseName: string): boolean {
  const lower = phaseName.toLowerCase();
  if (/calentamiento|descanso|entretiempo|pausa|final|vuelta\s+a\s+la\s+calma/.test(lower)) {
    return false;
  }
  if (
    isFirstHalfPhaseName(lower) ||
    isSecondHalfPhaseName(lower) ||
    /partido|juego|bloque\s+activo|entrenamiento\s+principal|parte\s+principal/.test(lower)
  ) {
    return true;
  }
  return false;
}

function sanitizeStringArray(value: unknown, maxItems = 5): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean)
    .slice(0, maxItems);
}

function sanitizeDetectedPhases(
  value: unknown,
  session: SessionForAi,
  normalized: NormalizedBlocksResult,
): DetectedPhase[] {
  if (!Array.isArray(value)) return [];

  // Pre-extraemos las entradas crudas para conocer el inicio horario de la fase siguiente
  // (evita solapar el bloque frontera cuando usamos el respaldo por time_range).
  const rawItems = value
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 8);

  const parsedStartMinutes = rawItems.map((rec) => {
    const tr = typeof rec.time_range === 'string' ? rec.time_range.trim() : '';
    return parseTimeRangeBounds(tr)?.startMin ?? null;
  });

  const phases: DetectedPhase[] = [];

  for (let i = 0; i < rawItems.length; i++) {
    const rec = rawItems[i];
    const phase = typeof rec.phase === 'string' ? rec.phase.trim() : '';
    const rawTimeRange = typeof rec.time_range === 'string' ? rec.time_range.trim() : '';
    const summary = typeof rec.summary === 'string' ? rec.summary.trim() : '';

    if (!phase && !summary) continue;

    // 1. Parsear block_indices enviados por Gemini (enteros 0..N-1 o respaldo de claves/horas)
    const rawIndicesList = Array.isArray(rec.block_indices) ? rec.block_indices : [];
    let resolvedIndices = Array.from(
      new Set(
        rawIndicesList
          .map((idx) => parseBlockIndexItem(idx, normalized.blocks))
          .filter((idx): idx is number => idx !== null),
      ),
    ).sort((a, b) => a - b);

    // 2. RESPALDO OBLIGATORIO por time_range si Gemini devolvió block_indices vacíos o inválidos
    if (resolvedIndices.length === 0 && normalized.blocks.length > 0 && rawTimeRange) {
      const nextStartMin = i + 1 < parsedStartMinutes.length ? parsedStartMinutes[i + 1] : null;
      resolvedIndices = matchBlocksByTimeRange(rawTimeRange, normalized.blocks, nextStartMin);
    }

    const is_playing_time =
      typeof rec.is_playing_time === 'boolean'
        ? rec.is_playing_time
        : inferIsPlayingTime(phase);

    const grouped =
      resolvedIndices.length > 0
        ? computeStatsFromBlockIndices(session, resolvedIndices, normalized)
        : null;

    const stats: PhaseStats | undefined = grouped
      ? {
          duration_minutes: grouped.duration_minutes,
          distance_km: grouped.distance_km,
          high_intensity_km: grouped.high_intensity_km,
          intensity_m_min: grouped.intensity_m_min,
          sprints: grouped.sprints,
          balls_played: grouped.balls_played,
        }
      : undefined;

    const effectiveTimeRange =
      rawTimeRange && rawTimeRange !== '—'
        ? rawTimeRange
        : buildTimeRangeFromBlocks(resolvedIndices, normalized.blocks);

    phases.push({
      phase: phase || 'Tramo',
      is_playing_time,
      time_range: effectiveTimeRange || '—',
      block_indices: resolvedIndices,
      summary,
      ...(stats ? { stats } : {}),
    });
  }

  return phases;
}

function computeHalvesComparison(
  phases: DetectedPhase[],
): HalvesComparison | undefined {
  const firstPhase = phases.find((p) => isFirstHalfPhaseName(p.phase));
  const secondPhase = phases.find((p) => isSecondHalfPhaseName(p.phase));

  if (!firstPhase?.stats || !secondPhase?.stats) return undefined;
  if (
    firstPhase.stats.duration_minutes <= 0 ||
    secondPhase.stats.duration_minutes <= 0
  ) {
    return undefined;
  }

  const first_half: HalfSummary = {
    time_range: firstPhase.time_range || '—',
    duration_minutes: firstPhase.stats.duration_minutes,
    distance_km: firstPhase.stats.distance_km,
    high_intensity_km: firstPhase.stats.high_intensity_km,
    intensity_m_min: firstPhase.stats.intensity_m_min,
    sprints: firstPhase.stats.sprints,
    balls_played: firstPhase.stats.balls_played,
    summary: firstPhase.summary || '',
  };

  const second_half: HalfSummary = {
    time_range: secondPhase.time_range || '—',
    duration_minutes: secondPhase.stats.duration_minutes,
    distance_km: secondPhase.stats.distance_km,
    high_intensity_km: secondPhase.stats.high_intensity_km,
    intensity_m_min: secondPhase.stats.intensity_m_min,
    sprints: secondPhase.stats.sprints,
    balls_played: secondPhase.stats.balls_played,
    summary: secondPhase.summary || '',
  };

  const pace_change_pct =
    first_half.intensity_m_min > 0
      ? round(
          ((second_half.intensity_m_min - first_half.intensity_m_min) /
            first_half.intensity_m_min) *
            100,
          1,
        )
      : 0;

  const diff: HalvesComparisonDiff = {
    duration_minutes: second_half.duration_minutes - first_half.duration_minutes,
    distance_km: round(second_half.distance_km - first_half.distance_km, 2),
    high_intensity_km: round(
      second_half.high_intensity_km - first_half.high_intensity_km,
      2,
    ),
    intensity_m_min: round(
      second_half.intensity_m_min - first_half.intensity_m_min,
      1,
    ),
    sprints: second_half.sprints - first_half.sprints,
    balls_played: second_half.balls_played - first_half.balls_played,
    pace_change_pct,
    intensity_pct: pace_change_pct,
  };

  return {
    first_half,
    second_half,
    diff,
  };
}

export function isTrainingSession(session?: { type?: string | null } | null): boolean {
  const raw = String(session?.type ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (!raw) return false;
  return (
    raw.includes('entren') ||
    raw.includes('train') ||
    (!raw.includes('partido') && !raw.includes('match'))
  );
}

export function resolveNormalizedSessionType(
  session?: { type?: string | null } | null,
): 'Partido' | 'Entrenamiento' {
  return isTrainingSession(session) ? 'Entrenamiento' : 'Partido';
}

function buildCompactSessionContext(s: SessionForAi, isTraining = false) {
  const base = {
    date: s.date ?? null,
    type: isTraining ? 'Entrenamiento' : (s.type ?? 'Partido'),
    title: s.title ?? null,
    position: s.position ?? null,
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
    rpe: s.rpe ?? null,
    workload_score: s.workload_score ?? 0,
    notes: s.notes ?? null,
  };

  if (isTraining) {
    return base;
  }

  return {
    ...base,
    opponent: s.opponent ?? null,
    is_starter: s.is_starter ?? null,
    goals: s.goals ?? 0,
    assists: s.assists ?? 0,
  };
}

/**
 * Llama a Gemini para analizar una sesión y devuelve el objeto `SessionAiAnalysis`
 * enriquecido con `stats` por fase, `real_metrics` y `halves_comparison` calculados
 * de forma determinista en TypeScript.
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

  const isTraining = isTrainingSession(session);
  const filteredRecentSameType = recentSameTypeSessions.filter(
    (s) => Boolean(s) && isTrainingSession(s) === isTraining,
  );

  const rawJson =
    session.raw_json && typeof session.raw_json === 'object' ? session.raw_json : null;
  const normalized = normalizeFiveMinBlocks(session);
  const formattedBlocks = formatBlocksForPrompt(normalized.blocks);

  const systemInstruction = isTraining
    ? [
        'Eres un preparador físico de alto rendimiento y analista de fútbol en España.',
        'Hablas en español de España, de tú a tú, con tono directo, realista, constructivo y exigente (nada de adulación vacía ni frases genéricas).',
        'IMPORTANTE: Esta sesión es un ENTRENAMIENTO (NO es un partido).',
        '- NO menciones NUNCA rival, marcador, goles, asistencias, titular/suplente ni 1.ª/2.ª parte en ningún campo.',
        '- Compara el rendimiento ÚNICAMENTE con los entrenamientos anteriores incluidos en `recent_same_type_sessions` (si existen), nunca con partidos.',
        '- Enfoca el análisis en: carga física (workload), intensidad media (m/min), sprints, distancia de alta intensidad, volumen de trabajo, participación técnica con balón (pases, tiros, velocidad punta) y recuperación.',
        '- Ten en cuenta los campos manuales cuando existan: position (ej. CAD, CAI, MC, DC...), surface (césped artificial/natural/sala/tierra), rpe (1-10) y notes.',
        '- Si notes menciona cualquier molestia, dolor, pinchazo, sobrecarga o lesión, destácalo obligatoriamente en warnings y adapta recovery_tip.',
        '- Si el payload incluye `blocks_5min`, puedes usarlos solo para comentar picos o caídas de intensidad durante la sesión en `real_match_summary`, pero NO dividas el entrenamiento en fases de partido ni en 1.ª/2.ª parte.',
        '- Devuelve SIEMPRE `"active_block_indices": []` y `"detected_phases": []` en entrenamientos.',
        'Devuelve ESTRICTAMENTE un objeto JSON válido con estas claves exactas:',
        '{',
        '  "headline": "Resumen directo en 1 frase de la carga, intensidad y calidad del entrenamiento",',
        '  "real_match_summary": "Lectura breve del volumen de trabajo, ritmo (m/min), picos de intensidad y estímulo neuromuscular de la sesión completa",',
        '  "active_block_indices": [],',
        '  "detected_phases": [],',
        '  "positives": ["Punto fuerte concreto con dato físico/técnico"],',
        '  "warnings": ["Aviso de carga, RPE, superficie o gestión de fatiga"],',
        '  "negatives": ["Aspecto concreto a mejorar con dato"],',
        '  "tactical_tip": "Consejo físico/técnico accionable para el próximo entrenamiento",',
        '  "recovery_tip": "Recomendación breve de recuperación según carga, superficie y RPE"',
        '}',
      ].join('\n')
    : [
        'Eres un analista táctico de fútbol y preparador físico de alto rendimiento en España.',
        'Hablas en español de España, de tú a tú, con tono directo, realista, constructivo y exigente (nada de adulación vacía ni frases genéricas).',
        'Esta sesión es un PARTIDO. Evalúa competitividad, gestión de esfuerzo entre 1.ª y 2.ª parte, impacto real (goles, asistencias, tiros, pases, intensidad) y si fue titular o suplente (is_starter), comparando únicamente con los partidos anteriores de `recent_same_type_sessions`.',
        'Ten en cuenta SIEMPRE todos los campos manuales cuando existan: opponent (rival), is_starter (titular/suplente), position (ej. CAD, CAI, MC, DC...), surface (césped artificial/natural/sala/tierra), goals, assists, rpe (1-10) y notes.',
        'Si notes menciona cualquier molestia, dolor, pinchazo, sobrecarga o lesión, destácalo obligatoriamente en warnings y adapta recovery_tip.',
        'Si el payload incluye `blocks_5min` (bloques numerados del 0 al N-1 con formato "[i] HH:MM | dist: Xm (alta: Ym) | sprints: Z | balones: W"):',
        '- Analiza cronológicamente los saltos reales de distancia (dist) y alta intensidad (alta) para detectar con precisión las fases "Calentamiento", "1.ª Parte", "Descanso", "2.ª Parte" y "Final":',
        '  * Los bloques con < 30 m en mitad del partido son Descanso (NUNCA incluirlos en 1.ª ni 2.ª parte).',
        '  * Los bloques iniciales con menor ritmo o sin actividad antes del pitido inicial son Calentamiento.',
        '  * Los bloques finales que caen bruscamente de distancia (< 150 m) tras el partido son Final / vuelta a la calma.',
        '- Asigna los bloques mediante sus ÍNDICES ENTEROS (0, 1, 2, ...), NUNCA con timestamps ISO ni strings.',
        '- En cada elemento de detected_phases devuelve obligatoriamente:',
        '  * "phase": "Calentamiento" | "1.ª Parte" | "Descanso" | "2.ª Parte" | "Final"',
        '  * "is_playing_time": boolean (true SOLO para "1.ª Parte" y "2.ª Parte"; false para Calentamiento, Descanso y Final).',
        '  * "time_range": "HH:MM - HH:MM" usando las horas locales exactas de los bloques de esa fase.',
        '  * "block_indices": array de índices enteros [2, 3, 4, ...] correspondientes a los números [i] de blocks_5min (sin solapar bloques entre fases).',
        '  * "summary": análisis IA concreto de esa fase/parte. Para "1.ª Parte" y "2.ª Parte" escribe 2-3 frases útiles con lectura de ritmo, sprints, participación con balón y gestión física; para Calentamiento/Descanso/Final, 1 frase breve.',
        '- Devuelve también `active_block_indices` como array de índices enteros coincidiendo con la unión de `block_indices` de las fases con `is_playing_time: true`.',
        '- Si `blocks_5min` está vacío, devuelve `active_block_indices: []` y `detected_phases: []`.',
        'Devuelve ESTRICTAMENTE un objeto JSON válido con estas claves exactas:',
        '{',
        '  "headline": "Resumen directo en 1 frase del rendimiento real",',
        '  "real_match_summary": "Lectura breve separando calentamiento/descanso del tiempo real de juego",',
        '  "active_block_indices": [2, 3, 4, 5, 6, 7, 8, 9],',
        '  "detected_phases": [',
        '    { "phase": "Calentamiento", "is_playing_time": false, "time_range": "19:29 - 19:39", "block_indices": [0, 1], "summary": "Activación progresiva previa al inicio." },',
        '    { "phase": "1.ª Parte", "is_playing_time": true, "time_range": "19:39 - 20:19", "block_indices": [2, 3, 4, 5, 6, 7, 8, 9], "summary": "2-3 frases concretas sobre ritmo, sprints y participación en la primera mitad." }',
        '  ],',
        '  "positives": ["Punto fuerte concreto con dato"],',
        '  "warnings": ["Aviso de fatiga, RPE, superficie o gestión de esfuerzo"],',
        '  "negatives": ["Aspecto concreto a mejorar con dato"],',
        '  "tactical_tip": "Consejo táctico/físico accionable para el próximo partido",',
        '  "recovery_tip": "Recomendación breve de recuperación según carga, superficie y RPE"',
        '}',
      ].join('\n');

  const userPayload = {
    session_to_analyze: {
      ...buildCompactSessionContext(session, isTraining),
      sensor_metadata: rawJson
        ? {
            start_date: rawJson.start_date ?? null,
            stop_date: rawJson.stop_date ?? null,
            duration_seconds: rawJson.duration ?? null,
            playing_time_seconds: rawJson.playing_time ?? null,
            match_type: rawJson.match_type ?? null,
            position: rawJson.position ?? null,
            ...(isTraining
              ? {}
              : {
                  own_score: rawJson.own_score ?? null,
                  opponent_score: rawJson.opponent_score ?? null,
                }),
            acceleration_count: rawJson.acceleration_count ?? null,
            deceleration_count: rawJson.deceleration_count ?? null,
            footbar_load: rawJson.footbar_load ?? null,
          }
        : null,
      blocks_5min: formattedBlocks,
    },
    recent_same_type_sessions: filteredRecentSameType
      .slice(0, 5)
      .map((item) => buildCompactSessionContext(item, isTraining)),
  };

  const blocksTextSection =
    formattedBlocks.length > 0
      ? `\n\nBloques de 5 minutos numerados del 0 al ${formattedBlocks.length - 1}:\n${formattedBlocks.join('\n')}`
      : '\n\n(No hay bloques de 5 minutos disponibles para esta sesión.)';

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
                text: isTraining
                  ? `Analiza este ENTRENAMIENTO de NicoStats comparándolo únicamente con los entrenamientos anteriores (sin mencionar rival, goles, asistencias ni 1.ª/2.ª parte):${blocksTextSection}\n\nDatos completos del entrenamiento:\n${JSON.stringify(userPayload)}`
                  : `Analiza este PARTIDO de NicoStats comparándolo únicamente con los partidos anteriores:${blocksTextSection}\n\nDatos completos del partido:\n${JSON.stringify(userPayload)}`,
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

    const rawActiveBlockIndices = !isTraining && Array.isArray(parsed.active_block_indices)
      ? Array.from(
          new Set(
            parsed.active_block_indices
              .map((item) => parseBlockIndexItem(item, normalized.blocks))
              .filter((idx): idx is number => idx !== null),
          ),
        ).sort((a, b) => a - b)
      : [];

    const detected_phases = isTraining
      ? []
      : sanitizeDetectedPhases(parsed.detected_phases, session, normalized);

    const playingPhases = detected_phases.filter((p) => p.is_playing_time);
    const phasePlayingIndices = Array.from(
      new Set(playingPhases.flatMap((p) => p.block_indices)),
    ).sort((a, b) => a - b);

    const active_block_indices = isTraining
      ? []
      : phasePlayingIndices.length > 0
        ? phasePlayingIndices
        : rawActiveBlockIndices;

    const real_metrics = isTraining
      ? undefined
      : computeDeterministicRealMetrics(
          session,
          active_block_indices,
          normalized,
        );
    const halves_comparison = isTraining
      ? undefined
      : computeHalvesComparison(detected_phases);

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
      detected_phases,
      positives: sanitizeStringArray(parsed.positives, 5),
      warnings: sanitizeStringArray(parsed.warnings, 5),
      negatives: sanitizeStringArray(parsed.negatives, 5),
      tactical_tip:
        typeof parsed.tactical_tip === 'string' ? parsed.tactical_tip.trim() : '',
      recovery_tip:
        typeof parsed.recovery_tip === 'string' ? parsed.recovery_tip.trim() : '',
      ...(real_metrics ? { real_metrics } : {}),
      ...(halves_comparison ? { halves_comparison } : {}),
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
