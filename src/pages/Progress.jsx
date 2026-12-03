import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Trophy, TrendingUp, BarChart3 } from 'lucide-react';
import {
  calculateMonthlyAverages,
  calculateHistoricalRecords,
} from '../utils/metrics';

export function Progress({ sessions }) {
  const monthly = useMemo(() => calculateMonthlyAverages(sessions), [sessions]);
  const records = useMemo(() => calculateHistoricalRecords(sessions), [sessions]);

  const recordCards = [
    { label: 'Mayor Workload', value: `${records.maxWorkload.value} pts`, sub: records.maxWorkload.label, accent: 'text-[#10B981]' },
    { label: 'Mayor Distancia', value: `${records.maxDistanceKm.value} km`, sub: records.maxDistanceKm.label, accent: 'text-white' },
    { label: 'Velocidad Punta', value: `${records.maxSpeedKmh.value} km/h`, sub: records.maxSpeedKmh.label, accent: 'text-[#F59E0B]' },
    { label: 'Máx. Sprints', value: `${records.maxSprints.value}`, sub: records.maxSprints.label, accent: 'text-white' },
    { label: 'Máx. Pases', value: `${records.maxPasses.value}`, sub: records.maxPasses.label, accent: 'text-[#10B981]' },
    { label: 'Máx. Tiros', value: `${records.maxShots.value}`, sub: records.maxShots.label, accent: 'text-[#F59E0B]' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-white">
          Progreso
        </h2>
        <p className="text-sm text-slate-400">
          Evolución de medias mensuales y récords históricos personales.
        </p>
      </div>

      {/* Gráficos mensuales */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-5">
          <div className="mb-4 flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-[#10B981]" />
            <div>
              <h3 className="text-base font-semibold text-white">
                Media Mensual de Workload
              </h3>
              <p className="text-xs text-slate-400">Carga promedio por sesión</p>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthly} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis dataKey="label" stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B0F19',
                    borderColor: '#334155',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#F1F5F9',
                  }}
                />
                <Bar dataKey="avgWorkload" name="Workload Medio" fill="#10B981" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-5">
          <div className="mb-4 flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-[#F59E0B]" />
            <div>
              <h3 className="text-base font-semibold text-white">
                Velocidad Máxima Media (km/h)
              </h3>
              <p className="text-xs text-slate-400">Tendencia mensual de explosividad</p>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthly} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis dataKey="label" stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} domain={['auto', 'auto']} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B0F19',
                    borderColor: '#334155',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#F1F5F9',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="avgMaxSpeedKmh"
                  name="Vel. Máx Media"
                  stroke="#F59E0B"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#F59E0B' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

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
      <div className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-5 overflow-x-auto">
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
                <td className="py-3 pr-4 text-[#10B981] font-semibold">{m.avgWorkload} pts</td>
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
