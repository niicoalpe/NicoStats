import React, { useMemo, useState, useCallback, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Brain,
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  Crosshair,
  Flame,
  Gauge,
  HeartPulse,
  Info,
  Loader2,
  Minus,
  RefreshCw,
  Route,
  ShieldAlert,
  Sparkles,
  Swords,
  Target,
  TrendingDown,
  Trophy,
  AlertTriangle,
  X,
  Zap,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  extractFunctionErrorMessage,
  saveFootbarStatus,
} from '../lib/footbar';
import { useGoals, normalizeGoal } from '../hooks/useGoals';
import { MetricsModeToggle } from '../components/MetricsModeToggle';
import {
  calculateACWR,
  calculateHistoricalRecords,
  calculateMonthComparison,
  getEffectiveSession,
  getEffectiveSessions,
  getSessionHalvesComparison,
  getSessionIntensityMPerMin,
  getSessionWorkload,
  isMatchSession,
  resolveSessionOpponent,
} from '../utils/metrics';

function formatShortDateEs(rawDate) {
  if (!rawDate) return 'Sin fecha';
  const dateStr = String(rawDate).slice(0, 10);
  const parts = dateStr.split('-').map(Number);
  const date =
    parts.length === 3 && parts.every((n) => Number.isFinite(n))
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date(rawDate);
  if (Number.isNaN(date.getTime())) return String(rawDate);
  return date.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

const ACWR_ZONE_STYLES = {
  undertraining: {
    badge: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
    text: 'text-sky-400',
    pinBg: 'bg-sky-400',
    pinRing: 'ring-sky-400/40',
    box: 'border-sky-500/25 bg-sky-500/10 text-sky-200',
    icon: Activity,
  },
  optimal: {
    badge: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    text: 'text-emerald-400',
    pinBg: 'bg-emerald-400',
    pinRing: 'ring-emerald-400/40',
    box: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200',
    icon: CheckCircle2,
  },
  caution: {
    badge: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    text: 'text-amber-400',
    pinBg: 'bg-amber-400',
    pinRing: 'ring-amber-400/40',
    box: 'border-amber-500/25 bg-amber-500/10 text-amber-200',
    icon: AlertTriangle,
  },
  high_risk: {
    badge: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
    text: 'text-rose-400',
    pinBg: 'bg-rose-400',
    pinRing: 'ring-rose-400/40',
    box: 'border-rose-500/25 bg-rose-500/10 text-rose-200',
    icon: ShieldAlert,
  },
  calibrating: {
    badge: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
    text: 'text-indigo-300',
    pinBg: 'bg-indigo-400',
    pinRing: 'ring-indigo-400/40',
    box: 'border-indigo-500/25 bg-indigo-500/10 text-indigo-200',
    icon: Info,
  },
  no_data: {
    badge: 'bg-slate-800 text-slate-300 border-slate-700',
    text: 'text-slate-300',
    pinBg: 'bg-slate-400',
    pinRing: 'ring-slate-400/30',
    box: 'border-slate-700/80 bg-slate-800/40 text-slate-300',
    icon: Activity,
  },
};

function DeltaBadge({ delta }) {
  if (delta > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-400">
        <ArrowUpRight className="h-3.5 w-3.5" />
        +{delta.toFixed(1)}%
      </span>
    );
  }
  if (delta < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-400">
        <ArrowDownRight className="h-3.5 w-3.5" />
        {delta.toFixed(1)}%
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-400">
      <Minus className="h-3 w-3" />
      0.0%
    </span>
  );
}

export function Dashboard({
  sessions = [],
  loading = false,
  dataMode = 'supabase',
  metricsMode = 'real',
  onChangeMetricsMode,
  onAnalyzeSession,
  onRefreshSessions,
}) {
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState(null);
  const [analyzingLatest, setAnalyzingLatest] = useState(false);
  const [analyzeError, setAnalyzeError] = useState(null);
  const [aiViewPreference, setAiViewPreference] = useState(null);

  const {
    goals: rawGoals,
    loading: goalsLoading,
    error: goalsError,
    refreshGoals,
  } = useGoals(dataMode);

  const effectiveSessions = useMemo(
    () => getEffectiveSessions(sessions, metricsMode),
    [sessions, metricsMode]
  );

  const latestSession = useMemo(() => {
    if (!sessions.length) return null;
    return [...sessions].sort((a, b) =>
      String(b.date || b.created_at || '').localeCompare(
        String(a.date || a.created_at || '')
      )
    )[0];
  }, [sessions]);

  const effectiveLatestSession = useMemo(
    () => (latestSession ? getEffectiveSession(latestSession, metricsMode) : null),
    [latestSession, metricsMode]
  );

  const latestHalves = useMemo(
    () => (latestSession ? getSessionHalvesComparison(latestSession) : null),
    [latestSession]
  );

  useEffect(() => {
    setAiViewPreference(null);
  }, [latestSession?.id]);

  const acwr = useMemo(
    () => calculateACWR(effectiveSessions),
    [effectiveSessions]
  );
  const records = useMemo(
    () => calculateHistoricalRecords(effectiveSessions),
    [effectiveSessions]
  );
  const monthComparison = useMemo(
    () => calculateMonthComparison(effectiveSessions),
    [effectiveSessions]
  );

  const activeGoals = useMemo(
    () => rawGoals.map((g) => normalizeGoal(g, effectiveSessions)),
    [rawGoals, effectiveSessions]
  );

  const chartData = useMemo(() => {
    return [...effectiveSessions]
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .slice(-10)
      .map((s) => ({
        date: String(s.date || '').slice(5),
        workload: getSessionWorkload(s),
        distance: Number(s.distance_km || 0),
        title: s.title,
      }));
  }, [effectiveSessions]);

  const handleAnalyzeLatest = useCallback(async () => {
    if (!latestSession?.id || typeof onAnalyzeSession !== 'function' || analyzingLatest) {
      return;
    }
    setAnalyzingLatest(true);
    setAnalyzeError(null);
    try {
      await onAnalyzeSession(latestSession.id);
    } catch (err) {
      setAnalyzeError(
        err instanceof Error
          ? err.message
          : 'No se pudo generar el análisis IA.'
      );
    } finally {
      setAnalyzingLatest(false);
    }
  }, [latestSession?.id, onAnalyzeSession, analyzingLatest]);

  const handleSyncFootbar = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) {
      setSyncNotice({
        type: 'error',
        title: 'Supabase no configurado',
        message:
          'Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en tu archivo .env para sincronizar con Footbar.',
      });
      return;
    }

    setSyncing(true);
    setSyncNotice(null);

    // Capturamos los IDs actuales para estimar sesiones nuevas si la Edge Function no devuelve `imported`
    const previousCount = sessions.length;

    try {
      const { data, error } = await supabase.functions.invoke('footbar-sync', {
        method: 'POST',
      });

      if (error || !data?.ok) {
        const message = await extractFunctionErrorMessage(
          error,
          data,
          'No se pudieron sincronizar las sesiones desde Footbar.'
        );
        const requiresReauth =
          Boolean(data?.requires_reauth) || error?.context?.status === 401;

        if (requiresReauth) {
          saveFootbarStatus({ connected: false });
        }

        setSyncNotice({
          type: 'error',
          title: 'Error de sincronización',
          message,
          requiresReauth,
        });
        return;
      }

      saveFootbarStatus({
        connected: true,
        lastSyncedAt: new Date().toISOString(),
      });

      let updatedCount = previousCount;
      if (typeof onRefreshSessions === 'function') {
        const refreshed = await onRefreshSessions('supabase');
        if (Array.isArray(refreshed)) {
          updatedCount = refreshed.length;
        }
      }
      await refreshGoals();

      const syncedTotal = Number(data.synced ?? 0);
      const explicitImported =
        data.imported ?? data.new_sessions ?? data.inserted ?? null;
      const newSessionsCount =
        explicitImported != null
          ? Math.max(0, Number(explicitImported))
          : Math.max(0, updatedCount - previousCount);

      let summaryMessage;
      if (newSessionsCount > 0) {
        summaryMessage = `Se ${
          newSessionsCount === 1
            ? 'importó 1 sesión nueva'
            : `importaron ${newSessionsCount} sesiones nuevas`
        } desde Footbar${
          syncedTotal > newSessionsCount
            ? ` (${syncedTotal} sincronizadas en total).`
            : '.'
        }`;
      } else if (syncedTotal > 0) {
        summaryMessage = `Sin sesiones nuevas. Se actualizaron ${syncedTotal} ${
          syncedTotal === 1 ? 'sesión existente' : 'sesiones existentes'
        } desde Footbar.`;
      } else {
        summaryMessage =
          data.message || 'No se encontraron sesiones nuevas en Footbar.';
      }

      setSyncNotice({
        type: 'success',
        title: 'Sincronización con Footbar completada',
        message: summaryMessage,
      });
    } catch (err) {
      setSyncNotice({
        type: 'error',
        title: 'Error inesperado',
        message:
          err instanceof Error
            ? err.message
            : 'Error inesperado al invocar footbar-sync.',
      });
    } finally {
      setSyncing(false);
    }
  }, [sessions.length, onRefreshSessions, refreshGoals]);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="flex items-center justify-between">
          <div className="h-9 w-52 rounded-xl bg-[#131A2A]" />
          <div className="h-10 w-48 rounded-xl bg-[#131A2A]" />
        </div>
        <div className="h-48 rounded-2xl bg-[#131A2A]" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, idx) => (
            <div key={idx} className="h-32 rounded-2xl bg-[#131A2A]" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, idx) => (
            <div key={idx} className="h-28 rounded-2xl bg-[#131A2A]" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="h-72 rounded-2xl bg-[#131A2A]" />
          <div className="h-72 rounded-2xl bg-[#131A2A]" />
        </div>
      </div>
    );
  }

  // Posición del marcador ACWR en una escala visual 0.0 -> 2.0 (0% -> 100%)
  const acwrMarkerPct =
    acwr.zone === 'no_data'
      ? 0
      : Math.min(100, Math.max(0, (acwr.ratio / 2.0) * 100));
  const zoneStyle = ACWR_ZONE_STYLES[acwr.zone] || ACWR_ZONE_STYLES.no_data;
  const ZoneIcon = zoneStyle.icon;

  const personalRecordCards = [
    {
      id: 'distance',
      title: 'Distancia Máxima',
      value: records.maxDistanceKm.value > 0 ? records.maxDistanceKm.value.toFixed(2) : '—',
      unit: records.maxDistanceKm.value > 0 ? 'km' : '',
      date: records.maxDistanceKm.date,
      opponent: records.maxDistanceKm.opponent,
      icon: Route,
      iconClasses: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/25',
      valueClass: 'text-white',
    },
    {
      id: 'sprint',
      title: 'Sprint Máximo',
      value: records.maxSpeedKmh.value > 0 ? records.maxSpeedKmh.value.toFixed(1) : '—',
      unit: records.maxSpeedKmh.value > 0 ? 'km/h' : '',
      date: records.maxSpeedKmh.date,
      opponent: records.maxSpeedKmh.opponent,
      icon: Zap,
      iconClasses: 'text-amber-400 bg-amber-500/15 border-amber-500/25',
      valueClass: 'text-amber-400',
    },
    {
      id: 'shot',
      title: 'Tiro Más Potente',
      value:
        records.maxShotSpeedKmh.value > 0
          ? records.maxShotSpeedKmh.value.toFixed(1)
          : '—',
      unit: records.maxShotSpeedKmh.value > 0 ? 'km/h' : '',
      date: records.maxShotSpeedKmh.date,
      opponent: records.maxShotSpeedKmh.opponent,
      icon: Crosshair,
      iconClasses: 'text-rose-400 bg-rose-500/15 border-rose-500/25',
      valueClass: 'text-rose-400',
    },
    {
      id: 'sprints',
      title: 'Mayor Nº de Sprints',
      value: records.maxSprints.value > 0 ? String(records.maxSprints.value) : '—',
      unit: records.maxSprints.value > 0 ? 'sprints' : '',
      date: records.maxSprints.date,
      opponent: records.maxSprints.opponent,
      icon: Flame,
      iconClasses: 'text-sky-400 bg-sky-500/15 border-sky-500/25',
      valueClass: 'text-sky-400',
    },
  ];

  const monthlyComparisonCards = [
    {
      id: 'km',
      label: 'Km Totales',
      current: monthComparison.current.distanceKm.toFixed(1),
      previous: `${monthComparison.previous.distanceKm.toFixed(1)} km`,
      unit: 'km',
      delta: monthComparison.deltas.distanceKm,
      icon: Route,
    },
    {
      id: 'sessions',
      label: 'Sesiones Jugadas',
      current: String(monthComparison.current.sessionsCount),
      previous: `${monthComparison.previous.sessionsCount} ses.`,
      unit: '',
      delta: monthComparison.deltas.sessionsCount,
      icon: Calendar,
    },
    {
      id: 'sprints',
      label: 'Sprints Totales',
      current: String(monthComparison.current.sprints),
      previous: `${monthComparison.previous.sprints} sprints`,
      unit: '',
      delta: monthComparison.deltas.sprints,
      icon: Zap,
    },
    {
      id: 'mpm',
      label: 'Media Metros / Min',
      current: monthComparison.current.avgMetersPerMin.toFixed(1),
      previous: `${monthComparison.previous.avgMetersPerMin.toFixed(1)} m/min`,
      unit: 'm/min',
      delta: monthComparison.deltas.avgMetersPerMin,
      icon: Gauge,
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Encabezado + Toggle Juego real/Sensor + Botón Sincronizar con Footbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">
            Dashboard
          </h2>
          <p className="text-sm text-slate-400">
            Análisis IA, forma física ACWR, récords personales, evolución mensual y objetivos activos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <MetricsModeToggle
            metricsMode={metricsMode}
            onChangeMetricsMode={onChangeMetricsMode}
          />

          <button
            type="button"
            onClick={handleSyncFootbar}
            disabled={syncing}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#10B981] px-4 py-2.5 text-sm font-semibold text-[#0B0F19] shadow-lg shadow-[#10B981]/15 transition hover:bg-[#10B981]/90 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            <span>
              {syncing ? 'Sincronizando...' : 'Sincronizar con Footbar'}
            </span>
          </button>
        </div>
      </div>

      {/* Notificación de sincronización */}
      {syncNotice && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3.5 text-xs ${
            syncNotice.type === 'success'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {syncNotice.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            )}
            <div className="space-y-0.5">
              <p className="font-semibold text-white">{syncNotice.title}</p>
              <p>{syncNotice.message}</p>
              {syncNotice.requiresReauth && (
                <Link
                  to="/ajustes"
                  className="mt-1 inline-flex items-center font-semibold text-amber-300 underline underline-offset-2 hover:text-amber-200"
                >
                  Ir a Ajustes para reconectar Footbar →
                </Link>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            aria-label="Cerrar notificación"
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-800/70 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 1b. Tarjeta destacada: Último Análisis IA del Entrenador */}
      {latestSession && (() => {
        const ai = latestSession.ai_analysis || null;
        const opponentLabel = resolveSessionOpponent(latestSession);
        const missingRpe = latestSession.rpe == null || Number(latestSession.rpe) < 1;
        const isMatch = isMatchSession(latestSession);
        const activeAiView =
          aiViewPreference ?? (isMatch && latestHalves ? 'halves' : 'full');

        const formatSignedDiff = (val, decimals = 0, suffix = '') => {
          const n = Number(val);
          if (!Number.isFinite(n) || Math.abs(n) < 10 ** -(decimals + 1)) {
            return `0${suffix ? ` ${suffix}` : ''}`;
          }
          const sign = n > 0 ? '+' : '';
          return `${sign}${n.toFixed(decimals)}${suffix ? ` ${suffix}` : ''}`;
        };

        const diffPillClass = (val) => {
          const n = Number(val);
          if (!Number.isFinite(n) || Math.abs(n) < 0.001) {
            return 'bg-slate-800/90 text-slate-400 border-slate-700/80';
          }
          return n > 0
            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
            : 'bg-rose-500/15 text-rose-300 border-rose-500/30';
        };

        const fullStatsTarget = effectiveLatestSession || latestSession;
        const fullPaceMMin =
          metricsMode === 'real' && ai?.real_metrics?.intensity_m_min != null
            ? Number(ai.real_metrics.intensity_m_min)
            : getSessionIntensityMPerMin(fullStatsTarget);
        const fullWorkload = getSessionWorkload(latestSession);
        const fullGoals = Math.max(0, Number(latestSession.goals ?? 0));
        const fullAssists = Math.max(0, Number(latestSession.assists ?? 0));

        const fullMatchStats = [
          {
            label: 'Tiempo jugado',
            value: `${Math.round(Number(fullStatsTarget.duration_minutes ?? 0))} min`,
            accent: 'text-emerald-300',
          },
          {
            label: 'Distancia',
            value: `${Number(fullStatsTarget.distance_km ?? 0).toFixed(2)} km`,
            accent: 'text-white',
          },
          {
            label: 'Ritmo',
            value: `${Number(fullPaceMMin || 0).toFixed(1)} m/min`,
            accent: 'text-emerald-300',
          },
          {
            label: 'Vel. punta',
            value: `${Number(latestSession.max_speed_kmh ?? 0).toFixed(1)} km/h`,
            accent: 'text-amber-300',
          },
          {
            label: 'Sprints',
            value: String(Math.round(Number(fullStatsTarget.sprints ?? 0))),
            accent: 'text-purple-300',
          },
          {
            label: 'Pases',
            value: String(Math.round(Number(latestSession.passes ?? 0))),
            accent: 'text-sky-300',
          },
          {
            label: 'Tiros',
            value: String(Math.round(Number(latestSession.shots ?? 0))),
            accent: 'text-amber-300',
          },
          {
            label: 'Goles / Asist.',
            value: `${fullGoals}G · ${fullAssists}A`,
            accent: 'text-emerald-300',
          },
          {
            label: 'Carga',
            value: `${fullWorkload} pts`,
            accent: 'text-white',
          },
        ];

        return (
          <section className="rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-[#131A2A] via-[#131A2A] to-emerald-950/20 p-5 sm:p-6">
            {/* Cabecera con selector de vista + botón de re-analizar */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
                    <Brain className="h-4 w-4" />
                  </span>
                  <h3 className="text-base font-semibold text-white">
                    Último Análisis IA del Entrenador
                  </h3>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      latestSession.type === 'Partido'
                        ? 'bg-[#F59E0B]/15 text-[#F59E0B]'
                        : 'bg-[#10B981]/15 text-[#10B981]'
                    }`}
                  >
                    {latestSession.type || 'Sesión'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                  <span className="font-medium text-slate-200">
                    {latestSession.title}
                  </span>
                  {opponentLabel && opponentLabel !== latestSession.title && (
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      <Swords className="h-3 w-3" />
                      vs {opponentLabel}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3 w-3 text-slate-500" />
                    {formatShortDateEs(latestSession.date)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {ai && (
                  <div
                    role="tablist"
                    aria-label="Modo de vista del análisis IA"
                    className="inline-flex items-center rounded-xl border border-slate-700/80 bg-[#0B0F19]/90 p-1 text-xs"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeAiView === 'halves'}
                      onClick={() => setAiViewPreference('halves')}
                      className={`rounded-lg px-3 py-1.5 font-semibold transition cursor-pointer ${
                        activeAiView === 'halves'
                          ? 'bg-emerald-500 text-[#0B0F19] shadow-sm'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Por partes (1.ª y 2.ª)
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeAiView === 'full'}
                      onClick={() => setAiViewPreference('full')}
                      className={`rounded-lg px-3 py-1.5 font-semibold transition cursor-pointer ${
                        activeAiView === 'full'
                          ? 'bg-emerald-500 text-[#0B0F19] shadow-sm'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Partido completo
                    </button>
                  </div>
                )}

                {typeof onAnalyzeSession === 'function' && (
                  <button
                    type="button"
                    onClick={handleAnalyzeLatest}
                    disabled={analyzingLatest}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition disabled:opacity-60 cursor-pointer ${
                      ai
                        ? 'border border-emerald-500/35 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                        : 'bg-emerald-500 text-[#0B0F19] hover:bg-emerald-400'
                    }`}
                  >
                    {analyzingLatest ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : ai ? (
                      <RefreshCw className="h-3.5 w-3.5" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {analyzingLatest
                        ? 'Analizando...'
                        : ai
                          ? 'Re-analizar'
                          : 'Analizar con IA'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {analyzeError && (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                <span>{analyzeError}</span>
              </div>
            )}

            {ai ? (
              <div className="mt-4 space-y-4">
                {/* VISTA 1: Por partes (1.ª y 2.ª) */}
                {activeAiView === 'halves' ? (
                  latestHalves ? (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                      {/* Tarjeta 1.ª Parte */}
                      <div className="flex flex-col justify-between rounded-2xl border border-emerald-500/25 bg-[#0B0F19]/85 p-4 sm:p-5">
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
                            <div className="flex items-center gap-2">
                              <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500/15 text-xs font-bold text-emerald-300 border border-emerald-500/30">
                                1.ª
                              </span>
                              <h4 className="text-sm font-bold text-white">
                                1.ª Parte
                              </h4>
                            </div>
                            <span className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#131A2A] px-2.5 py-1 text-[11px] font-medium text-slate-300">
                              <Clock className="h-3 w-3 text-emerald-400" />
                              {latestHalves.first_half.time_range || '—'}
                            </span>
                          </div>

                          <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                            <div className="rounded-xl border border-slate-800/90 bg-[#131A2A]/80 p-2.5">
                              <p className="text-[10px] uppercase tracking-wider text-slate-400">
                                Tiempo
                              </p>
                              <p className="mt-1 text-sm font-bold text-white">
                                {latestHalves.first_half.duration_minutes} min
                              </p>
                            </div>
                            <div className="rounded-xl border border-slate-800/90 bg-[#131A2A]/80 p-2.5">
                              <p className="text-[10px] uppercase tracking-wider text-slate-400">
                                Distancia
                              </p>
                              <p className="mt-1 text-sm font-bold text-white">
                                {latestHalves.first_half.distance_km.toFixed(2)} km
                              </p>
                            </div>
                            <div className="rounded-xl border border-slate-800/90 bg-[#131A2A]/80 p-2.5">
                              <p className="text-[10px] uppercase tracking-wider text-slate-400">
                                Ritmo
                              </p>
                              <p className="mt-1 text-sm font-bold text-emerald-300">
                                {latestHalves.first_half.intensity_m_min.toFixed(1)}{' '}
                                <span className="text-[10px] font-medium text-slate-400">
                                  m/min
                                </span>
                              </p>
                            </div>
                            <div className="rounded-xl border border-slate-800/90 bg-[#131A2A]/80 p-2.5">
                              <p className="text-[10px] uppercase tracking-wider text-slate-400">
                                Sprints
                              </p>
                              <p className="mt-1 text-sm font-bold text-white">
                                {latestHalves.first_half.sprints}
                              </p>
                            </div>
                            <div className="rounded-xl border border-slate-800/90 bg-[#131A2A]/80 p-2.5 col-span-2 sm:col-span-1">
                              <p className="text-[10px] uppercase tracking-wider text-slate-400">
                                Balones
                              </p>
                              <p className="mt-1 text-sm font-bold text-white">
                                {latestHalves.first_half.balls_played}
                              </p>
                            </div>
                          </div>
                        </div>

                        {latestHalves.first_half.summary && (
                          <div className="mt-3.5 rounded-xl border border-slate-800/90 bg-[#131A2A]/70 px-3.5 py-2.5 text-xs leading-relaxed text-slate-300">
                            {latestHalves.first_half.summary}
                          </div>
                        )}
                      </div>

                      {/* Tarjeta 2.ª Parte con badges +/- respecto a la 1.ª */}
                      <div className="flex flex-col justify-between rounded-2xl border border-emerald-500/25 bg-[#0B0F19]/85 p-4 sm:p-5">
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500/15 text-xs font-bold text-emerald-300 border border-emerald-500/30">
                                2.ª
                              </span>
                              <h4 className="text-sm font-bold text-white">
                                2.ª Parte
                              </h4>
                              <span
                                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${diffPillClass(
                                  latestHalves.diff.pace_change_pct
                                )}`}
                              >
                                {formatSignedDiff(
                                  latestHalves.diff.pace_change_pct,
                                  1,
                                  '%'
                                )}{' '}
                                ritmo
                              </span>
                            </div>
                            <span className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#131A2A] px-2.5 py-1 text-[11px] font-medium text-slate-300">
                              <Clock className="h-3 w-3 text-emerald-400" />
                              {latestHalves.second_half.time_range || '—'}
                            </span>
                          </div>

                          <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                            <div className="rounded-xl border border-slate-800/90 bg-[#131A2A]/80 p-2.5">
                              <p className="text-[10px] uppercase tracking-wider text-slate-400">
                                Tiempo
                              </p>
                              <p className="mt-1 text-sm font-bold text-white">
                                {latestHalves.second_half.duration_minutes} min
                              </p>
                              <span
                                className={`mt-1 inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${diffPillClass(
                                  latestHalves.diff.duration_minutes
                                )}`}
                              >
                                {formatSignedDiff(
                                  latestHalves.diff.duration_minutes,
                                  0,
                                  'm'
                                )}
                              </span>
                            </div>
                            <div className="rounded-xl border border-slate-800/90 bg-[#131A2A]/80 p-2.5">
                              <p className="text-[10px] uppercase tracking-wider text-slate-400">
                                Distancia
                              </p>
                              <p className="mt-1 text-sm font-bold text-white">
                                {latestHalves.second_half.distance_km.toFixed(2)} km
                              </p>
                              <span
                                className={`mt-1 inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${diffPillClass(
                                  latestHalves.diff.distance_km
                                )}`}
                              >
                                {formatSignedDiff(
                                  latestHalves.diff.distance_km,
                                  2,
                                  'km'
                                )}
                              </span>
                            </div>
                            <div className="rounded-xl border border-slate-800/90 bg-[#131A2A]/80 p-2.5">
                              <p className="text-[10px] uppercase tracking-wider text-slate-400">
                                Ritmo
                              </p>
                              <p className="mt-1 text-sm font-bold text-emerald-300">
                                {latestHalves.second_half.intensity_m_min.toFixed(1)}{' '}
                                <span className="text-[10px] font-medium text-slate-400">
                                  m/min
                                </span>
                              </p>
                              <span
                                className={`mt-1 inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${diffPillClass(
                                  latestHalves.diff.intensity_m_min
                                )}`}
                              >
                                {formatSignedDiff(
                                  latestHalves.diff.intensity_m_min,
                                  1
                                )}
                              </span>
                            </div>
                            <div className="rounded-xl border border-slate-800/90 bg-[#131A2A]/80 p-2.5">
                              <p className="text-[10px] uppercase tracking-wider text-slate-400">
                                Sprints
                              </p>
                              <p className="mt-1 text-sm font-bold text-white">
                                {latestHalves.second_half.sprints}
                              </p>
                              <span
                                className={`mt-1 inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${diffPillClass(
                                  latestHalves.diff.sprints
                                )}`}
                              >
                                {formatSignedDiff(latestHalves.diff.sprints, 0)}
                              </span>
                            </div>
                            <div className="rounded-xl border border-slate-800/90 bg-[#131A2A]/80 p-2.5 col-span-2 sm:col-span-1">
                              <p className="text-[10px] uppercase tracking-wider text-slate-400">
                                Balones
                              </p>
                              <p className="mt-1 text-sm font-bold text-white">
                                {latestHalves.second_half.balls_played}
                              </p>
                              <span
                                className={`mt-1 inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${diffPillClass(
                                  latestHalves.diff.balls_played
                                )}`}
                              >
                                {formatSignedDiff(
                                  latestHalves.diff.balls_played,
                                  0
                                )}
                              </span>
                            </div>
                          </div>
                        </div>

                        {latestHalves.second_half.summary && (
                          <div className="mt-3.5 rounded-xl border border-slate-800/90 bg-[#131A2A]/70 px-3.5 py-2.5 text-xs leading-relaxed text-slate-300">
                            {latestHalves.second_half.summary}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-slate-700/90 bg-[#0B0F19]/65 px-4 py-3 text-xs text-slate-400">
                      <span>
                        Esta sesión todavía no tiene el desglose numérico de 1.ª y 2.ª parte.
                        Pulsa <strong className="text-slate-200">Re-analizar</strong> para
                        calcular las dos partes a partir de los bloques de 5 minutos.
                      </span>
                      <button
                        type="button"
                        onClick={() => setAiViewPreference('full')}
                        className="font-semibold text-emerald-300 hover:text-emerald-200 cursor-pointer"
                      >
                        Ver partido completo →
                      </button>
                    </div>
                  )
                ) : (
                  /* VISTA 2: Partido completo (oculta el desglose por partes y muestra totales) */
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-9">
                    {fullMatchStats.map((stat) => (
                      <div
                        key={stat.label}
                        className="rounded-xl border border-slate-800/90 bg-[#0B0F19]/80 px-3 py-2.5"
                      >
                        <p className="truncate text-[10px] uppercase tracking-wider text-slate-400">
                          {stat.label}
                        </p>
                        <p className={`mt-1 text-sm font-bold ${stat.accent}`}>
                          {stat.value}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Análisis global del entrenador: Titular + resumen */}
                <div className="rounded-xl border border-slate-800/90 bg-[#0B0F19]/80 p-4 space-y-1.5">
                  <p className="text-sm font-semibold leading-relaxed text-white">
                    {ai.headline}
                  </p>
                  {ai.real_match_summary && (
                    <p className="text-xs leading-relaxed text-slate-300">
                      {ai.real_match_summary}
                    </p>
                  )}
                </div>

                {/* Puntos fuertes + Avisos / A mejorar */}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {Array.isArray(ai.positives) && ai.positives.length > 0 && (
                    <div className="space-y-2">
                      {ai.positives.map((item, idx) => (
                        <div
                          key={`ai-pos-${idx}`}
                          className="flex items-start gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs leading-relaxed text-emerald-200"
                        >
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {((Array.isArray(ai.warnings) && ai.warnings.length > 0) ||
                    (Array.isArray(ai.negatives) && ai.negatives.length > 0)) && (
                    <div className="space-y-2">
                      {(ai.warnings || []).map((item, idx) => (
                        <div
                          key={`ai-warn-${idx}`}
                          className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-200"
                        >
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                          <span>{item}</span>
                        </div>
                      ))}
                      {(ai.negatives || []).map((item, idx) => (
                        <div
                          key={`ai-neg-${idx}`}
                          className="flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs leading-relaxed text-rose-200"
                        >
                          <TrendingDown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Consejo táctico + Recuperación */}
                {(ai.tactical_tip || ai.recovery_tip) && (
                  <div
                    className={`grid grid-cols-1 gap-3 ${
                      ai.tactical_tip && ai.recovery_tip ? 'md:grid-cols-2' : ''
                    }`}
                  >
                    {ai.tactical_tip && (
                      <div className="flex items-start gap-2.5 rounded-xl border border-indigo-500/25 bg-indigo-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-indigo-200">
                        <Compass className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
                        <div>
                          <span className="font-semibold text-indigo-300">
                            Consejo táctico:{' '}
                          </span>
                          <span>{ai.tactical_tip}</span>
                        </div>
                      </div>
                    )}
                    {ai.recovery_tip && (
                      <div className="flex items-start gap-2.5 rounded-xl border border-sky-500/25 bg-sky-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-sky-200">
                        <HeartPulse className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                        <div>
                          <span className="font-semibold text-sky-300">
                            Recuperación:{' '}
                          </span>
                          <span>{ai.recovery_tip}</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-dashed border-slate-700/80 bg-[#0B0F19]/60 px-4 py-3.5 text-xs text-slate-400">
                Esta sesión todavía no tiene análisis IA guardado. Pulsa{' '}
                <strong className="text-slate-200">Analizar con IA</strong> para
                separar el juego real del calentamiento/descanso y recibir el informe
                táctico de Gemini.
              </div>
            )}

            {/* Aviso discreto si falta el RPE */}
            {missingRpe && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-200/90">
                <span className="inline-flex items-center gap-1.5">
                  <Info className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  Aún no has registrado el RPE de esta sesión. Añádelo para afinar tu
                  carga ACWR y el análisis del entrenador.
                </span>
                <Link
                  to="/sesiones"
                  className="font-semibold text-amber-300 underline underline-offset-2 hover:text-amber-200"
                >
                  Completar en Sesiones →
                </Link>
              </div>
            )}
          </section>
        );
      })()}

      {/* 2. Tarjeta de Forma Física (ACWR) */}
      <section className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-[#10B981]" />
              <h3 className="text-base font-semibold text-white">
                Forma Física (Ratio ACWR)
              </h3>
            </div>
            <p className="text-xs text-slate-400">
              Carga aguda de los últimos 7 días frente a la media semanal de los últimos 28 días.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-xl border border-slate-800 bg-[#0B0F19]/80 px-3 py-1.5 text-xs">
              <span className="text-slate-400">Aguda (7d): </span>
              <span className="font-semibold text-white">
                {acwr.acuteLoad} pts
              </span>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0B0F19]/80 px-3 py-1.5 text-xs">
              <span className="text-slate-400">
                {acwr.isCalibrating
                  ? `Base (${acwr.activeWeeks} ${acwr.activeWeeks === 1 ? 'sem.' : 'sems.'}): `
                  : 'Crónica (28d/sem): '}
              </span>
              <span className="font-semibold text-white">
                {acwr.chronicLoadWeeklyAvg} pts
              </span>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${zoneStyle.badge}`}
            >
              <ZoneIcon className="h-3.5 w-3.5" />
              {acwr.zoneLabel}
            </span>
          </div>
        </div>

        {/* Ratio numérico + Barra visual de 4 zonas */}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
          <div className="flex items-baseline gap-2 lg:col-span-3">
            <span className={`text-4xl font-extrabold tracking-tight ${zoneStyle.text}`}>
              {acwr.zone === 'no_data' ? '—' : acwr.ratio.toFixed(2)}
            </span>
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
              {acwr.isCalibrating ? 'referencia inicial' : 'ratio 7d / 28d'}
            </span>
          </div>

          <div className="lg:col-span-9">
            {/* Marcador flotante */}
            <div className="relative pt-7 pb-6">
              {acwr.zone !== 'no_data' && (
                <div
                  className="absolute top-0 -translate-x-1/2 transition-all duration-500"
                  style={{ left: `${acwrMarkerPct}%` }}
                >
                  <div className="flex flex-col items-center">
                    <span className="rounded-md border border-slate-700 bg-[#0B0F19] px-2 py-0.5 text-[11px] font-bold text-white shadow-md">
                      {acwr.ratio.toFixed(2)}
                    </span>
                    <span className="h-1.5 w-0.5 bg-white/80" />
                  </div>
                </div>
              )}

              {/* Barra segmentada: Azul (0-0.8 = 40%), Verde (0.8-1.3 = 25%), Naranja (1.3-1.5 = 10%), Rojo (1.5-2.0 = 25%) */}
              <div className="relative h-4 w-full overflow-hidden rounded-full bg-slate-800/90 flex ring-1 ring-slate-700/70">
                <div
                  className="h-full bg-sky-500/85"
                  style={{ width: '40%' }}
                  title="Carga baja (< 0.8)"
                />
                <div
                  className="h-full bg-emerald-500/90"
                  style={{ width: '25%' }}
                  title="Zona óptima (0.8 - 1.3)"
                />
                <div
                  className="h-full bg-amber-500/90"
                  style={{ width: '10%' }}
                  title="Precaución (1.3 - 1.5)"
                />
                <div
                  className="h-full bg-rose-500/90"
                  style={{ width: '25%' }}
                  title="Sobrecarga (> 1.5)"
                />
              </div>

              {/* Aguja / Punto sobre la barra */}
              {acwr.zone !== 'no_data' && (
                <div
                  className="pointer-events-none absolute top-[26px] -translate-x-1/2 transition-all duration-500"
                  style={{ left: `${acwrMarkerPct}%` }}
                >
                  <div
                    className={`h-5 w-2.5 rounded-full border-2 border-[#0B0F19] shadow-lg ring-4 ${zoneStyle.pinBg} ${zoneStyle.pinRing}`}
                  />
                </div>
              )}

              {/* Escala numérica alineada con los cortes */}
              <div className="relative mt-2 h-4 text-[11px] font-medium text-slate-400">
                <span className="absolute left-0">0.0</span>
                <span className="absolute -translate-x-1/2 text-sky-400" style={{ left: '40%' }}>
                  0.8
                </span>
                <span className="absolute -translate-x-1/2 text-emerald-400" style={{ left: '65%' }}>
                  1.3
                </span>
                <span className="absolute -translate-x-1/2 text-amber-400" style={{ left: '75%' }}>
                  1.5
                </span>
                <span className="absolute right-0 text-rose-400">2.0+</span>
              </div>
            </div>

            {/* Leyenda compacta */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-sky-500" />
                Infraentrenamiento
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Óptimo
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                Precaución
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-rose-500" />
                Alto riesgo
              </span>
            </div>
          </div>
        </div>

        {/* Recomendación de carga */}
        <div
          className={`mt-5 flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs leading-relaxed ${zoneStyle.box}`}
        >
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{acwr.recommendation}</p>
        </div>
      </section>

      {/* 3. Tarjetas de Récords Personales */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-[#F59E0B]" />
            <h3 className="text-base font-semibold text-white">
              Récords Personales
            </h3>
          </div>
          <span className="text-xs text-slate-400">
            Histórico de {sessions.length} sesiones
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {personalRecordCards.map((rec) => {
            const Icon = rec.icon;
            return (
              <div
                key={rec.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-800/80 bg-[#131A2A] p-4 transition-colors hover:border-slate-700/80"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                      {rec.title}
                    </p>
                    <div className="mt-2 flex items-baseline gap-1.5">
                      <span className={`text-2xl font-bold tracking-tight ${rec.valueClass}`}>
                        {rec.value}
                      </span>
                      {rec.unit && (
                        <span className="text-xs font-medium text-slate-400">
                          {rec.unit}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className={`rounded-xl border p-2.5 ${rec.iconClasses}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                </div>

                <div className="mt-4 space-y-1 border-t border-slate-800/80 pt-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Rival</span>
                    <span
                      className="truncate font-medium text-slate-200"
                      title={rec.opponent}
                    >
                      {rec.date ? rec.opponent : '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Fecha</span>
                    <span className="text-slate-400">
                      {rec.date ? formatShortDateEs(rec.date) : 'Sin registro'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Resumen del Mes Actual vs Mes Anterior */}
      <section className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-5">
        <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-semibold text-white">
              Resumen Mensual: {monthComparison.currentLabel} vs{' '}
              {monthComparison.previousLabel}
            </h3>
            <p className="text-xs text-slate-400">
              Comparativa de volumen, frecuencia e intensidad respecto al mes anterior.
            </p>
          </div>
          <span className="inline-flex w-fit items-center gap-1.5 rounded-xl border border-slate-800 bg-[#0B0F19] px-3 py-1 text-xs text-slate-300">
            <Calendar className="h-3.5 w-3.5 text-[#10B981]" />
            {monthComparison.currentLabel}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {monthlyComparisonCards.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.id}
                className="rounded-xl border border-slate-800/90 bg-[#0B0F19]/75 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                    <Icon className="h-3.5 w-3.5 text-slate-400" />
                    {item.label}
                  </span>
                  <DeltaBadge delta={item.delta} />
                </div>

                <div className="mt-2.5 flex items-baseline gap-1.5">
                  <span className="text-2xl font-bold tracking-tight text-white">
                    {item.current}
                  </span>
                  {item.unit && (
                    <span className="text-xs font-medium text-slate-400">
                      {item.unit}
                    </span>
                  )}
                </div>

                <p className="mt-1.5 text-[11px] text-slate-500">
                  Mes anterior ({monthComparison.previousLabel}):{' '}
                  <span className="font-medium text-slate-300">
                    {item.previous}
                  </span>
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. Objetivos Activos (tabla `goals`) + Tendencia Recharts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Objetivos Activos */}
        <section className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Target className="h-5 w-5 text-[#10B981]" />
              <div>
                <h3 className="text-base font-semibold text-white">
                  Objetivos Activos
                </h3>
                <p className="text-xs text-slate-400">
                  Conectado a la tabla <code className="text-slate-300">goals</code>
                </p>
              </div>
            </div>
            <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs font-medium text-slate-300">
              {activeGoals.length}
            </span>
          </div>

          {goalsLoading ? (
            <div className="space-y-3 animate-pulse">
              {[...Array(3)].map((_, idx) => (
                <div key={idx} className="h-16 rounded-xl bg-[#0B0F19]" />
              ))}
            </div>
          ) : goalsError ? (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200 space-y-1">
              <p className="font-semibold text-amber-300">
                No se pudo leer la tabla goals
              </p>
              <p className="text-amber-200/80">{goalsError}</p>
            </div>
          ) : activeGoals.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-[#0B0F19]/50 p-6 text-center text-xs text-slate-400">
              No tienes objetivos activos registrados en Supabase. Añade filas en la
              tabla <code className="text-slate-200">goals</code> para seguir tu progreso aquí.
            </div>
          ) : (
            <div className="space-y-3.5">
              {activeGoals.map((goal) => {
                const barColor = goal.completed
                  ? 'bg-emerald-400'
                  : goal.percent >= 70
                    ? 'bg-[#10B981]'
                    : goal.percent >= 40
                      ? 'bg-amber-400'
                      : 'bg-sky-400';

                return (
                  <div
                    key={goal.id}
                    className="rounded-xl border border-slate-800/90 bg-[#0B0F19]/75 p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-100">
                          {goal.title}
                        </p>
                        {goal.deadline && (
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Meta: {formatShortDateEs(goal.deadline)}
                          </p>
                        )}
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          goal.completed
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-slate-800 text-slate-200'
                        }`}
                      >
                        {goal.percent}%
                      </span>
                    </div>

                    {/* Barra de progreso */}
                    <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                        style={{ width: `${goal.percent}%` }}
                      />
                    </div>

                    <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                      <span>
                        <strong className="font-semibold text-slate-200">
                          {goal.currentValue}
                        </strong>{' '}
                        / {goal.targetValue} {goal.unit}
                      </span>
                      {goal.completed && (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" />
                          Completado
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Gráfico Recharts de Workload Score */}
        <section className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-5 lg:col-span-7 flex flex-col">
          <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-semibold text-white">
                Tendencia de Carga (Workload)
              </h3>
              <p className="text-xs text-slate-400">
                Últimas 10 sesiones registradas
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />
                Workload (pts)
              </span>
            </div>
          </div>

          <div className="h-64 w-full flex-1 min-h-[240px]">
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={chartData}
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="workloadGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#1E293B"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="date"
                    stroke="#64748B"
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    stroke="#64748B"
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B0F19',
                      borderColor: '#334155',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#F1F5F9',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="workload"
                    name="Workload Score"
                    stroke="#10B981"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#workloadGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-800 text-xs text-slate-400">
                Sincroniza con Footbar o añade sesiones para ver la evolución de carga.
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
