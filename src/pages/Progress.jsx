import React, { useMemo } from 'react';
import { Trophy } from 'lucide-react';
import { EvolutionChart } from '../components/EvolutionChart';
import { PlayerCardFifa } from '../components/PlayerCardFifa';
import { GoalsManager } from '../components/GoalsManager';
import { MetricsModeToggle } from '../components/MetricsModeToggle';
import { useGoals } from '../hooks/useGoals';
import {
  calculateMonthlyAverages,
  calculateHistoricalRecords,
  getEffectiveSessions,
} from '../utils/metrics';

export function Progress({
  sessions = [],
  dataMode = 'supabase',
  metricsMode = 'real',
  onChangeMetricsMode,
}) {
  const {
    allGoals,
    loading: goalsLoading,
    error: goalsError,
    createGoal,
    updateGoal,
    toggleGoalActive,
  } = useGoals(dataMode);

  const effectiveSessions = useMemo(
    () => getEffectiveSessions(sessions, metricsMode),
    [sessions, metricsMode]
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
    const matches = sessions.filter(
      (s) =>
        s?.ai_analysis?.halves_comparison?.first_half &&
        s?.ai_analysis?.halves_comparison?.second_half
    );
    if (matches.length === 0) return null;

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
    };

    for (const m of matches) {
      const { first_half: f, second_half: s } = m.ai_analysis.halves_comparison;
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
    }

    const n = matches.length;
    const firstIntAvg = sum.firstInt / n;
    const secondIntAvg = sum.secondInt / n;
    const intensityPct =
      firstIntAvg > 0 ? ((secondIntAvg - firstIntAvg) / firstIntAvg) * 100 : 0;

    return {
      count: n,
      first: {
        duration_minutes: Math.round(sum.firstDur / n),
        distance_km: Math.round((sum.firstDist / n) * 100) / 100,
        intensity_m_min: Math.round(firstIntAvg * 10) / 10,
        sprints: Math.round((sum.firstSprints / n) * 10) / 10,
        balls_played: Math.round((sum.firstBalls / n) * 10) / 10,
      },
      second: {
        duration_minutes: Math.round(sum.secondDur / n),
        distance_km: Math.round((sum.secondDist / n) * 100) / 100,
        intensity_m_min: Math.round(secondIntAvg * 10) / 10,
        sprints: Math.round((sum.secondSprints / n) * 10) / 10,
        balls_played: Math.round((sum.secondBalls / n) * 10) / 10,
      },
      intensityPct: Math.round(intensityPct * 10) / 10,
    };
  }, [sessions]);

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
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">
            Progreso
          </h2>
          <p className="text-sm text-slate-400">
            Evolución temporal por sesión, tu carta de jugador de los últimos 30 días y gestión de objetivos.
          </p>
        </div>

        <MetricsModeToggle
          metricsMode={metricsMode}
          onChangeMetricsMode={onChangeMetricsMode}
        />
      </div>

      {/* 1. Gráfica de evolución temporal con media móvil de 4 sesiones */}
      <EvolutionChart sessions={effectiveSessions} metricsMode={metricsMode} />

      {/* Rendimiento acumulado 1.ª vs 2.ª Parte */}
      <section className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-white">
              Rendimiento 1.ª vs 2.ª Parte
            </h3>
            <p className="text-xs text-slate-400">
              Media acumulada por parte en partidos con desglose IA para medir tu aguante físico en la temporada.
            </p>
          </div>
          {halvesSummary && (
            <div className="flex items-center gap-2">
              <span className="rounded-md border border-slate-700 bg-[#0B0F19]/80 px-2 py-0.5 text-[11px] text-slate-300">
                {halvesSummary.count}{' '}
                {halvesSummary.count === 1 ? 'partido' : 'partidos'}
              </span>
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                  halvesSummary.intensityPct >= 0
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                }`}
              >
                {halvesSummary.intensityPct > 0 ? '+' : ''}
                {halvesSummary.intensityPct.toFixed(1)}% ritmo 2.ª vs 1.ª
              </span>
            </div>
          )}
        </div>

        {halvesSummary ? (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[
              { label: 'Media 1.ª Parte', data: halvesSummary.first },
              { label: 'Media 2.ª Parte', data: halvesSummary.second },
            ].map((half) => (
              <div
                key={half.label}
                className="rounded-xl border border-emerald-500/20 bg-[#0B0F19]/75 p-3.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-emerald-300">
                    {half.label}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {half.data.duration_minutes} min medios
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-4 gap-2 text-xs">
                  <div>
                    <p className="text-[10px] text-slate-400">Distancia</p>
                    <p className="font-bold text-white">
                      {half.data.distance_km.toFixed(2)} km
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400">Ritmo</p>
                    <p className="font-bold text-emerald-300">
                      {half.data.intensity_m_min.toFixed(1)} m/min
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400">Sprints</p>
                    <p className="font-bold text-white">{half.data.sprints}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400">Balones</p>
                    <p className="font-bold text-white">
                      {half.data.balls_played}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-xs text-slate-400">
            Aún no hay partidos con comparativa de 1.ª vs 2.ª parte. Analiza o re-analiza un partido con bloques de 5 minutos para ver aquí tu tendencia.
          </p>
        )}
      </section>

      {/* 2. Carta de Jugador estilo FIFA (últimos 30 días) + descarga PNG */}
      <PlayerCardFifa sessions={sessions} metricsMode={metricsMode} />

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
      <div className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-[#F59E0B]" />
            <h3 className="text-base font-semibold text-white">
              Salón de Récords Personales
            </h3>
          </div>
          {metricsMode === 'real' && (
            <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              Juego real · Sin calentamiento
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {recordCards.map((rec) => (
            <div
              key={rec.label}
              className="rounded-xl border border-slate-800 bg-[#0B0F19]/70 p-3.5"
            >
              <p className="text-xs text-slate-400">{rec.label}</p>
              <p className={`mt-1 text-xl font-bold ${rec.accent}`}>{rec.value}</p>
              <p className="mt-1 truncate text-[11px] text-slate-500">{rec.sub}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Tabla resumen mensual */}
      <div className="overflow-x-auto rounded-2xl border border-slate-800/80 bg-[#131A2A] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-white">
            Desglose por Mes
          </h3>
          {metricsMode === 'real' && (
            <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              Juego real · Sin calentamiento
            </span>
          )}
        </div>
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
    </div>
  );
}
