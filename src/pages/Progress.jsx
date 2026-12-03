import React, { useMemo } from 'react';
import { Trophy } from 'lucide-react';
import { EvolutionChart } from '../components/EvolutionChart';
import { PlayerCardFifa } from '../components/PlayerCardFifa';
import { GoalsManager } from '../components/GoalsManager';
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
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-white">
          Progreso
        </h2>
        <p className="text-sm text-slate-400">
          Evolución temporal por sesión, tu carta de jugador de los últimos 30 días y gestión de objetivos.
        </p>
      </div>

      {/* 1. Gráfica de evolución temporal con media móvil de 4 sesiones */}
      <EvolutionChart sessions={effectiveSessions} />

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
        <div className="mb-4 flex items-center gap-2">
          <Trophy className="h-5 w-5 text-[#F59E0B]" />
          <h3 className="text-base font-semibold text-white">
            Salón de Récords Personales
          </h3>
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
        <h3 className="mb-4 text-base font-semibold text-white">
          Desglose por Mes
        </h3>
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
