import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { BarChart3, TrendingUp } from 'lucide-react';
import {
  EVOLUTION_METRICS,
  buildSessionEvolutionSeries,
} from '../utils/metrics';

const RANGE_OPTIONS = [
  { id: 12, label: 'Últimas 12' },
  { id: 24, label: 'Últimas 24' },
  { id: 0, label: 'Todas' },
];

function CustomTooltip({ active, payload, metric }) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="max-w-[230px] rounded-xl border border-slate-700/90 bg-[#0B0F19]/95 px-3 py-2 text-[11px] shadow-xl sm:max-w-none sm:px-3.5 sm:py-2.5 sm:text-xs">
      <div className="mb-1.5 flex items-center justify-between gap-2 sm:gap-3">
        <span className="truncate font-semibold text-white">{row.title}</span>
        <span className="shrink-0 rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
          {row.type}
        </span>
      </div>
      <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>{row.date}</span>
        {row.usingRealMetrics && (
          <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
            Juego real
          </span>
        )}
      </div>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-300">
            <span
              className="h-2 w-2 rounded-sm"
              style={{ backgroundColor: metric.color }}
            />
            {metric.label}
          </span>
          <span className="font-bold text-white">
            {row.value} {metric.unit}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-300">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: metric.avgColor }}
            />
            Media móvil (4 ses.)
          </span>
          <span className="font-semibold text-amber-300">
            {row.movingAvg} {metric.unit}
          </span>
        </div>
      </div>
    </div>
  );
}

export function EvolutionChart({ sessions = [], metricsMode = 'real' }) {
  const [selectedMetricKey, setSelectedMetricKey] = useState('distance_km');
  const [rangeLimit, setRangeLimit] = useState(12);

  const selectedMetric = useMemo(
    () =>
      EVOLUTION_METRICS.find((m) => m.key === selectedMetricKey) ||
      EVOLUTION_METRICS[0],
    [selectedMetricKey]
  );

  const fullSeries = useMemo(
    () => buildSessionEvolutionSeries(sessions, selectedMetricKey, 4),
    [sessions, selectedMetricKey]
  );

  const visibleSeries = useMemo(() => {
    if (!rangeLimit || fullSeries.length <= rangeLimit) return fullSeries;
    return fullSeries.slice(-rangeLimit);
  }, [fullSeries, rangeLimit]);

  const summary = useMemo(() => {
    if (!visibleSeries.length) {
      return { latest: 0, latestAvg: 0, peak: 0 };
    }
    const last = visibleSeries[visibleSeries.length - 1];
    const peak = visibleSeries.reduce((max, item) => Math.max(max, item.value), 0);
    const realCount = visibleSeries.filter((item) => item.usingRealMetrics).length;
    return {
      latest: last.value,
      latestAvg: last.movingAvg,
      peak,
      realCount,
    };
  }, [visibleSeries]);

  return (
    <section className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-4 sm:p-5">
      <div className="flex flex-col gap-3.5 sm:gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#10B981]/30 bg-[#10B981]/15 text-[#10B981] sm:h-10 sm:w-10">
            <BarChart3 className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <h3 className="text-sm font-semibold text-white sm:text-base">
                Evolución Temporal por Sesión
              </h3>
              {metricsMode === 'real' ? (
                <span className="inline-flex items-center rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  Sin calentamiento · {summary.realCount}/{visibleSeries.length} filtradas
                </span>
              ) : (
                <span className="inline-flex items-center rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                  Toda la sesión
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Barras por sesión y línea de media móvil de las últimas 4 sesiones.
            </p>
          </div>
        </div>

        {/* Selector de ventana */}
        <div className="grid w-full grid-cols-3 gap-1 rounded-xl border border-slate-800 bg-[#0B0F19] p-1 sm:inline-flex sm:w-auto sm:self-start">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRangeLimit(opt.id)}
              className={`min-h-[38px] whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer sm:min-h-0 ${
                rangeLimit === opt.id
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Selector de métrica: scroll horizontal suave en móvil */}
      <div className="mt-3.5 flex items-center gap-2 overflow-x-auto no-scrollbar whitespace-nowrap -mx-1 px-1 pb-1 sm:mt-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
        {EVOLUTION_METRICS.map((metric) => {
          const isActive = metric.key === selectedMetricKey;
          return (
            <button
              key={metric.key}
              type="button"
              onClick={() => setSelectedMetricKey(metric.key)}
              className={`inline-flex min-h-[38px] shrink-0 items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer sm:min-h-0 sm:px-3.5 sm:py-2 ${
                isActive
                  ? 'border-[#10B981]/50 bg-[#10B981]/15 text-white shadow-sm'
                  : 'border-slate-800 bg-[#0B0F19]/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
              }`}
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: metric.color }}
              />
              {metric.label}
            </button>
          );
        })}
      </div>

      {/* Resumen rápido de la métrica */}
      <div className="mt-3.5 grid grid-cols-3 gap-2 sm:mt-4 sm:gap-3">
        <div className="rounded-xl border border-slate-800/80 bg-[#0B0F19]/70 px-2.5 py-2 sm:px-3.5 sm:py-2.5">
          <p className="truncate text-[10px] text-slate-400 sm:text-[11px]">Última sesión</p>
          <p className="mt-0.5 whitespace-nowrap text-sm font-bold text-white sm:text-lg">
            {summary.latest}{' '}
            <span className="text-[10px] font-normal text-slate-400 sm:text-xs">
              {selectedMetric.unit}
            </span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-800/80 bg-[#0B0F19]/70 px-2.5 py-2 sm:px-3.5 sm:py-2.5">
          <p className="flex items-center gap-1 truncate text-[10px] text-slate-400 sm:text-[11px]">
            <TrendingUp className="h-3 w-3 shrink-0 text-[#F59E0B]" />
            <span className="truncate">Media (4)</span>
          </p>
          <p className="mt-0.5 whitespace-nowrap text-sm font-bold text-[#F59E0B] sm:text-lg">
            {summary.latestAvg}{' '}
            <span className="text-[10px] font-normal text-slate-400 sm:text-xs">
              {selectedMetric.unit}
            </span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-800/80 bg-[#0B0F19]/70 px-2.5 py-2 sm:px-3.5 sm:py-2.5">
          <p className="truncate text-[10px] text-slate-400 sm:text-[11px]">Pico tramo</p>
          <p className="mt-0.5 whitespace-nowrap text-sm font-bold text-[#10B981] sm:text-lg">
            {summary.peak}{' '}
            <span className="text-[10px] font-normal text-slate-400 sm:text-xs">
              {selectedMetric.unit}
            </span>
          </p>
        </div>
      </div>

      {/* Gráfica combinada */}
      <div className="mt-4 h-60 w-full sm:mt-5 sm:h-80">
        {visibleSeries.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-800 text-sm text-slate-400">
            No hay sesiones registradas para mostrar la evolución.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={visibleSeries}
              margin={{ top: 10, right: 8, left: -16, bottom: 4 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#1E293B"
                vertical={false}
              />
              <XAxis
                dataKey="shortDate"
                stroke="#64748B"
                fontSize={10}
                tickLine={false}
                axisLine={false}
                interval="preserveStartEnd"
                minTickGap={18}
              />
              <YAxis
                stroke="#64748B"
                fontSize={10}
                tickLine={false}
                axisLine={false}
                width={36}
                domain={[0, 'auto']}
              />
              <Tooltip
                wrapperStyle={{ zIndex: 20, maxWidth: '85vw' }}
                cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                content={<CustomTooltip metric={selectedMetric} />}
              />
              <Bar
                dataKey="value"
                name={selectedMetric.label}
                fill={selectedMetric.color}
                fillOpacity={0.78}
                radius={[6, 6, 0, 0]}
                maxBarSize={36}
              />
              <Line
                type="monotone"
                dataKey="movingAvg"
                name="Media móvil (4 sesiones)"
                stroke="#F59E0B"
                strokeWidth={2.75}
                dot={{ r: 3.5, fill: '#F59E0B', stroke: '#0B0F19', strokeWidth: 1.5 }}
                activeDot={{ r: 5.5, fill: '#FBBF24', stroke: '#0B0F19', strokeWidth: 2 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Leyenda manual limpia */}
      <div className="mt-3 flex flex-wrap items-center justify-end gap-4 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-2.5 w-2.5 rounded-sm"
            style={{ backgroundColor: selectedMetric.color }}
          />
          {selectedMetric.label} por sesión
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded-full bg-[#F59E0B]" />
          Media móvil (últimas 4 sesiones)
        </span>
      </div>
    </section>
  );
}
