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
} from 'lucide-react';
import {
  getSessionWorkload,
  getSessionShotSpeedKmh,
  getSessionIntensityMPerMin,
  getEffectiveSession,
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
      opponent: form.opponent.trim() || null,
      position: form.position.trim() || null,
      is_starter: form.is_starter,
      goals: Math.max(0, Number(form.goals) || 0),
      assists: Math.max(0, Number(form.assists) || 0),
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
        className="relative max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-t-3xl border border-slate-800 bg-[#131A2A] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera fija */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-800/80 bg-[#131A2A]/95 px-5 py-4 backdrop-blur-md sm:px-6">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-md px-2.5 py-0.5 text-[11px] font-semibold ${
                  session.type === 'Partido'
                    ? 'bg-[#F59E0B]/15 text-[#F59E0B]'
                    : 'bg-[#10B981]/15 text-[#10B981]'
                }`}
              >
                {session.type || 'Sesión'}
              </span>
              <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                <Calendar className="h-3.5 w-3.5" />
                {formatDateEs(session.date)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg bg-[#10B981]/15 px-2.5 py-0.5 text-xs font-semibold text-[#10B981]">
                <Flame className="h-3.5 w-3.5" />
                {previewWorkload} pts carga
              </span>
            </div>
            <h3
              id="session-detail-title"
              className="text-lg font-bold text-white sm:text-xl"
            >
              {session.title}
            </h3>
            {form.opponent.trim() && (
              <p className="text-xs font-medium text-slate-300">
                Rival: <span className="text-white">{form.opponent}</span>
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle de sesión"
            className="rounded-xl border border-slate-800 bg-[#0B0F19] p-2 text-slate-400 transition hover:border-slate-700 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-6 p-5 sm:p-6">
          {/* Métricas físicas */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Métricas Físicas
              </h4>
              {realMetrics && (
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

            {/* Comparativa rápida Juego real vs Sensor total */}
            {realMetrics && (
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
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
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
              <MetricTile
                icon={Trophy}
                label="Goles / Asist."
                value={`${form.goals}G · ${form.assists}A`}
                accentClass="text-[#10B981]"
              />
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

                {/* Desglose por Fases y Partes */}
                {((Array.isArray(aiAnalysis.detected_phases) &&
                  aiAnalysis.detected_phases.length > 0) ||
                  realMetrics ||
                  aiAnalysis.halves_comparison) && (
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

                    {/* Tabla por fase */}
                    {Array.isArray(aiAnalysis.detected_phases) &&
                      aiAnalysis.detected_phases.length > 0 && (
                        <div className="overflow-x-auto rounded-xl border border-slate-800/80 bg-[#0B0F19]/70">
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
                              {aiAnalysis.detected_phases.map((ph, idx) => {
                                const isPlaying =
                                  typeof ph.is_playing_time === 'boolean'
                                    ? ph.is_playing_time
                                    : /1\.?ª?\s*parte|2\.?ª?\s*parte|primer|segund|partido|juego/i.test(
                                        ph.phase || ''
                                      ) &&
                                      !/calentamiento|descanso|final|vuelta/i.test(
                                        ph.phase || ''
                                      );
                                const st = ph.stats || null;

                                return (
                                  <tr
                                    key={`modal-phase-${idx}`}
                                    className={
                                      isPlaying
                                        ? 'bg-emerald-500/[0.08] text-slate-100'
                                        : 'text-slate-400 opacity-75'
                                    }
                                  >
                                    <td className="px-3 py-2 align-top">
                                      <div className="flex items-center gap-1.5">
                                        <span
                                          className={`font-semibold ${
                                            isPlaying
                                              ? 'text-emerald-300'
                                              : 'text-slate-300'
                                          }`}
                                        >
                                          {ph.phase}
                                        </span>
                                      </div>
                                      {ph.summary && (
                                        <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                                          {ph.summary}
                                        </p>
                                      )}
                                    </td>
                                    <td className="px-2.5 py-2 align-top whitespace-nowrap text-slate-400">
                                      {ph.time_range || '—'}
                                    </td>
                                    <td className="px-2.5 py-2 align-top whitespace-nowrap font-medium">
                                      {st?.duration_minutes != null
                                        ? `${st.duration_minutes} min`
                                        : '—'}
                                    </td>
                                    <td className="px-2.5 py-2 align-top whitespace-nowrap font-medium">
                                      {st?.distance_km != null
                                        ? `${Number(st.distance_km).toFixed(2)} km`
                                        : '—'}
                                    </td>
                                    <td className="px-2.5 py-2 align-top whitespace-nowrap font-medium">
                                      {st?.intensity_m_min != null
                                        ? `${Number(st.intensity_m_min).toFixed(1)} m/min`
                                        : '—'}
                                    </td>
                                    <td className="px-2.5 py-2 align-top whitespace-nowrap">
                                      {st?.sprints != null ? st.sprints : '—'}
                                    </td>
                                    <td className="px-3 py-2 align-top whitespace-nowrap">
                                      {st?.balls_played != null
                                        ? st.balls_played
                                        : '—'}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}

                    {/* Comparativa lado a lado: 1.ª Parte vs 2.ª Parte */}
                    {aiAnalysis.halves_comparison?.first_half &&
                      aiAnalysis.halves_comparison?.second_half && (() => {
                        const hc = aiAnalysis.halves_comparison;
                        const first = hc.first_half;
                        const second = hc.second_half;
                        const diff = hc.diff || {
                          distance_km: Number(second.distance_km) - Number(first.distance_km),
                          intensity_m_min:
                            Number(second.intensity_m_min) - Number(first.intensity_m_min),
                          sprints: Number(second.sprints) - Number(first.sprints),
                          balls_played:
                            Number(second.balls_played) - Number(first.balls_played),
                          intensity_pct:
                            Number(first.intensity_m_min) > 0
                              ? ((Number(second.intensity_m_min) -
                                  Number(first.intensity_m_min)) /
                                  Number(first.intensity_m_min)) *
                                100
                              : 0,
                        };

                        const diffBadgeClass = (val) =>
                          Number(val) >= 0
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                            : 'border-amber-500/30 bg-amber-500/10 text-amber-300';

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
                                  diff.intensity_pct
                                )}`}
                              >
                                Ritmo 2.ª vs 1.ª:{' '}
                                {formatSigned(diff.intensity_pct, 1, '%')}
                              </span>
                            </div>

                            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                              {[
                                { label: '1.ª Parte', data: first },
                                { label: '2.ª Parte', data: second },
                              ].map((half) => (
                                <div
                                  key={half.label}
                                  className="rounded-xl border border-emerald-500/25 bg-[#0B0F19]/80 p-3"
                                >
                                  <div className="mb-2 flex items-center justify-between">
                                    <span className="text-xs font-semibold text-emerald-300">
                                      {half.label}
                                    </span>
                                    <span className="text-[11px] text-slate-400">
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
                                </div>
                              ))}
                            </div>

                            <div className="flex flex-wrap gap-2 text-[11px]">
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
              {/* Rival */}
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">
                  Rival (`opponent`)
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

              {/* Posición */}
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">
                  Posición (`position`)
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

              {/* Titular / Suplente */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-300">
                  Participación (`is_starter`)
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

              {/* Superficie */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-300">
                  Superficie (`surface`)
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

              {/* Goles */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-300">
                  Goles (`goals`)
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
                  Asistencias (`assists`)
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
                Notas (`notes`)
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
      </div>
    </div>
  );
}
