import React, { useMemo } from 'react';
import {
  Activity,
  Flame,
  Gauge,
  Trophy,
  Zap,
  Route,
  Calendar,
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
import { StatCard } from '../components/StatCard';
import {
  calculateACWR,
  calculateHistoricalRecords,
  getSessionWorkload,
} from '../utils/metrics';

export function Dashboard({ sessions, loading }) {
  const acwr = useMemo(() => calculateACWR(sessions), [sessions]);
  const records = useMemo(() => calculateHistoricalRecords(sessions), [sessions]);

  const chartData = useMemo(() => {
    return [...sessions]
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .slice(-10)
      .map((s) => ({
        date: s.date.slice(5),
        workload: getSessionWorkload(s),
        distance: Number(s.distance_km || 0),
        title: s.title,
      }));
  }, [sessions]);

  const recentSessions = useMemo(() => sessions.slice(0, 4), [sessions]);

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-8 w-48 rounded-lg bg-[#131A2A]" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, idx) => (
            <div key={idx} className="h-28 rounded-2xl bg-[#131A2A]" />
          ))}
        </div>
        <div className="h-72 rounded-2xl bg-[#131A2A]" />
      </div>
    );
  }

  const acwrAccent = acwr.zone === 'optimal' ? 'emerald' : 'amber';

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">
            Dashboard
          </h2>
          <p className="text-sm text-slate-400">
            Resumen de carga aguda/crónica, rendimiento y récords personales.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-[#131A2A] px-3 py-1.5 text-xs text-slate-300">
          <Calendar className="h-3.5 w-3.5 text-[#10B981]" />
          <span>{sessions.length} sesiones registradas</span>
        </div>
      </div>

      {/* KPIs principales */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Ratio ACWR"
          value={acwr.ratio.toFixed(2)}
          icon={Activity}
          accent={acwrAccent}
          badge={acwr.zone === 'optimal' ? 'Óptimo' : 'Atención'}
          subtitle={acwr.zoneLabel}
        />
        <StatCard
          title="Carga Aguda (7d)"
          value={acwr.acuteLoad}
          unit="pts"
          icon={Flame}
          accent="emerald"
          subtitle="Últimos 7 días"
        />
        <StatCard
          title="Media Crónica (28d)"
          value={acwr.chronicLoadWeeklyAvg}
          unit="pts/sem"
          icon={Gauge}
          accent="amber"
          subtitle={`Total 28d: ${acwr.chronicTotal28d} pts`}
        />
        <StatCard
          title="Velocidad Máxima"
          value={records.maxSpeedKmh.value}
          unit="km/h"
          icon={Zap}
          accent="emerald"
          subtitle={records.maxSpeedKmh.label}
        />
      </div>

      {/* Gráfico de evolución de carga */}
      <div className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-5">
        <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-semibold text-white">
              Tendencia de Workload Score
            </h3>
            <p className="text-xs text-slate-400">
              Últimas 10 sesiones registradas
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />
              Workload
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />
              Distancia (km)
            </span>
          </div>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="workloadGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10B981" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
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
        </div>
      </div>

      {/* Récords y Últimas Sesiones */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Récords históricos destacados */}
        <div className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-5">
          <div className="mb-4 flex items-center gap-2">
            <Trophy className="h-5 w-5 text-[#F59E0B]" />
            <h3 className="text-base font-semibold text-white">
              Récords Históricos
            </h3>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-800 bg-[#0B0F19]/70 p-3">
              <p className="text-xs text-slate-400">Mayor Workload</p>
              <p className="mt-1 text-xl font-bold text-[#10B981]">
                {records.maxWorkload.value}{' '}
                <span className="text-xs font-normal text-slate-400">pts</span>
              </p>
              <p className="mt-1 truncate text-[11px] text-slate-500">
                {records.maxWorkload.date || '—'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0B0F19]/70 p-3">
              <p className="text-xs text-slate-400">Mayor Distancia</p>
              <p className="mt-1 text-xl font-bold text-white">
                {records.maxDistanceKm.value}{' '}
                <span className="text-xs font-normal text-slate-400">km</span>
              </p>
              <p className="mt-1 truncate text-[11px] text-slate-500">
                {records.maxDistanceKm.date || '—'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0B0F19]/70 p-3">
              <p className="text-xs text-slate-400">Máx. Sprints</p>
              <p className="mt-1 text-xl font-bold text-[#F59E0B]">
                {records.maxSprints.value}
              </p>
              <p className="mt-1 truncate text-[11px] text-slate-500">
                {records.maxSprints.date || '—'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0B0F19]/70 p-3">
              <p className="text-xs text-slate-400">Máx. Pases</p>
              <p className="mt-1 text-xl font-bold text-white">
                {records.maxPasses.value}
              </p>
              <p className="mt-1 truncate text-[11px] text-slate-500">
                {records.maxPasses.date || '—'}
              </p>
            </div>
          </div>
        </div>

        {/* Últimas sesiones */}
        <div className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-5">
          <div className="mb-4 flex items-center gap-2">
            <Route className="h-5 w-5 text-[#10B981]" />
            <h3 className="text-base font-semibold text-white">
              Sesiones Recientes
            </h3>
          </div>
          <div className="space-y-3">
            {recentSessions.map((session) => (
              <div
                key={session.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-[#0B0F19]/60 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-100">
                    {session.title}
                  </p>
                  <p className="text-xs text-slate-400">
                    {session.date} · {session.distance_km} km · {session.duration_minutes} min
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span className="inline-block rounded-lg bg-[#10B981]/15 px-2.5 py-1 text-xs font-semibold text-[#10B981]">
                    {getSessionWorkload(session)} pts
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
