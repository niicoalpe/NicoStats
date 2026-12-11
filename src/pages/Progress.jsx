import React, { useMemo, useState, useCallback } from 'react';
import {
  Trophy,
  RefreshCw,
  Loader2,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { EvolutionChart } from '../components/EvolutionChart';
import { PlayerCardFifa } from '../components/PlayerCardFifa';
import { GoalsManager } from '../components/GoalsManager';
import { useGoals } from '../hooks/useGoals';
import {
  calculateMonthlyAverages,
  calculateHistoricalRecords,
  getEffectiveSessions,
  getSessionHalvesComparison,
  hasRawFiveMinData,
  isMatchSession,
} from '../utils/metrics';

const PROGRESS_SESSION_TYPE_STORAGE_KEY = 'nicostats_progress_session_type_v1';

function loadSavedProgressSessionType() {
  try {
    const saved = localStorage.getItem(PROGRESS_SESSION_TYPE_STORAGE_KEY);
    if (saved === 'Partido' || saved === 'Entrenamiento') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'Partido';
}

export function Progress({
  sessions = [],
  dataMode = 'supabase',
  onAnalyzeSession,
}) {
  const [selectedSessionType, setSelectedSessionType] = useState(
    loadSavedProgressSessionType
  );
  const [batchReanalyzing, setBatchReanalyzing] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ current: 0, total: 0 });
  const [batchNotice, setBatchNotice] = useState(null);

  const handleSelectSessionType = useCallback((nextType) => {
    setSelectedSessionType(nextType);
    try {
      localStorage.setItem(PROGRESS_SESSION_TYPE_STORAGE_KEY, nextType);
    } catch {
      // ignore storage errors
    }
  }, []);

  const isMatchesTab = selectedSessionType === 'Partido';
  const effectiveMetricsMode = isMatchesTab ? 'real' : 'total';

  const {
    allGoals,
    loading: goalsLoading,
    error: goalsError,
    createGoal,
    updateGoal,
    toggleGoalActive,
  } = useGoals(dataMode);

  const scopedSessions = useMemo(
    () =>
      sessions.filter((s) =>
        isMatchesTab ? isMatchSession(s) : !isMatchSession(s)
      ),
    [sessions, isMatchesTab]
  );

  const effectiveSessions = useMemo(
    () => getEffectiveSessions(scopedSessions, effectiveMetricsMode),
    [scopedSessions, effectiveMetricsMode]
  );

  const monthly = useMemo(
    () => calculateMonthlyAverages(effectiveSessions),
    [effectiveSessions]
  );
  const records = useMemo(
    () => calculateHistoricalRecords(effectiveSessions),
    [effectiveSessions]
  );

  const halvesSummary = useMemo(() => {
    if (!isMatchesTab) return null;
    const resolvedMatches = [];
    for (const s of scopedSessions) {
      const hc = getSessionHalvesComparison(s);
      if (hc?.first_half && hc?.second_half) {
        resolvedMatches.push(hc);
      }
    }
    if (resolvedMatches.length === 0) return null;

    const sum = {
      firstDur: 0,
      firstDist: 0,
      firstInt: 0,
      firstSprints: 0,
      firstBalls: 0,
      secondDur: 0,
      secondDist: 0,
      secondInt: 0,
      secondSprints: 0,
      secondBalls: 0,
      pacePctSum: 0,
    };

    for (const hc of resolvedMatches) {
      const { first_half: f, second_half: s, diff } = hc;
      sum.firstDur += Number(f.duration_minutes) || 0;
      sum.firstDist += Number(f.distance_km) || 0;
      sum.firstInt += Number(f.intensity_m_min) || 0;
      sum.firstSprints += Number(f.sprints) || 0;
      sum.firstBalls += Number(f.balls_played) || 0;

      sum.secondDur += Number(s.duration_minutes) || 0;
      sum.secondDist += Number(s.distance_km) || 0;
      sum.secondInt += Number(s.intensity_m_min) || 0;
      sum.secondSprints += Number(s.sprints) || 0;
      sum.secondBalls += Number(s.balls_played) || 0;

      const matchPacePct =
        diff?.pace_change_pct != null && Number.isFinite(Number(diff.pace_change_pct))
          ? Number(diff.pace_change_pct)
          : Number(f.intensity_m_min) > 0
            ? ((Number(s.intensity_m_min) - Number(f.intensity_m_min)) /
                Number(f.intensity_m_min)) *
              100
            : 0;
      sum.pacePctSum += matchPacePct;
    }

    const n = resolvedMatches.length;
    const first = {
      duration_minutes: Math.round(sum.firstDur / n),
      distance_km: Math.round((sum.firstDist / n) * 100) / 100,
      intensity_m_min: Math.round((sum.firstInt / n) * 10) / 10,
      sprints: Math.round((sum.firstSprints / n) * 10) / 10,
      balls_played: Math.round((sum.firstBalls / n) * 10) / 10,
    };
    const second = {
      duration_minutes: Math.round(sum.secondDur / n),
      distance_km: Math.round((sum.secondDist / n) * 100) / 100,
      intensity_m_min: Math.round((sum.secondInt / n) * 10) / 10,
      sprints: Math.round((sum.secondSprints / n) * 10) / 10,
      balls_played: Math.round((sum.secondBalls / n) * 10) / 10,
    };

    const avgPaceChangePct = Math.round((sum.pacePctSum / n) * 10) / 10;

    return {
      count: n,
      first,
      second,
      diff: {
        distance_km: Math.round((second.distance_km - first.distance_km) * 100) / 100,
        intensity_m_min:
          Math.round((second.intensity_m_min - first.intensity_m_min) * 10) / 10,
        sprints: Math.round((second.sprints - first.sprints) * 10) / 10,
        balls_played:
          Math.round((second.balls_played - first.balls_played) * 10) / 10,
      },
      intensityPct: avgPaceChangePct,
    };
  }, [isMatchesTab, scopedSessions]);

  const pendingMatchesForHalves = useMemo(() => {
    if (!isMatchesTab) return [];
    return [...scopedSessions]
      .filter((s) => {
        if (!s?.id || !isMatchSession(s)) return false;
        if (getSessionHalvesComparison(s)) return false;
        const hasRaw =
          hasRawFiveMinData(s) ||
          (s.raw_json &&
            typeof s.raw_json === 'object' &&
            Object.keys(s.raw_json).length > 0);
        return Boolean(hasRaw);
      })
      .sort((a, b) =>
        String(b.date || b.created_at || '').localeCompare(
          String(a.date || a.created_at || '')
        )
      );
  }, [isMatchesTab, scopedSessions]);

  const handleBatchReanalyzeMatches = useCallback(async () => {
    if (
      batchReanalyzing ||
      typeof onAnalyzeSession !== 'function' ||
      pendingMatchesForHalves.length === 0
    ) {
      return;
    }

    const targets = pendingMatchesForHalves.slice(0, 8);
    setBatchReanalyzing(true);
    setBatchNotice(null);
    setBatchProgress({ current: 0, total: targets.length });

    let succeeded = 0;
    let lastError = null;

    for (let i = 0; i < targets.length; i++) {
      setBatchProgress({ current: i + 1, total: targets.length });
      try {
        await onAnalyzeSession(targets[i].id);
        succeeded += 1;
      } catch (err) {
        lastError =
          err instanceof Error
            ? err.message
            : 'No se pudo re-analizar alguno de los partidos.';
      }
    }

    setBatchReanalyzing(false);
    setBatchProgress({ current: 0, total: 0 });

    if (succeeded > 0) {
      setBatchNotice({
        type: 'success',
        message: `Se ${
          succeeded === 1
            ? 're-analizó 1 partido'
            : `re-analizaron ${succeeded} partidos`
        } correctamente.${lastError ? ` Algunos fallaron: ${lastError}` : ''}`,
      });
    } else if (lastError) {
      setBatchNotice({
        type: 'error',
        message: lastError,
      });
    }
  }, [batchReanalyzing, onAnalyzeSession, pendingMatchesForHalves]);

  const recordCards = [
    {
      label: 'Mayor Workload',
      value: `${records.maxWorkload.value} pts`,
      sub: records.maxWorkload.label,
      accent: 'text-[#10B981]',
    },
    {
      label: 'Mayor Distancia',
      value: `${records.maxDistanceKm.value} km`,
      sub: records.maxDistanceKm.label,
      accent: 'text-white',
    },
    {
      label: 'Velocidad Punta',
      value: `${records.maxSpeedKmh.value} km/h`,
      sub: records.maxSpeedKmh.label,
      accent: 'text-[#F59E0B]',
    },
    {
      label: 'Máx. Sprints',
      value: `${records.maxSprints.value}`,
      sub: records.maxSprints.label,
      accent: 'text-white',
    },
    {
      label: 'Máx. Pases',
      value: `${records.maxPasses.value}`,
      sub: records.maxPasses.label,
      accent: 'text-[#10B981]',
    },
    {
      label: 'Máx. Tiros',
      value: `${records.maxShots.value}`,
      sub: records.maxShots.label,
      accent: 'text-[#F59E0B]',
    },
  ];

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
            Progreso
          </h2>
          <p className="text-xs text-slate-400 sm:text-sm">
            {isMatchesTab
              ? 'Evolución de partidos (métricas reales sin calentamiento), tu carta de jugador y objetivos.'
              : 'Evolución de entrenamientos (sesión completa), récords de carga y medias mensuales.'}
          </p>
        </div>

        <div
          className="grid w-full grid-cols-2 items-center gap-1 rounded-xl border border-slate-800 bg-[#131A2A] p-1 text-xs sm:inline-flex sm:w-auto"
          role="tablist"
          aria-label="Tipo de sesiones en Progreso"
        >
          <button
            type="button"
            role="tab"
            aria-selected={isMatchesTab}
            onClick={() => handleSelectSessionType('Partido')}
            className={`flex min-h-[40px] items-center justify-center whitespace-nowrap rounded-lg px-3 py-1.5 font-semibold transition cursor-pointer sm:min-h-0 ${
              isMatchesTab
                ? 'bg-[#F59E0B]/20 text-[#F59E0B] border border-[#F59E0B]/35'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            Partidos
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!isMatchesTab}
            onClick={() => handleSelectSessionType('Entrenamiento')}
            className={`flex min-h-[40px] items-center justify-center whitespace-nowrap rounded-lg px-3 py-1.5 font-semibold transition cursor-pointer sm:min-h-0 ${
              !isMatchesTab
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            Entrenamientos
          </button>
        </div>
      </div>

      {/* 1. Gráfica de evolución temporal con media móvil de 4 sesiones */}
      <EvolutionChart
        sessions={effectiveSessions}
        metricsMode={effectiveMetricsMode}
      />

      {/* Rendimiento acumulado 1.ª vs 2.ª Parte (solo Partidos) */}
      {isMatchesTab && (
      <section className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
          <div>
            <h3 className="text-base font-semibold text-white">
              Rendimiento 1.ª vs 2.ª Parte
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Media acumulada por parte en partidos con desglose IA para medir tu aguante físico en la temporada.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {halvesSummary && (
              <>
                <span className="whitespace-nowrap rounded-md border border-slate-700 bg-[#0B0F19]/80 px-2.5 py-1 text-[11px] font-medium text-slate-300">
                  Media de {halvesSummary.count}{' '}
                  {halvesSummary.count === 1 ? 'partido' : 'partidos'}
                </span>
                <span
                  className={`whitespace-nowrap rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                    halvesSummary.intensityPct >= 0
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                  }`}
                >
                  {halvesSummary.intensityPct >= 0 ? 'Aguante' : 'Caída'} 2.ª parte:{' '}
                  {halvesSummary.intensityPct > 0 ? '+' : ''}
                  {halvesSummary.intensityPct.toFixed(1)}%
                </span>
              </>
            )}

            {pendingMatchesForHalves.length > 0 &&
              typeof onAnalyzeSession === 'function' && (
                <button
                  type="button"
                  onClick={handleBatchReanalyzeMatches}
                  disabled={batchReanalyzing}
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-60 cursor-pointer sm:min-h-0 sm:w-auto"
                >
                  {batchReanalyzing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {batchReanalyzing
                      ? `Re-analizando (${batchProgress.current}/${batchProgress.total})...`
                      : `Re-analizar partidos (${pendingMatchesForHalves.length})`}
                  </span>
                </button>
              )}
          </div>
        </div>

        {batchNotice && (
          <div
            className={`mt-3 flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs ${
              batchNotice.type === 'success'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
            }`}
          >
            {batchNotice.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            )}
            <span>{batchNotice.message}</span>
          </div>
        )}

        {halvesSummary ? (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Media 1.ª Parte */}
            <div className="rounded-xl border border-emerald-500/20 bg-[#0B0F19]/75 p-3.5 sm:p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-emerald-300">
                  Media 1.ª Parte
                </span>
                <span className="whitespace-nowrap text-[11px] text-slate-400">
                  {halvesSummary.first.duration_minutes} min medios
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4 sm:gap-2.5">
                <div className="rounded-lg border border-slate-800/80 bg-[#131A2A]/70 p-2.5 sm:border-0 sm:bg-transparent sm:p-0">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 sm:normal-case sm:tracking-normal">Distancia</p>
                  <p className="mt-0.5 whitespace-nowrap font-bold text-white">
                    {halvesSummary.first.distance_km.toFixed(2)} km
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800/80 bg-[#131A2A]/70 p-2.5 sm:border-0 sm:bg-transparent sm:p-0">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 sm:normal-case sm:tracking-normal">Ritmo</p>
                  <p className="mt-0.5 whitespace-nowrap font-bold text-emerald-300">
                    {halvesSummary.first.intensity_m_min.toFixed(1)} m/min
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800/80 bg-[#131A2A]/70 p-2.5 sm:border-0 sm:bg-transparent sm:p-0">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 sm:normal-case sm:tracking-normal">Sprints</p>
                  <p className="mt-0.5 font-bold text-white">
                    {halvesSummary.first.sprints}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800/80 bg-[#131A2A]/70 p-2.5 sm:border-0 sm:bg-transparent sm:p-0">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 sm:normal-case sm:tracking-normal">Balones</p>
                  <p className="mt-0.5 font-bold text-white">
                    {halvesSummary.first.balls_played}
                  </p>
                </div>
              </div>
            </div>

            {/* Media 2.ª Parte con diferenciales respecto a 1.ª */}
            <div className="rounded-xl border border-emerald-500/20 bg-[#0B0F19]/75 p-3.5 sm:p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-emerald-300">
                  Media 2.ª Parte
                </span>
                <span className="whitespace-nowrap text-[11px] text-slate-400">
                  {halvesSummary.second.duration_minutes} min medios
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4 sm:gap-2.5">
                <div className="rounded-lg border border-slate-800/80 bg-[#131A2A]/70 p-2.5 sm:border-0 sm:bg-transparent sm:p-0">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 sm:normal-case sm:tracking-normal">Distancia</p>
                  <p className="mt-0.5 whitespace-nowrap font-bold text-white">
                    {halvesSummary.second.distance_km.toFixed(2)} km
                  </p>
                  <span
                    className={`mt-1 inline-block whitespace-nowrap text-[10px] font-semibold ${
                      halvesSummary.diff.distance_km >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {halvesSummary.diff.distance_km > 0 ? '+' : ''}
                    {halvesSummary.diff.distance_km.toFixed(2)} km
                  </span>
                </div>
                <div className="rounded-lg border border-slate-800/80 bg-[#131A2A]/70 p-2.5 sm:border-0 sm:bg-transparent sm:p-0">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 sm:normal-case sm:tracking-normal">Ritmo</p>
                  <p className="mt-0.5 whitespace-nowrap font-bold text-emerald-300">
                    {halvesSummary.second.intensity_m_min.toFixed(1)} m/min
                  </p>
                  <span
                    className={`mt-1 inline-block whitespace-nowrap text-[10px] font-semibold ${
                      halvesSummary.diff.intensity_m_min >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {halvesSummary.diff.intensity_m_min > 0 ? '+' : ''}
                    {halvesSummary.diff.intensity_m_min.toFixed(1)} m/min
                  </span>
                </div>
                <div className="rounded-lg border border-slate-800/80 bg-[#131A2A]/70 p-2.5 sm:border-0 sm:bg-transparent sm:p-0">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 sm:normal-case sm:tracking-normal">Sprints</p>
                  <p className="mt-0.5 font-bold text-white">
                    {halvesSummary.second.sprints}
                  </p>
                  <span
                    className={`mt-1 inline-block whitespace-nowrap text-[10px] font-semibold ${
                      halvesSummary.diff.sprints >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {halvesSummary.diff.sprints > 0 ? '+' : ''}
                    {halvesSummary.diff.sprints.toFixed(1)}
                  </span>
                </div>
                <div className="rounded-lg border border-slate-800/80 bg-[#131A2A]/70 p-2.5 sm:border-0 sm:bg-transparent sm:p-0">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 sm:normal-case sm:tracking-normal">Balones</p>
                  <p className="mt-0.5 font-bold text-white">
                    {halvesSummary.second.balls_played}
                  </p>
                  <span
                    className={`mt-1 inline-block whitespace-nowrap text-[10px] font-semibold ${
                      halvesSummary.diff.balls_played >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {halvesSummary.diff.balls_played > 0 ? '+' : ''}
                    {halvesSummary.diff.balls_played.toFixed(1)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <p className="mt-3 text-xs text-slate-400">
            {pendingMatchesForHalves.length > 0
              ? `Tienes ${pendingMatchesForHalves.length} ${
                  pendingMatchesForHalves.length === 1
                    ? 'partido reciente con datos de sensor'
                    : 'partidos recientes con datos de sensor'
                } sin desglose de 1.ª y 2.ª parte. Pulsa «Re-analizar partidos» arriba para generar la comparativa automáticamente.`
              : 'Aún no hay partidos con comparativa de 1.ª vs 2.ª parte. Analiza o re-analiza un partido con bloques de 5 minutos para ver aquí tu tendencia.'}
          </p>
        )}
      </section>
      )}

      {/* 2. Carta de Jugador estilo FIFA (últimos 30 días) + descarga PNG */}
      <PlayerCardFifa
        sessions={scopedSessions}
        metricsMode={effectiveMetricsMode}
      />

      {/* 3. Gestor de Objetivos (tabla goals) */}
      <GoalsManager
        allGoals={allGoals}
        sessions={effectiveSessions}
        loading={goalsLoading}
        error={goalsError}
        onCreateGoal={createGoal}
        onUpdateGoal={updateGoal}
        onToggleGoalActive={toggleGoalActive}
      />

      {/* Récords Históricos */}
      <div className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-4 sm:p-5">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 sm:mb-4">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 shrink-0 text-[#F59E0B]" />
            <h3 className="text-base font-semibold text-white">
              Salón de Récords Personales
            </h3>
          </div>
          {isMatchesTab ? (
            <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              Solo partidos · Sin calentamiento
            </span>
          ) : (
            <span className="rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] font-medium text-slate-300">
              Solo entrenamientos · Sesión completa
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-6">
          {recordCards.map((rec) => (
            <div
              key={rec.label}
              className="rounded-xl border border-slate-800 bg-[#0B0F19]/70 p-3 sm:p-3.5"
            >
              <p className="truncate text-[11px] text-slate-400 sm:text-xs">{rec.label}</p>
              <p className={`mt-1 whitespace-nowrap text-lg font-bold sm:text-xl ${rec.accent}`}>{rec.value}</p>
              <p className="mt-1 truncate text-[11px] text-slate-500">{rec.sub}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Desglose por Mes: tarjetas en móvil + tabla en desktop */}
      <div className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-4 sm:p-5">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 sm:mb-4">
          <h3 className="text-base font-semibold text-white">
            Desglose por Mes
          </h3>
          {isMatchesTab ? (
            <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              Solo partidos · Sin calentamiento
            </span>
          ) : (
            <span className="rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] font-medium text-slate-300">
              Solo entrenamientos · Sesión completa
            </span>
          )}
        </div>

        {monthly.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-[#0B0F19]/60 p-6 text-center text-xs text-slate-400">
            {isMatchesTab
              ? 'Aún no hay partidos registrados para mostrar medias mensuales.'
              : 'Aún no hay entrenamientos registrados para mostrar medias mensuales.'}
          </div>
        ) : (
        <>

        {/* Móvil (< sm): tarjetas compactas por mes */}
        <div className="space-y-2.5 sm:hidden">
          {monthly.map((m) => (
            <div
              key={`mob-month-${m.month}`}
              className="rounded-xl border border-slate-800/90 bg-[#0B0F19]/75 p-3"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-800/70 pb-2">
                <span className="text-sm font-semibold text-white">{m.label}</span>
                <span className="rounded-md bg-slate-800/90 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                  {m.sessionsCount} {m.sessionsCount === 1 ? 'sesión' : 'sesiones'}
                </span>
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Workload</p>
                  <p className="mt-0.5 font-semibold text-[#10B981]">{m.avgWorkload} pts</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Distancia</p>
                  <p className="mt-0.5 font-semibold text-white">{m.avgDistanceKm} km</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Sprints</p>
                  <p className="mt-0.5 font-semibold text-slate-200">{m.avgSprints}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Vel. Máx</p>
                  <p className="mt-0.5 font-semibold text-[#F59E0B]">{m.avgMaxSpeedKmh} km/h</p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop (>= sm): tabla completa */}
        <div className="hidden overflow-x-auto sm:block">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs uppercase text-slate-400">
                <th className="pb-3 pr-4">Mes</th>
                <th className="pb-3 pr-4">Sesiones</th>
                <th className="pb-3 pr-4">Workload Medio</th>
                <th className="pb-3 pr-4">Distancia Media</th>
                <th className="pb-3 pr-4">Sprints Medios</th>
                <th className="pb-3">Vel. Máx Media</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {monthly.map((m) => (
                <tr key={m.month} className="text-slate-300">
                  <td className="py-3 pr-4 font-medium text-white">{m.label}</td>
                  <td className="py-3 pr-4">{m.sessionsCount}</td>
                  <td className="py-3 pr-4 font-semibold text-[#10B981]">
                    {m.avgWorkload} pts
                  </td>
                  <td className="py-3 pr-4">{m.avgDistanceKm} km</td>
                  <td className="py-3 pr-4">{m.avgSprints}</td>
                  <td className="py-3 text-[#F59E0B]">{m.avgMaxSpeedKmh} km/h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
        )}
      </div>
    </div>
  );
}
