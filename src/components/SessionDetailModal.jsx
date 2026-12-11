import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  X,
  Timer,
  Route,
  Zap,
  Flame,
  Activity,
  Target,
  Crosshair,
  Gauge,
  Save,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  TrendingDown,
  ClipboardCheck,
  Trophy,
  Calendar,
  Footprints,
  Brain,
  Sparkles,
  Loader2,
  Compass,
  HeartPulse,
  RefreshCw,
  ArrowLeftRight,
  Clock,
} from 'lucide-react';
import {
  getSessionWorkload,
  getSessionShotSpeedKmh,
  getSessionIntensityMPerMin,
  getEffectiveSession,
  getSessionHalvesComparison,
  isMatchSession,
  resolveSessionOpponent,
  calculateWorkloadScore,
  analyzeSessionPerformance,
} from '../utils/metrics';

const POSITION_SUGGESTIONS = [
  'CAD',
  'CAI',
  'LD',
  'LI',
  'DFC',
  'MCD',
  'MC',
  'MCO',
  'ED',
  'EI',
  'DC',
  'POR',
  'Carrilero',
  'Lateral',
  'Defensa central',
  'Mediocentro',
  'Mediapunta',
  'Extremo',
  'Delantero',
  'Portero',
];

const SURFACE_OPTIONS = [
  'Césped artificial',
  'Césped natural',
  'Fútbol sala',
  'Tierra',
];

function getRpeMeta(rpe) {
  const value = Number(rpe);
  if (!Number.isFinite(value) || value < 1) {
    return {
      label: 'Sin valorar',
      badgeClass: 'bg-slate-800 text-slate-300 border-slate-700',
      activeClass: 'bg-slate-700 text-white border-slate-500',
    };
  }
  if (value <= 3) {
    return {
      label: 'Suave',
      badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
      activeClass: 'bg-emerald-500 text-[#0B0F19] border-emerald-400',
    };
  }
  if (value <= 6) {
    return {
      label: 'Moderado',
      badgeClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
      activeClass: 'bg-sky-400 text-[#0B0F19] border-sky-300',
    };
  }
  if (value <= 8) {
    return {
      label: 'Intenso',
      badgeClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
      activeClass: 'bg-amber-400 text-[#0B0F19] border-amber-300',
    };
  }
  return {
    label: 'Máximo',
    badgeClass: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
    activeClass: 'bg-rose-500 text-white border-rose-400',
  };
}

function formatDateEs(rawDate) {
  if (!rawDate) return 'Sin fecha';
  const dateStr = String(rawDate).slice(0, 10);
  const parts = dateStr.split('-').map(Number);
  const date =
    parts.length === 3 && parts.every((n) => Number.isFinite(n))
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date(rawDate);
  if (Number.isNaN(date.getTime())) return String(rawDate);
  return date.toLocaleDateString('es-ES', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function MetricTile({ icon: Icon, label, value, accentClass = 'text-slate-300' }) {
  return (
    <div className="rounded-xl border border-slate-800/90 bg-[#0B0F19]/80 p-3">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
        {Icon && <Icon className={`h-3.5 w-3.5 ${accentClass}`} />}
        <span>{label}</span>
      </div>
      <div className="mt-1 text-base font-bold text-white">{value}</div>
    </div>
  );
}

export function SessionDetailModal({
  session,
  allSessions = [],
  metricsMode = 'real',
  onClose,
  onSave,
  onAnalyze,
}) {
  const [form, setForm] = useState({
    opponent: '',
    position: '',
    is_starter: null,
    goals: 0,
    assists: 0,
    rpe: null,
    surface: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [aiError, setAiError] = useState(null);
  const [activeTab, setActiveTab] = useState('detail');
  const [compareSessionId, setCompareSessionId] = useState('');

  const isMatch = session ? isMatchSession(session) : false;

  const comparableSessions = useMemo(() => {
    if (!session || !Array.isArray(allSessions)) return [];
    const currentIsMatch = isMatchSession(session);
    return [...allSessions]
      .filter((s) => s && s.id !== session.id && isMatchSession(s) === currentIsMatch)
      .sort((a, b) =>
        String(b.date || b.created_at || '').localeCompare(
          String(a.date || a.created_at || '')
        )
      );
  }, [allSessions, session]);

  useEffect(() => {
    if (!session) return;
    setForm({
      opponent: session.opponent ?? '',
      position: session.position ?? '',
      is_starter:
        typeof session.is_starter === 'boolean' ? session.is_starter : null,
      goals: Number.isFinite(Number(session.goals)) ? Number(session.goals) : 0,
      assists: Number.isFinite(Number(session.assists))
        ? Number(session.assists)
        : 0,
      rpe:
        session.rpe != null && Number.isFinite(Number(session.rpe))
          ? Number(session.rpe)
          : null,
      surface: session.surface ?? '',
      notes: session.notes ?? '',
    });
    setSaveError(null);
    setSaveSuccess(false);
    setAiError(null);
    setActiveTab('detail');

    const currentIsMatch = isMatchSession(session);
    const others = (Array.isArray(allSessions) ? allSessions : [])
      .filter((s) => s && s.id !== session.id && isMatchSession(s) === currentIsMatch)
      .sort((a, b) =>
        String(b.date || b.created_at || '').localeCompare(
          String(a.date || a.created_at || '')
        )
      );
    setCompareSessionId(others[0]?.id ? String(others[0].id) : '');
  }, [session?.id]);

  useEffect(() => {
    if (!session) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [session, onClose]);

  const triggerAiAnalysis = useCallback(
    async (targetSessionId) => {
      if (!targetSessionId || typeof onAnalyze !== 'function') return;
      setAnalyzingAi(true);
      setAiError(null);
      try {
        await onAnalyze(targetSessionId);
      } catch (err) {
        setAiError(
          err?.message || 'No se pudo completar el análisis IA de esta sesión.'
        );
      } finally {
        setAnalyzingAi(false);
      }
    },
    [onAnalyze]
  );

  const effectiveSession = useMemo(
    () => (session ? getEffectiveSession(session, metricsMode) : null),
    [session, metricsMode]
  );

  const previewWorkload = useMemo(() => {
    if (!session) return 0;
    return form.rpe != null
      ? calculateWorkloadScore({ ...session, rpe: form.rpe })
      : getSessionWorkload(session);
  }, [session, form.rpe]);

  const coachAnalysis = useMemo(() => {
    if (!effectiveSession) return null;
    const liveSession = {
      ...effectiveSession,
      opponent: form.opponent.trim() || null,
      position: form.position.trim() || null,
      is_starter: form.is_starter,
      goals: Math.max(0, Number(form.goals) || 0),
      assists: Math.max(0, Number(form.assists) || 0),
      rpe: form.rpe != null ? Math.min(10, Math.max(1, Number(form.rpe))) : null,
      surface: form.surface.trim() || null,
      notes: form.notes.trim() || null,
      workload_score: previewWorkload,
    };
    return analyzeSessionPerformance(liveSession, allSessions);
  }, [effectiveSession, form, previewWorkload, allSessions]);

  const comparedSessionRaw = useMemo(
    () =>
      comparableSessions.find((s) => String(s.id) === String(compareSessionId)) ||
      comparableSessions[0] ||
      null,
    [comparableSessions, compareSessionId]
  );

  const comparedEffectiveSession = useMemo(
    () =>
      comparedSessionRaw
        ? getEffectiveSession(comparedSessionRaw, metricsMode)
        : null,
    [comparedSessionRaw, metricsMode]
  );

  const currentHalves = useMemo(
    () => (session ? getSessionHalvesComparison(session) : null),
    [session]
  );

  const comparedHalves = useMemo(
    () =>
      comparedSessionRaw ? getSessionHalvesComparison(comparedSessionRaw) : null,
    [comparedSessionRaw]
  );

  if (!session || !effectiveSession) return null;

  const shotSpeedKmh = getSessionShotSpeedKmh(session);
  const rpeMeta = getRpeMeta(form.rpe);
  const aiAnalysis = session.ai_analysis || null;
  const realMetrics = aiAnalysis?.real_metrics || null;
  const sensorIntensityMPerMin = getSessionIntensityMPerMin(session);

  const handleStep = (field, delta) => {
    setSaveSuccess(false);
    setForm((prev) => ({
      ...prev,
      [field]: Math.max(0, (Number(prev[field]) || 0) + delta),
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    setSaveSuccess(false);

    const payload = {
      opponent: isMatch ? form.opponent.trim() || null : null,
      position: form.position.trim() || null,
      is_starter: isMatch ? form.is_starter : null,
      goals: isMatch ? Math.max(0, Number(form.goals) || 0) : 0,
      assists: isMatch ? Math.max(0, Number(form.assists) || 0) : 0,
      rpe: form.rpe != null ? Math.min(10, Math.max(1, Number(form.rpe))) : null,
      surface: form.surface.trim() || null,
      notes: form.notes.trim() || null,
    };

    try {
      await onSave(session.id, payload);
      setSaveSuccess(true);
      // Dispara re-análisis IA automáticamente en segundo plano para actualizar modal y Dashboard al instante
      if (typeof onAnalyze === 'function') {
        void triggerAiAnalysis(session.id);
      }
    } catch (err) {
      setSaveError(
        err?.message || 'No se pudieron guardar los cambios en la sesión.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-detail-title"
    >
      <div
        className="relative flex h-[94dvh] max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-slate-800 bg-[#131A2A] shadow-2xl sm:h-auto sm:max-h-[92vh] sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera fija / sticky */}
        <div className="shrink-0 border-b border-slate-800/80 bg-[#131A2A]/95 px-4 py-3.5 backdrop-blur-md sm:px-6 sm:py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold sm:px-2.5 ${
                    session.type === 'Partido'
                      ? 'bg-[#F59E0B]/15 text-[#F59E0B]'
                      : 'bg-[#10B981]/15 text-[#10B981]'
                  }`}
                >
                  {session.type || 'Sesión'}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 sm:text-xs">
                  <Calendar className="h-3.5 w-3.5 shrink-0" />
                  {formatDateEs(session.date)}
                </span>
                <span className="inline-flex items-center gap-1 rounded-lg bg-[#10B981]/15 px-2 py-0.5 text-[11px] font-semibold text-[#10B981] sm:px-2.5 sm:text-xs">
                  <Flame className="h-3.5 w-3.5 shrink-0" />
                  {previewWorkload} pts carga
                </span>
              </div>
              <h3
                id="session-detail-title"
                className="truncate text-base font-bold text-white sm:text-xl"
              >
                {session.title}
              </h3>
              {isMatch && form.opponent.trim() && (
                <p className="truncate text-xs font-medium text-slate-300">
                  Rival: <span className="text-white">{form.opponent}</span>
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar detalle de sesión"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-800 bg-[#0B0F19] text-slate-400 transition hover:border-slate-700 hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Pestañas del modal: Detalle vs Comparar con otra sesión */}
          <div className="mt-3 grid grid-cols-2 gap-2 sm:mt-3.5 sm:flex sm:flex-wrap sm:items-center">
            <button
              type="button"
              onClick={() => setActiveTab('detail')}
              className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition cursor-pointer sm:min-h-0 sm:px-3.5 sm:text-xs ${
                activeTab === 'detail'
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-800 bg-[#0B0F19]/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <ClipboardCheck className="h-3.5 w-3.5 shrink-0" />
              <span>Detalle y análisis</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('compare')}
              className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition cursor-pointer sm:min-h-0 sm:px-3.5 sm:text-xs ${
                activeTab === 'compare'
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-800 bg-[#0B0F19]/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
              <span className="sm:hidden">Comparar sesión</span>
              <span className="hidden sm:inline">Comparar con otra sesión</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">

        {activeTab === 'compare' ? (() => {
          if (!comparedSessionRaw || !comparedEffectiveSession) {
            return (
              <div className="p-6">
                <div className="rounded-2xl border border-dashed border-slate-800 bg-[#0B0F19]/70 p-8 text-center text-sm text-slate-400">
                  {isMatch
                    ? 'Necesitas al menos 2 partidos para comparar.'
                    : 'Necesitas al menos 2 entrenamientos para comparar.'}
                </div>
              </div>
            );
          }

          const currentIntensity =
            isMatch && metricsMode === 'real' && realMetrics?.intensity_m_min != null
              ? Number(realMetrics.intensity_m_min)
              : getSessionIntensityMPerMin(effectiveSession);
          const comparedRealMetrics =
            comparedSessionRaw.ai_analysis?.real_metrics || null;
          const comparedIntensity =
            isMatch && metricsMode === 'real' && comparedRealMetrics?.intensity_m_min != null
              ? Number(comparedRealMetrics.intensity_m_min)
              : getSessionIntensityMPerMin(comparedEffectiveSession);

          const currentRpeVal =
            form.rpe != null && Number.isFinite(Number(form.rpe))
              ? Number(form.rpe)
              : null;
          const comparedRpeVal =
            comparedSessionRaw.rpe != null &&
            Number.isFinite(Number(comparedSessionRaw.rpe)) &&
            Number(comparedSessionRaw.rpe) > 0
              ? Number(comparedSessionRaw.rpe)
              : null;

          const comparisonRows = [
            {
              key: 'distance_km',
              label: 'Distancia',
              unit: 'km',
              decimals: 2,
              current: Number(effectiveSession.distance_km ?? 0),
              compared: Number(comparedEffectiveSession.distance_km ?? 0),
              higherIsBetter: true,
            },
            {
              key: 'duration_minutes',
              label: 'Tiempo',
              unit: 'min',
              decimals: 0,
              current: Number(effectiveSession.duration_minutes ?? 0),
              compared: Number(comparedEffectiveSession.duration_minutes ?? 0),
              higherIsBetter: true,
            },
            {
              key: 'intensity_m_min',
              label: 'Ritmo',
              unit: 'm/min',
              decimals: 1,
              current: Number(currentIntensity ?? 0),
              compared: Number(comparedIntensity ?? 0),
              higherIsBetter: true,
            },
            {
              key: 'high_intensity_km',
              label: 'Alta Intensidad',
              unit: 'km',
              decimals: 2,
              current: Number(effectiveSession.high_intensity_km ?? 0),
              compared: Number(comparedEffectiveSession.high_intensity_km ?? 0),
              higherIsBetter: true,
            },
            {
              key: 'sprints',
              label: 'Sprints',
              unit: '',
              decimals: 0,
              current: Number(effectiveSession.sprints ?? 0),
              compared: Number(comparedEffectiveSession.sprints ?? 0),
              higherIsBetter: true,
            },
            {
              key: 'max_speed_kmh',
              label: 'Vel. punta',
              unit: 'km/h',
              decimals: 1,
              current: Number(session.max_speed_kmh ?? 0),
              compared: Number(comparedSessionRaw.max_speed_kmh ?? 0),
              higherIsBetter: true,
            },
            {
              key: 'passes',
              label: 'Pases',
              unit: '',
              decimals: 0,
              current: Number(session.passes ?? 0),
              compared: Number(comparedSessionRaw.passes ?? 0),
              higherIsBetter: true,
            },
            {
              key: 'shots',
              label: 'Tiros',
              unit: '',
              decimals: 0,
              current: Number(session.shots ?? 0),
              compared: Number(comparedSessionRaw.shots ?? 0),
              higherIsBetter: true,
            },
            {
              key: 'shot_speed',
              label: 'Potencia de tiro',
              unit: 'km/h',
              decimals: 1,
              current: getSessionShotSpeedKmh(session),
              compared: getSessionShotSpeedKmh(comparedSessionRaw),
              higherIsBetter: true,
              hideZeroAsDash: true,
            },
            ...(isMatch
              ? [
                  {
                    key: 'goals',
                    label: 'Goles',
                    unit: '',
                    decimals: 0,
                    current: Math.max(0, Number(form.goals ?? 0)),
                    compared: Math.max(0, Number(comparedSessionRaw.goals ?? 0)),
                    higherIsBetter: true,
                  },
                  {
                    key: 'assists',
                    label: 'Asistencias',
                    unit: '',
                    decimals: 0,
                    current: Math.max(0, Number(form.assists ?? 0)),
                    compared: Math.max(0, Number(comparedSessionRaw.assists ?? 0)),
                    higherIsBetter: true,
                  },
                ]
              : []),
            {
              key: 'workload',
              label: 'Carga (Workload)',
              unit: 'pts',
              decimals: 1,
              current: Number(previewWorkload ?? 0),
              compared: Number(getSessionWorkload(comparedSessionRaw) ?? 0),
              higherIsBetter: true,
            },
            {
              key: 'rpe',
              label: 'RPE',
              unit: '/10',
              decimals: 0,
              current: currentRpeVal,
              compared: comparedRpeVal,
              higherIsBetter: false,
              nullable: true,
            },
          ];

          const bothHaveHalves =
            isMatchSession(session) &&
            isMatchSession(comparedSessionRaw) &&
            Boolean(currentHalves) &&
            Boolean(comparedHalves);

          const formatMetricVal = (val, decimals, unit, nullable, hideZeroAsDash) => {
            if (nullable && (val == null || !Number.isFinite(val))) return '—';
            if (hideZeroAsDash && (!Number.isFinite(val) || val <= 0)) return '—';
            const n = Number(val) || 0;
            const numStr = decimals > 0 ? n.toFixed(decimals) : String(Math.round(n));
            if (!unit) return numStr;
            return unit === '/10' ? `${numStr}/10` : `${numStr} ${unit}`;
          };

          const renderDiffBadge = (delta, decimals, unit, higherIsBetter = true) => {
            if (delta == null || !Number.isFinite(delta)) {
              return (
                <span className="rounded-lg border border-slate-800 bg-slate-900/70 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                  —
                </span>
              );
            }
            const eps = 10 ** -(decimals + 1);
            if (Math.abs(delta) < eps) {
              return (
                <span className="rounded-lg border border-slate-700/80 bg-slate-800/80 px-2 py-0.5 text-[11px] font-semibold text-slate-400">
                  0{unit && unit !== '/10' ? ` ${unit}` : ''}
                </span>
              );
            }
            const isPositive = delta > 0;
            const isGood = higherIsBetter ? isPositive : !isPositive;
            const sign = isPositive ? '+' : '';
            const numStr =
              decimals > 0 ? delta.toFixed(decimals) : String(Math.round(delta));
            const suffix = unit && unit !== '/10' ? ` ${unit}` : '';
            return (
              <span
                className={`rounded-lg border px-2 py-0.5 text-[11px] font-semibold ${
                  isGood
                    ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                    : 'border-rose-500/35 bg-rose-500/15 text-rose-300'
                }`}
              >
                {sign}
                {numStr}
                {suffix}
              </span>
            );
          };

          return (
            <div className="space-y-4 p-4 sm:space-y-5 sm:p-6">
              {/* Selector de sesión a comparar */}
              <div className="rounded-2xl border border-slate-800 bg-[#0B0F19]/85 p-3.5 space-y-3 sm:p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h4 className="text-sm font-semibold text-white">
                      Comparativa lado a lado
                    </h4>
                    <p className="text-xs text-slate-400">
                      {isMatch
                        ? `Elige otro partido guardado para contrastar tus métricas (${
                            metricsMode === 'real' ? 'modo juego real' : 'sensor completo'
                          }).`
                        : 'Elige otro entrenamiento guardado para contrastar tus métricas (sesión completa).'}
                    </p>
                  </div>
                </div>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Comparar con:
                  </span>
                  <select
                    value={String(comparedSessionRaw.id)}
                    onChange={(e) => setCompareSessionId(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-[#131A2A] px-3 py-2.5 text-sm text-white focus:border-[#10B981] focus:outline-none cursor-pointer"
                  >
                    {comparableSessions.map((item) => {
                      const opp = isMatch ? resolveSessionOpponent(item) : null;
                      const labelExtra =
                        isMatch && opp && opp !== item.title
                          ? `${item.title} (vs ${opp})`
                          : item.title || opp || 'Sesión';
                      return (
                        <option key={item.id} value={String(item.id)}>
                          {formatDateEs(item.date)} · {item.type || 'Sesión'} ·{' '}
                          {labelExtra}
                        </option>
                      );
                    })}
                  </select>
                </label>

                <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                      Sesión actual
                    </p>
                    <p className="mt-0.5 truncate text-xs font-bold text-white">
                      {session.title}
                    </p>
                    <p className="text-[11px] text-slate-300">
                      {formatDateEs(session.date)} · {session.type || 'Sesión'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-700/80 bg-[#131A2A]/90 px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Sesión elegida
                    </p>
                    <p className="mt-0.5 truncate text-xs font-bold text-white">
                      {comparedSessionRaw.title}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {formatDateEs(comparedSessionRaw.date)} ·{' '}
                      {comparedSessionRaw.type || 'Sesión'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Comparativa de las 11 métricas: filas compactas en móvil + tabla en desktop */}
              <div className="rounded-2xl border border-slate-800/90 bg-[#0B0F19]/80">
                {/* Móvil (< sm): filas compactas adaptadas a 360px sin scroll horizontal */}
                <div className="divide-y divide-slate-800/60 sm:hidden">
                  {comparisonRows.map((row) => {
                    const missingOne =
                      (row.nullable &&
                        (row.current == null || row.compared == null)) ||
                      (row.hideZeroAsDash &&
                        (row.current <= 0 || row.compared <= 0));
                    const delta = missingOne
                      ? null
                      : Number(row.current) - Number(row.compared);

                    return (
                      <div key={`mob-${row.key}`} className="px-3.5 py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-200">
                            {row.label}
                          </span>
                          <div className="shrink-0">
                            {renderDiffBadge(
                              delta,
                              row.decimals,
                              row.unit,
                              row.higherIsBetter
                            )}
                          </div>
                        </div>
                        <div className="mt-1.5 grid grid-cols-2 gap-2 text-xs">
                          <div className="flex items-baseline justify-between gap-1 rounded-lg bg-[#131A2A]/75 px-2.5 py-1.5">
                            <span className="text-[10px] font-medium uppercase tracking-wider text-emerald-400/90">
                              Actual
                            </span>
                            <span className="whitespace-nowrap font-bold text-white">
                              {formatMetricVal(
                                row.current,
                                row.decimals,
                                row.unit,
                                row.nullable,
                                row.hideZeroAsDash
                              )}
                            </span>
                          </div>
                          <div className="flex items-baseline justify-between gap-1 rounded-lg bg-[#131A2A]/45 px-2.5 py-1.5">
                            <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                              Elegida
                            </span>
                            <span className="whitespace-nowrap font-medium text-slate-300">
                              {formatMetricVal(
                                row.compared,
                                row.decimals,
                                row.unit,
                                row.nullable,
                                row.hideZeroAsDash
                              )}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop (>= sm): tabla completa */}
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full min-w-[460px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                        <th className="px-4 py-3">Métrica</th>
                        <th className="px-3 py-3 text-right text-emerald-300">
                          Sesión actual
                        </th>
                        <th className="px-3 py-3 text-right text-slate-300">
                          Sesión elegida
                        </th>
                        <th className="px-4 py-3 text-right">Diferencial</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {comparisonRows.map((row) => {
                        const missingOne =
                          (row.nullable &&
                            (row.current == null || row.compared == null)) ||
                          (row.hideZeroAsDash &&
                            (row.current <= 0 || row.compared <= 0));
                        const delta = missingOne
                          ? null
                          : Number(row.current) - Number(row.compared);

                        return (
                          <tr
                            key={row.key}
                            className="transition-colors hover:bg-slate-800/25"
                          >
                            <td className="px-4 py-2.5 font-medium text-slate-200">
                              {row.label}
                            </td>
                            <td className="px-3 py-2.5 text-right font-bold text-white">
                              {formatMetricVal(
                                row.current,
                                row.decimals,
                                row.unit,
                                row.nullable,
                                row.hideZeroAsDash
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right font-medium text-slate-300">
                              {formatMetricVal(
                                row.compared,
                                row.decimals,
                                row.unit,
                                row.nullable,
                                row.hideZeroAsDash
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {renderDiffBadge(
                                delta,
                                row.decimals,
                                row.unit,
                                row.higherIsBetter
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mini-comparativa de 1.ª y 2.ª Partes si ambos son partidos con halves_comparison */}
              {bothHaveHalves && (
                <div className="space-y-3 rounded-2xl border border-emerald-500/25 bg-[#0B0F19]/85 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h5 className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                        Comparativa por partes (1.ª y 2.ª Parte)
                      </h5>
                      <p className="text-[11px] text-slate-400">
                        Contraste directo entre las mitades de ambos partidos.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-semibold text-emerald-300">
                        Actual 2.ª vs 1.ª:{' '}
                        {currentHalves.diff.pace_change_pct > 0 ? '+' : ''}
                        {currentHalves.diff.pace_change_pct.toFixed(1)}%
                      </span>
                      <span className="rounded-lg border border-slate-700 bg-[#131A2A] px-2 py-0.5 font-medium text-slate-300">
                        Elegida 2.ª vs 1.ª:{' '}
                        {comparedHalves.diff.pace_change_pct > 0 ? '+' : ''}
                        {comparedHalves.diff.pace_change_pct.toFixed(1)}%
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {[
                      {
                        label: '1.ª Parte',
                        curr: currentHalves.first_half,
                        comp: comparedHalves.first_half,
                      },
                      {
                        label: '2.ª Parte',
                        curr: currentHalves.second_half,
                        comp: comparedHalves.second_half,
                      },
                    ].map((block) => (
                      <div
                        key={block.label}
                        className="rounded-xl border border-slate-800 bg-[#131A2A]/85 p-3.5 space-y-2.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-emerald-300">
                            {block.label}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {block.curr.duration_minutes}m vs{' '}
                            {block.comp.duration_minutes}m
                          </span>
                        </div>
                        <div className="space-y-1.5 text-xs">
                          {[
                            {
                              name: 'Distancia',
                              c: block.curr.distance_km,
                              o: block.comp.distance_km,
                              dec: 2,
                              unit: 'km',
                            },
                            {
                              name: 'Ritmo',
                              c: block.curr.intensity_m_min,
                              o: block.comp.intensity_m_min,
                              dec: 1,
                              unit: 'm/min',
                            },
                            {
                              name: 'Sprints',
                              c: block.curr.sprints,
                              o: block.comp.sprints,
                              dec: 0,
                              unit: '',
                            },
                            {
                              name: 'Balones',
                              c: block.curr.balls_played,
                              o: block.comp.balls_played,
                              dec: 0,
                              unit: '',
                            },
                          ].map((m) => (
                            <div
                              key={m.name}
                              className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg bg-[#0B0F19]/65 px-2.5 py-1.5"
                            >
                              <span className="text-slate-400">{m.name}</span>
                              <div className="flex items-center gap-1.5 sm:gap-2">
                                <span className="whitespace-nowrap font-semibold text-white">
                                  {m.dec > 0 ? m.c.toFixed(m.dec) : m.c}
                                  {m.unit ? ` ${m.unit}` : ''}
                                </span>
                                <span className="whitespace-nowrap text-[11px] text-slate-500">
                                  vs {m.dec > 0 ? m.o.toFixed(m.dec) : m.o}
                                </span>
                                {renderDiffBadge(m.c - m.o, m.dec, m.unit, true)}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-700 bg-[#131A2A] px-4 py-2 text-sm font-medium text-slate-300 transition hover:text-white cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          );
        })() : (
        <div className="space-y-5 p-4 sm:space-y-6 sm:p-6">
          {/* Métricas físicas */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Métricas Físicas
              </h4>
              {isMatch && realMetrics && (
                <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  {metricsMode === 'real'
                    ? 'Mostrando juego real IA'
                    : 'Mostrando sensor completo'}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
              <MetricTile
                icon={Timer}
                label="Duración"
                value={`${effectiveSession.duration_minutes ?? 0} min`}
                accentClass="text-slate-400"
              />
              <MetricTile
                icon={Route}
                label="Distancia"
                value={`${Number(effectiveSession.distance_km ?? 0).toFixed(2)} km`}
                accentClass="text-[#10B981]"
              />
              <MetricTile
                icon={Activity}
                label="Alta intensidad"
                value={`${Number(effectiveSession.high_intensity_km ?? 0).toFixed(2)} km`}
                accentClass="text-sky-400"
              />
              <MetricTile
                icon={Footprints}
                label="Sprints"
                value={effectiveSession.sprints ?? 0}
                accentClass="text-purple-400"
              />
              <MetricTile
                icon={Zap}
                label="Vel. máxima"
                value={`${Number(effectiveSession.max_speed_kmh ?? 0).toFixed(1)} km/h`}
                accentClass="text-[#F59E0B]"
              />
              <MetricTile
                icon={Flame}
                label="Workload"
                value={`${previewWorkload} pts`}
                accentClass="text-[#10B981]"
              />
            </div>

            {/* Comparativa rápida Juego real vs Sensor total (solo partidos) */}
            {isMatch && realMetrics && (
              <div className="rounded-xl border border-emerald-500/20 bg-[#0B0F19]/80 p-3.5">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    Comparativa: Juego real vs Sensor total
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Sin calentamiento ni descanso
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
                  <div className="rounded-lg border border-slate-800/80 bg-[#131A2A]/70 px-2.5 py-2">
                    <p className="text-[10px] text-slate-400">Duración</p>
                    <p className="font-bold text-emerald-300">
                      {realMetrics.duration_minutes} min
                    </p>
                    <p className="text-[10px] text-slate-500">
                      Total: {session.duration_minutes ?? 0} min
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-800/80 bg-[#131A2A]/70 px-2.5 py-2">
                    <p className="text-[10px] text-slate-400">Distancia</p>
                    <p className="font-bold text-emerald-300">
                      {Number(realMetrics.distance_km).toFixed(2)} km
                    </p>
                    <p className="text-[10px] text-slate-500">
                      Total: {Number(session.distance_km ?? 0).toFixed(2)} km
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-800/80 bg-[#131A2A]/70 px-2.5 py-2">
                    <p className="text-[10px] text-slate-400">Alta intensidad</p>
                    <p className="font-bold text-emerald-300">
                      {Number(realMetrics.high_intensity_km).toFixed(2)} km
                    </p>
                    <p className="text-[10px] text-slate-500">
                      Total: {Number(session.high_intensity_km ?? 0).toFixed(2)} km
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-800/80 bg-[#131A2A]/70 px-2.5 py-2">
                    <p className="text-[10px] text-slate-400">Sprints</p>
                    <p className="font-bold text-emerald-300">
                      {realMetrics.sprints}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      Total: {session.sprints ?? 0}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-800/80 bg-[#131A2A]/70 px-2.5 py-2">
                    <p className="text-[10px] text-slate-400">Intensidad</p>
                    <p className="font-bold text-emerald-300">
                      {Number(realMetrics.intensity_m_min).toFixed(1)} m/min
                    </p>
                    <p className="text-[10px] text-slate-500">
                      Total: {sensorIntensityMPerMin.toFixed(1)} m/min
                    </p>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Métricas técnicas */}
          <section className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Métricas Técnicas
            </h4>
            <div
              className={`grid grid-cols-2 gap-2.5 ${
                isMatch ? 'sm:grid-cols-4' : 'sm:grid-cols-3'
              }`}
            >
              <MetricTile
                icon={Target}
                label="Pases"
                value={session.passes ?? 0}
                accentClass="text-sky-400"
              />
              <MetricTile
                icon={Crosshair}
                label="Tiros"
                value={session.shots ?? 0}
                accentClass="text-amber-400"
              />
              <MetricTile
                icon={Gauge}
                label="Vel. máx. tiro"
                value={shotSpeedKmh > 0 ? `${shotSpeedKmh.toFixed(1)} km/h` : '—'}
                accentClass="text-rose-400"
              />
              {isMatch && (
                <MetricTile
                  icon={Trophy}
                  label="Goles / Asist."
                  value={`${form.goals}G · ${form.assists}A`}
                  accentClass="text-[#10B981]"
                />
              )}
            </div>
          </section>

          {/* Análisis IA del Entrenador (Gemini) + fallback determinista */}
          <section className="space-y-3.5 rounded-2xl border border-slate-800/90 bg-[#0B0F19]/85 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
                  {aiAnalysis ? (
                    <Brain className="h-4 w-4" />
                  ) : (
                    <ClipboardCheck className="h-4 w-4" />
                  )}
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-white">
                    {aiAnalysis
                      ? 'Análisis IA del Entrenador'
                      : 'Análisis del Entrenador'}
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    {analyzingAi
                      ? 'Actualizando informe táctico con Gemini...'
                      : aiAnalysis
                        ? 'Informe táctico generado por Gemini con bloques de 5 min y datos manuales'
                        : 'Vista local en vivo · Pulsa para generar el informe completo con IA'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {typeof onAnalyze === 'function' && (
                  <button
                    type="button"
                    onClick={() => triggerAiAnalysis(session.id)}
                    disabled={analyzingAi}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-60 cursor-pointer"
                  >
                    {analyzingAi ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {analyzingAi
                        ? 'Analizando...'
                        : aiAnalysis
                          ? 'Re-analizar con IA'
                          : 'Analizar con IA'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {aiError && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                <span>{aiError}</span>
              </div>
            )}

            {aiAnalysis ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-slate-800 bg-[#131A2A]/90 px-3.5 py-3 space-y-1.5">
                  <p className="text-xs font-semibold leading-relaxed text-white">
                    {aiAnalysis.headline}
                  </p>
                  {aiAnalysis.real_match_summary && (
                    <p className="text-xs leading-relaxed text-slate-300">
                      {aiAnalysis.real_match_summary}
                    </p>
                  )}
                </div>

                {/* Desglose por Fases y Partes (solo partidos) */}
                {isMatch &&
                  ((Array.isArray(aiAnalysis.detected_phases) &&
                    aiAnalysis.detected_phases.length > 0) ||
                    realMetrics ||
                    currentHalves) && (
                  <div className="space-y-3 rounded-xl border border-slate-800/90 bg-[#131A2A]/60 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                        Desglose por Fases y Partes
                      </p>
                      {realMetrics && (
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-semibold text-emerald-300">
                            Real: {realMetrics.duration_minutes} min ·{' '}
                            {Number(realMetrics.distance_km).toFixed(2)} km ·{' '}
                            {Number(realMetrics.intensity_m_min).toFixed(1)} m/min
                          </span>
                          <span className="rounded-lg border border-slate-700/80 bg-[#0B0F19]/80 px-2 py-0.5 text-slate-400">
                            Sensor: {Math.round(Number(session.duration_minutes ?? 0))} min ·{' '}
                            {Number(session.distance_km ?? 0).toFixed(2)} km ·{' '}
                            {Number(sensorIntensityMPerMin).toFixed(1)} m/min
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Desglose por fase: tarjetas apiladas en móvil (< sm) + tabla en desktop (hidden sm:block) */}
                    {Array.isArray(aiAnalysis.detected_phases) &&
                      aiAnalysis.detected_phases.length > 0 && (() => {
                        const normalizedPhases = aiAnalysis.detected_phases.map((ph, idx) => {
                          const phaseName = String(ph.phase || '');
                          const isFirstHalfRow =
                            !/2\.?ª?|segunda|\b2a\b/i.test(phaseName) &&
                            /1\.?ª|\b1a\b|primera|1er\s*tiempo/i.test(phaseName);
                          const isSecondHalfRow =
                            /2\.?ª|\b2a\b|segunda|2\.?º?\s*tiempo/i.test(phaseName);
                          const isPlaying =
                            typeof ph.is_playing_time === 'boolean'
                              ? ph.is_playing_time
                              : (isFirstHalfRow ||
                                  isSecondHalfRow ||
                                  /partido|juego/i.test(phaseName)) &&
                                !/calentamiento|descanso|final|vuelta/i.test(
                                  phaseName
                                );

                          const rawStats =
                            ph.stats && typeof ph.stats === 'object'
                              ? ph.stats
                              : isFirstHalfRow && currentHalves?.first_half
                                ? currentHalves.first_half
                                : isSecondHalfRow && currentHalves?.second_half
                                  ? currentHalves.second_half
                                  : null;

                          const durVal =
                            rawStats?.duration_minutes != null &&
                            Number.isFinite(Number(rawStats.duration_minutes))
                              ? Math.round(Number(rawStats.duration_minutes))
                              : null;

                          const distVal =
                            rawStats?.distance_km != null &&
                            Number.isFinite(Number(rawStats.distance_km))
                              ? Number(rawStats.distance_km)
                              : null;

                          const paceVal =
                            rawStats?.intensity_m_min != null &&
                            Number.isFinite(Number(rawStats.intensity_m_min))
                              ? Number(rawStats.intensity_m_min)
                              : durVal > 0 && distVal != null
                                ? (distVal * 1000) / durVal
                                : null;

                          const sprintsVal =
                            rawStats?.sprints != null &&
                            Number.isFinite(Number(rawStats.sprints))
                              ? Math.round(Number(rawStats.sprints))
                              : null;

                          const ballsVal =
                            rawStats?.balls_played != null &&
                            Number.isFinite(Number(rawStats.balls_played))
                              ? Math.round(Number(rawStats.balls_played))
                              : null;

                          return {
                            idx,
                            phase: ph.phase,
                            summary: ph.summary,
                            timeRange: ph.time_range || '—',
                            isPlaying,
                            durVal,
                            distVal,
                            paceVal,
                            sprintsVal,
                            ballsVal,
                          };
                        });

                        return (
                          <>
                            {/* Móvil (< sm): tarjetas apiladas compactas sin scroll horizontal */}
                            <div className="space-y-2 sm:hidden">
                              {normalizedPhases.map((row) => (
                                <div
                                  key={`mob-phase-${row.idx}`}
                                  className={`rounded-xl border p-3 ${
                                    row.isPlaying
                                      ? 'border-emerald-500/25 bg-emerald-500/[0.07]'
                                      : 'border-slate-800/80 bg-[#0B0F19]/75 opacity-85'
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <span
                                      className={`text-xs font-semibold ${
                                        row.isPlaying
                                          ? 'text-emerald-300'
                                          : 'text-slate-300'
                                      }`}
                                    >
                                      {row.phase}
                                    </span>
                                    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-slate-800 bg-[#131A2A] px-2 py-0.5 text-[10px] font-medium text-slate-400">
                                      <Clock className="h-2.5 w-2.5 text-slate-500" />
                                      {row.timeRange}
                                    </span>
                                  </div>

                                  {row.summary && (
                                    <p className="mt-1 text-[11px] leading-snug text-slate-400">
                                      {row.summary}
                                    </p>
                                  )}

                                  <div className="mt-2.5 grid grid-cols-6 gap-1.5 text-[11px]">
                                    <div className="col-span-2 rounded-lg bg-[#0B0F19]/80 px-2 py-1.5">
                                      <p className="text-[9px] uppercase tracking-wider text-slate-500">
                                        Tiempo
                                      </p>
                                      <p className="mt-0.5 whitespace-nowrap font-semibold text-slate-100">
                                        {row.durVal != null ? `${row.durVal} min` : '—'}
                                      </p>
                                    </div>
                                    <div className="col-span-2 rounded-lg bg-[#0B0F19]/80 px-2 py-1.5">
                                      <p className="text-[9px] uppercase tracking-wider text-slate-500">
                                        Distancia
                                      </p>
                                      <p className="mt-0.5 whitespace-nowrap font-semibold text-slate-100">
                                        {row.distVal != null
                                          ? `${row.distVal.toFixed(2)} km`
                                          : '—'}
                                      </p>
                                    </div>
                                    <div className="col-span-2 rounded-lg bg-[#0B0F19]/80 px-2 py-1.5">
                                      <p className="text-[9px] uppercase tracking-wider text-slate-500">
                                        Ritmo
                                      </p>
                                      <p className="mt-0.5 whitespace-nowrap font-semibold text-emerald-300">
                                        {row.paceVal != null
                                          ? `${row.paceVal.toFixed(1)} m/m`
                                          : '—'}
                                      </p>
                                    </div>
                                    <div className="col-span-3 flex items-center justify-between rounded-lg bg-[#0B0F19]/80 px-2.5 py-1.5">
                                      <span className="text-[9px] uppercase tracking-wider text-slate-500">
                                        Sprints
                                      </span>
                                      <span className="font-semibold text-slate-100">
                                        {row.sprintsVal != null ? row.sprintsVal : '—'}
                                      </span>
                                    </div>
                                    <div className="col-span-3 flex items-center justify-between rounded-lg bg-[#0B0F19]/80 px-2.5 py-1.5">
                                      <span className="text-[9px] uppercase tracking-wider text-slate-500">
                                        Balones
                                      </span>
                                      <span className="font-semibold text-slate-100">
                                        {row.ballsVal != null ? row.ballsVal : '—'}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>

                            {/* Desktop (>= sm): tabla completa */}
                            <div className="hidden overflow-x-auto rounded-xl border border-slate-800/80 bg-[#0B0F19]/70 sm:block">
                              <table className="w-full min-w-[540px] text-left text-xs">
                                <thead>
                                  <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                                    <th className="px-3 py-2">Fase</th>
                                    <th className="px-2.5 py-2">Horario</th>
                                    <th className="px-2.5 py-2">Tiempo</th>
                                    <th className="px-2.5 py-2">Distancia</th>
                                    <th className="px-2.5 py-2">Ritmo</th>
                                    <th className="px-2.5 py-2">Sprints</th>
                                    <th className="px-3 py-2">Balones</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-800/60">
                                  {normalizedPhases.map((row) => (
                                    <tr
                                      key={`modal-phase-${row.idx}`}
                                      className={
                                        row.isPlaying
                                          ? 'bg-emerald-500/[0.08] text-slate-100'
                                          : 'text-slate-400 opacity-80'
                                      }
                                    >
                                      <td className="px-3 py-2 align-top">
                                        <div className="flex items-center gap-1.5">
                                          <span
                                            className={`font-semibold ${
                                              row.isPlaying
                                                ? 'text-emerald-300'
                                                : 'text-slate-300'
                                            }`}
                                          >
                                            {row.phase}
                                          </span>
                                        </div>
                                        {row.summary && (
                                          <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                                            {row.summary}
                                          </p>
                                        )}
                                      </td>
                                      <td className="px-2.5 py-2 align-top whitespace-nowrap text-slate-400">
                                        {row.timeRange}
                                      </td>
                                      <td className="px-2.5 py-2 align-top whitespace-nowrap font-medium">
                                        {row.durVal != null ? `${row.durVal} min` : '—'}
                                      </td>
                                      <td className="px-2.5 py-2 align-top whitespace-nowrap font-medium">
                                        {row.distVal != null
                                          ? `${row.distVal.toFixed(2)} km`
                                          : '—'}
                                      </td>
                                      <td className="px-2.5 py-2 align-top whitespace-nowrap font-medium">
                                        {row.paceVal != null
                                          ? `${row.paceVal.toFixed(1)} m/min`
                                          : '—'}
                                      </td>
                                      <td className="px-2.5 py-2 align-top whitespace-nowrap">
                                        {row.sprintsVal != null ? row.sprintsVal : '—'}
                                      </td>
                                      <td className="px-3 py-2 align-top whitespace-nowrap">
                                        {row.ballsVal != null ? row.ballsVal : '—'}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </>
                        );
                      })()}

                    {/* Comparativa lado a lado: 1.ª Parte vs 2.ª Parte */}
                    {currentHalves && (() => {
                      const first = currentHalves.first_half;
                      const second = currentHalves.second_half;
                      const diff = currentHalves.diff;

                      const diffBadgeClass = (val) =>
                        Number(val) >= 0
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                          : 'border-rose-500/30 bg-rose-500/10 text-rose-300';

                      const formatSigned = (val, decimals = 0, suffix = '') => {
                        const n = Number(val) || 0;
                        const sign = n > 0 ? '+' : '';
                        return `${sign}${n.toFixed(decimals)}${suffix}`;
                      };

                      return (
                        <div className="space-y-2 pt-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                              1.ª Parte vs 2.ª Parte
                            </p>
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${diffBadgeClass(
                                diff.pace_change_pct
                              )}`}
                            >
                              Ritmo 2.ª vs 1.ª:{' '}
                              {formatSigned(diff.pace_change_pct, 1, '%')}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            {[
                              { label: '1.ª Parte', data: first },
                              { label: '2.ª Parte', data: second },
                            ].map((half) => (
                              <div
                                key={half.label}
                                className="rounded-xl border border-emerald-500/25 bg-[#0B0F19]/80 p-3 space-y-2"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-emerald-300">
                                    {half.label}
                                  </span>
                                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                                    <Clock className="h-3 w-3 text-slate-500" />
                                    {half.data.time_range && half.data.time_range !== '—'
                                      ? `${half.data.time_range} · `
                                      : ''}
                                    {half.data.duration_minutes} min
                                  </span>
                                </div>
                                <div className="grid grid-cols-2 gap-2 text-xs">
                                  <div>
                                    <p className="text-[10px] text-slate-400">
                                      Distancia
                                    </p>
                                    <p className="font-semibold text-white">
                                      {Number(half.data.distance_km).toFixed(2)} km
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-[10px] text-slate-400">
                                      Ritmo
                                    </p>
                                    <p className="font-semibold text-white">
                                      {Number(half.data.intensity_m_min).toFixed(1)}{' '}
                                      m/min
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-[10px] text-slate-400">
                                      Sprints
                                    </p>
                                    <p className="font-semibold text-white">
                                      {half.data.sprints}
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-[10px] text-slate-400">
                                      Balones
                                    </p>
                                    <p className="font-semibold text-white">
                                      {half.data.balls_played}
                                    </p>
                                  </div>
                                </div>
                                {half.data.summary && (
                                  <p className="border-t border-slate-800/80 pt-2 text-[11px] leading-relaxed text-slate-300">
                                    {half.data.summary}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>

                          <div className="flex flex-wrap gap-2 text-[11px]">
                            <span
                              className={`rounded-lg border px-2 py-1 font-medium ${diffBadgeClass(
                                diff.duration_minutes
                              )}`}
                            >
                              Tiempo: {formatSigned(diff.duration_minutes, 0, ' min')}
                            </span>
                            <span
                              className={`rounded-lg border px-2 py-1 font-medium ${diffBadgeClass(
                                diff.distance_km
                              )}`}
                            >
                              Distancia: {formatSigned(diff.distance_km, 2, ' km')}
                            </span>
                            <span
                              className={`rounded-lg border px-2 py-1 font-medium ${diffBadgeClass(
                                diff.intensity_m_min
                              )}`}
                            >
                              Ritmo: {formatSigned(diff.intensity_m_min, 1, ' m/min')}
                            </span>
                            <span
                              className={`rounded-lg border px-2 py-1 font-medium ${diffBadgeClass(
                                diff.sprints
                              )}`}
                            >
                              Sprints: {formatSigned(diff.sprints, 0)}
                            </span>
                            <span
                              className={`rounded-lg border px-2 py-1 font-medium ${diffBadgeClass(
                                diff.balls_played
                              )}`}
                            >
                              Balones: {formatSigned(diff.balls_played, 0)}
                            </span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* Positivos, Avisos, Negativos */}
                <div className="space-y-2">
                  {(aiAnalysis.positives || []).map((item, idx) => (
                    <div
                      key={`ai-pos-${idx}`}
                      className="flex items-start gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-200"
                    >
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      <span>{item}</span>
                    </div>
                  ))}

                  {(aiAnalysis.warnings || []).map((item, idx) => (
                    <div
                      key={`ai-warn-${idx}`}
                      className="flex items-start gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-200"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                      <span>{item}</span>
                    </div>
                  ))}

                  {(aiAnalysis.negatives || []).map((item, idx) => (
                    <div
                      key={`ai-neg-${idx}`}
                      className="flex items-start gap-2.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-rose-200"
                    >
                      <TrendingDown className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>

                {/* Consejo táctico + Recuperación */}
                {(aiAnalysis.tactical_tip || aiAnalysis.recovery_tip) && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {aiAnalysis.tactical_tip && (
                      <div className="flex items-start gap-2.5 rounded-xl border border-indigo-500/25 bg-indigo-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-indigo-200">
                        <Compass className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
                        <div>
                          <p className="font-semibold text-indigo-300">
                            Consejo táctico
                          </p>
                          <p className="mt-0.5">{aiAnalysis.tactical_tip}</p>
                        </div>
                      </div>
                    )}
                    {aiAnalysis.recovery_tip && (
                      <div className="flex items-start gap-2.5 rounded-xl border border-sky-500/25 bg-sky-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-sky-200">
                        <HeartPulse className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                        <div>
                          <p className="font-semibold text-sky-300">
                            Recuperación
                          </p>
                          <p className="mt-0.5">{aiAnalysis.recovery_tip}</p>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              coachAnalysis && (
                <div className="space-y-3">
                  <p className="rounded-xl border border-slate-800 bg-[#131A2A]/90 px-3.5 py-2.5 text-xs font-medium leading-relaxed text-slate-100">
                    {coachAnalysis.headline}
                  </p>

                  <div className="space-y-2">
                    {coachAnalysis.positives.map((item, idx) => (
                      <div
                        key={`pos-${idx}`}
                        className="flex items-start gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-200"
                      >
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                        <span>{item}</span>
                      </div>
                    ))}

                    {coachAnalysis.warnings.map((item, idx) => (
                      <div
                        key={`warn-${idx}`}
                        className="flex items-start gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-200"
                      >
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                        <span>{item}</span>
                      </div>
                    ))}

                    {coachAnalysis.negatives.map((item, idx) => (
                      <div
                        key={`neg-${idx}`}
                        className="flex items-start gap-2.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-rose-200"
                      >
                        <TrendingDown className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )
            )}
          </section>

          {/* Formulario editable de campos manuales */}
          <form
            onSubmit={handleSubmit}
            className="space-y-5 rounded-2xl border border-slate-800 bg-[#0B0F19]/70 p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-white">
                  Datos manuales de la sesión
                </h4>
                <p className="text-xs text-slate-400">
                  Información complementaria guardada en Supabase sin perderse al
                  sincronizar Footbar.
                </p>
              </div>
              <span
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${rpeMeta.badgeClass}`}
              >
                RPE {form.rpe ?? '—'} · {rpeMeta.label}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* Rival (solo partidos) */}
              {isMatch && (
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-300">
                    Rival
                  </span>
                  <input
                    type="text"
                    value={form.opponent}
                    onChange={(e) => {
                      setSaveSuccess(false);
                      setForm((prev) => ({ ...prev, opponent: e.target.value }));
                    }}
                    placeholder="Ej: Atlético Norte"
                    className="w-full rounded-xl border border-slate-700 bg-[#131A2A] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#10B981] focus:outline-none"
                  />
                </label>
              )}

              {/* Posición */}
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">
                  Posición
                </span>
                <input
                  type="text"
                  list="nicostats-positions"
                  value={form.position}
                  onChange={(e) => {
                    setSaveSuccess(false);
                    setForm((prev) => ({ ...prev, position: e.target.value }));
                  }}
                  placeholder="Ej: Mediocentro, Extremo..."
                  className="w-full rounded-xl border border-slate-700 bg-[#131A2A] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#10B981] focus:outline-none"
                />
                <datalist id="nicostats-positions">
                  {POSITION_SUGGESTIONS.map((pos) => (
                    <option key={pos} value={pos} />
                  ))}
                </datalist>
              </label>

              {/* Titular / Suplente (solo partidos) */}
              {isMatch && (
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-300">
                    Participación
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: 'Titular', value: true },
                      { label: 'Suplente', value: false },
                      { label: 'Sin definir', value: null },
                    ].map((option) => {
                      const active = form.is_starter === option.value;
                      return (
                        <button
                          key={option.label}
                          type="button"
                          onClick={() => {
                            setSaveSuccess(false);
                            setForm((prev) => ({
                              ...prev,
                              is_starter: option.value,
                            }));
                          }}
                          className={`rounded-xl border px-2.5 py-2 text-xs font-medium transition cursor-pointer ${
                            active
                              ? 'border-[#10B981] bg-[#10B981]/15 text-[#10B981]'
                              : 'border-slate-700 bg-[#131A2A] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Superficie */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-300">
                  Superficie
                </span>
                <select
                  value={form.surface}
                  onChange={(e) => {
                    setSaveSuccess(false);
                    setForm((prev) => ({ ...prev, surface: e.target.value }));
                  }}
                  className="w-full rounded-xl border border-slate-700 bg-[#131A2A] px-3 py-2 text-sm text-white focus:border-[#10B981] focus:outline-none"
                >
                  <option value="">Seleccionar superficie...</option>
                  {SURFACE_OPTIONS.map((surf) => (
                    <option key={surf} value={surf}>
                      {surf}
                    </option>
                  ))}
                </select>
              </div>

              {/* Goles y Asistencias (solo partidos) */}
              {isMatch && (
                <>
                  {/* Goles */}
                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-slate-300">
                      Goles
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleStep('goals', -1)}
                        className="h-9 w-9 rounded-xl border border-slate-700 bg-[#131A2A] text-base font-bold text-slate-300 transition hover:border-slate-600 hover:text-white cursor-pointer"
                      >
                        −
                      </button>
                      <input
                        type="number"
                        min="0"
                        value={form.goals}
                        onChange={(e) => {
                          setSaveSuccess(false);
                          setForm((prev) => ({
                            ...prev,
                            goals: Math.max(0, Number(e.target.value) || 0),
                          }));
                        }}
                        className="w-full rounded-xl border border-slate-700 bg-[#131A2A] px-3 py-1.5 text-center text-sm font-semibold text-white focus:border-[#10B981] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleStep('goals', 1)}
                        className="h-9 w-9 rounded-xl border border-slate-700 bg-[#131A2A] text-base font-bold text-slate-300 transition hover:border-slate-600 hover:text-white cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Asistencias */}
                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-slate-300">
                      Asistencias
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleStep('assists', -1)}
                        className="h-9 w-9 rounded-xl border border-slate-700 bg-[#131A2A] text-base font-bold text-slate-300 transition hover:border-slate-600 hover:text-white cursor-pointer"
                      >
                        −
                      </button>
                      <input
                        type="number"
                        min="0"
                        value={form.assists}
                        onChange={(e) => {
                          setSaveSuccess(false);
                          setForm((prev) => ({
                            ...prev,
                            assists: Math.max(0, Number(e.target.value) || 0),
                          }));
                        }}
                        className="w-full rounded-xl border border-slate-700 bg-[#131A2A] px-3 py-1.5 text-center text-sm font-semibold text-white focus:border-[#10B981] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleStep('assists', 1)}
                        className="h-9 w-9 rounded-xl border border-slate-700 bg-[#131A2A] text-base font-bold text-slate-300 transition hover:border-slate-600 hover:text-white cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Selector visual RPE del 1 al 10 */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-300">
                  Esfuerzo percibido — RPE (1 al 10)
                </span>
                {form.rpe != null && (
                  <button
                    type="button"
                    onClick={() => {
                      setSaveSuccess(false);
                      setForm((prev) => ({ ...prev, rpe: null }));
                    }}
                    className="text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    Limpiar RPE
                  </button>
                )}
              </div>
              <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((level) => {
                  const isSelected = form.rpe === level;
                  const levelMeta = getRpeMeta(level);
                  return (
                    <button
                      key={level}
                      type="button"
                      onClick={() => {
                        setSaveSuccess(false);
                        setForm((prev) => ({ ...prev, rpe: level }));
                      }}
                      className={`h-10 rounded-xl border text-sm font-bold transition cursor-pointer ${
                        isSelected
                          ? `${levelMeta.activeClass} shadow-sm scale-[1.03]`
                          : 'border-slate-700 bg-[#131A2A] text-slate-300 hover:border-slate-500 hover:text-white'
                      }`}
                    >
                      {level}
                    </button>
                  );
                })}
              </div>
              <div className="flex justify-between text-[11px] text-slate-500">
                <span>1 · Muy suave</span>
                <span>5 · Moderado</span>
                <span>10 · Esfuerzo máximo</span>
              </div>
            </div>

            {/* Notas */}
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">
                Notas
              </span>
              <textarea
                rows={3}
                value={form.notes}
                onChange={(e) => {
                  setSaveSuccess(false);
                  setForm((prev) => ({ ...prev, notes: e.target.value }));
                }}
                placeholder="Sensaciones físicas, detalles tácticos, molestias o highlights..."
                className="w-full rounded-xl border border-slate-700 bg-[#131A2A] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#10B981] focus:outline-none"
              />
            </label>

            {saveError && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{saveError}</span>
              </div>
            )}

            {saveSuccess && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Cambios guardados correctamente.</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-700 bg-[#131A2A] px-4 py-2 text-sm font-medium text-slate-300 transition hover:text-white cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-[#10B981] px-5 py-2 text-sm font-semibold text-[#0B0F19] transition hover:bg-[#10B981]/90 disabled:opacity-50 cursor-pointer"
              >
                <Save className="h-4 w-4" />
                <span>{saving ? 'Guardando...' : 'Guardar cambios'}</span>
              </button>
            </div>
          </form>
        </div>
        )}
        </div>
      </div>
    </div>
  );
}
