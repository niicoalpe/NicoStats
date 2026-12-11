import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Route,
  Zap,
  Flame,
  X,
  Calendar,
  Footprints,
  Trophy,
  ChevronRight,
  Swords,
} from 'lucide-react';
import {
  calculateWorkloadScore,
  getEffectiveSession,
  isMatchSession,
} from '../utils/metrics';
import { SessionDetailModal } from '../components/SessionDetailModal';
import { MetricsModeToggle } from '../components/MetricsModeToggle';

const INITIAL_FORM = {
  date: new Date().toISOString().slice(0, 10),
  title: '',
  type: 'Entrenamiento',
  duration_minutes: 60,
  distance_km: 6.0,
  high_intensity_km: 1.0,
  sprints: 18,
  max_speed_kmh: 28.5,
  passes: 40,
  shots: 4,
  rpe: 7,
};

const TYPE_FILTERS = [
  { key: 'Todos', label: 'Todos' },
  { key: 'Partido', label: 'Partidos' },
  { key: 'Entrenamiento', label: 'Entrenamientos' },
];

const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

function getSessionMonthKey(rawDate) {
  if (!rawDate) return '';
  const dateStr = String(rawDate).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return dateStr.slice(0, 7);
  }
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return '';
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(monthKey) {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const monthIdx = Number(monthStr) - 1;
  if (!Number.isFinite(year) || monthIdx < 0 || monthIdx > 11) {
    return monthKey;
  }
  return `${MONTH_NAMES_ES[monthIdx]} ${year}`;
}

function formatCardDateEs(rawDate) {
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

function getRpeBadgeStyle(rpe) {
  const val = Number(rpe);
  if (!Number.isFinite(val) || val < 1) {
    return {
      text: 'RPE —',
      className: 'border-slate-700 bg-slate-800/80 text-slate-400',
    };
  }
  if (val <= 3) {
    return {
      text: `RPE ${val}/10`,
      className: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400',
    };
  }
  if (val <= 6) {
    return {
      text: `RPE ${val}/10`,
      className: 'border-sky-500/30 bg-sky-500/15 text-sky-400',
    };
  }
  if (val <= 8) {
    return {
      text: `RPE ${val}/10`,
      className: 'border-amber-500/30 bg-amber-500/15 text-amber-400',
    };
  }
  return {
    text: `RPE ${val}/10`,
    className: 'border-rose-500/30 bg-rose-500/15 text-rose-400',
  };
}

function getDisplayOpponent(session) {
  if (!isMatchSession(session)) return null;
  const raw = typeof session.opponent === 'string' ? session.opponent.trim() : '';
  if (!raw) return null;
  if (raw.toLowerCase() === 'entrenamiento') {
    return null;
  }
  return raw;
}

export function Sessions({
  sessions = [],
  metricsMode = 'real',
  onChangeMetricsMode,
  onAddSession,
  onUpdateSession,
  onAnalyzeSession,
}) {
  const [filterType, setFilterType] = useState('Todos');
  const [selectedMonth, setSelectedMonth] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [selectedSessionId, setSelectedSessionId] = useState(null);

  const availableMonths = useMemo(() => {
    const keys = new Set();
    for (const session of sessions) {
      const key = getSessionMonthKey(session.date);
      if (key) keys.add(key);
    }
    return Array.from(keys).sort((a, b) => b.localeCompare(a));
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...sessions]
      .filter((session) => {
        const matchesType =
          filterType === 'Todos' || session.type === filterType;
        const matchesMonth =
          selectedMonth === 'ALL' ||
          getSessionMonthKey(session.date) === selectedMonth;
        const matchesSearch =
          !q ||
          (session.title || '').toLowerCase().includes(q) ||
          (isMatchSession(session) &&
            (session.opponent || '').toLowerCase().includes(q));
        return matchesType && matchesMonth && matchesSearch;
      })
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }, [sessions, filterType, selectedMonth, searchQuery]);

  const selectedSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) || null,
    [sessions, selectedSessionId]
  );

  const previewWorkload = useMemo(() => calculateWorkloadScore(form), [form]);

  const handleChange = (e) => {
    const { name, value, type } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]: type === 'number' ? Number(value) : value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSubmitting(true);
    try {
      await onAddSession(form);
      setForm(INITIAL_FORM);
      setShowForm(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Cabecera */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
            Sesiones
          </h2>
          <p className="text-xs text-slate-400 sm:text-sm">
            Historial completo de partidos y entrenamientos. Pulsa cualquier
            sesión para ver todas sus métricas y editar tus datos.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
          <MetricsModeToggle
            metricsMode={metricsMode}
            onChangeMetricsMode={onChangeMetricsMode}
          />
          <button
            type="button"
            onClick={() => setShowForm((prev) => !prev)}
            className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#10B981] px-4 py-2 text-sm font-semibold text-[#0B0F19] transition hover:bg-[#10B981]/90 cursor-pointer sm:min-h-0 sm:w-auto sm:py-2.5"
          >
            {showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            <span>{showForm ? 'Cancelar' : 'Nueva Sesión'}</span>
          </button>
        </div>
      </div>

      {/* Formulario de nueva sesión */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-[#10B981]/30 bg-[#131A2A] p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-white">
              Registrar sesión manual
            </h3>
            <span className="rounded-lg bg-[#10B981]/15 px-3 py-1 text-xs font-semibold text-[#10B981]">
              Workload estimado: {previewWorkload} pts
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-slate-400">Título</span>
              <input
                type="text"
                name="title"
                required
                placeholder="Ej: Partido Liga F7 vs Centro"
                value={form.title}
                onChange={handleChange}
                className="w-full rounded-xl border border-slate-700 bg-[#0B0F19] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#10B981] focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-400">Fecha</span>
              <input
                type="date"
                name="date"
                value={form.date}
                onChange={handleChange}
                className="w-full rounded-xl border border-slate-700 bg-[#0B0F19] px-3 py-2 text-sm text-white focus:border-[#10B981] focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-400">Tipo</span>
              <select
                name="type"
                value={form.type}
                onChange={handleChange}
                className="w-full rounded-xl border border-slate-700 bg-[#0B0F19] px-3 py-2 text-sm text-white focus:border-[#10B981] focus:outline-none"
              >
                <option value="Entrenamiento">Entrenamiento</option>
                <option value="Partido">Partido</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-400">
                Duración (min)
              </span>
              <input
                type="number"
                name="duration_minutes"
                min="1"
                value={form.duration_minutes}
                onChange={handleChange}
                className="w-full rounded-xl border border-slate-700 bg-[#0B0F19] px-3 py-2 text-sm text-white focus:border-[#10B981] focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-400">
                Distancia (km)
              </span>
              <input
                type="number"
                step="0.1"
                name="distance_km"
                min="0"
                value={form.distance_km}
                onChange={handleChange}
                className="w-full rounded-xl border border-slate-700 bg-[#0B0F19] px-3 py-2 text-sm text-white focus:border-[#10B981] focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-400">
                Sprints
              </span>
              <input
                type="number"
                name="sprints"
                min="0"
                value={form.sprints}
                onChange={handleChange}
                className="w-full rounded-xl border border-slate-700 bg-[#0B0F19] px-3 py-2 text-sm text-white focus:border-[#10B981] focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-400">
                Vel. Máx (km/h)
              </span>
              <input
                type="number"
                step="0.1"
                name="max_speed_kmh"
                min="0"
                value={form.max_speed_kmh}
                onChange={handleChange}
                className="w-full rounded-xl border border-slate-700 bg-[#0B0F19] px-3 py-2 text-sm text-white focus:border-[#10B981] focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-400">Pases</span>
              <input
                type="number"
                name="passes"
                min="0"
                value={form.passes}
                onChange={handleChange}
                className="w-full rounded-xl border border-slate-700 bg-[#0B0F19] px-3 py-2 text-sm text-white focus:border-[#10B981] focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-400">Tiros</span>
              <input
                type="number"
                name="shots"
                min="0"
                value={form.shots}
                onChange={handleChange}
                className="w-full rounded-xl border border-slate-700 bg-[#0B0F19] px-3 py-2 text-sm text-white focus:border-[#10B981] focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-400">
                RPE (1-10)
              </span>
              <input
                type="number"
                name="rpe"
                min="1"
                max="10"
                value={form.rpe}
                onChange={handleChange}
                className="w-full rounded-xl border border-slate-700 bg-[#0B0F19] px-3 py-2 text-sm text-white focus:border-[#10B981] focus:outline-none"
              />
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-[#10B981] px-5 py-2 text-sm font-semibold text-[#0B0F19] transition hover:bg-[#10B981]/90 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Guardando...' : 'Guardar Sesión'}
            </button>
          </div>
        </form>
      )}

      {/* Filtros rápidos + Selector de mes + Búsqueda */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar whitespace-nowrap -mx-1 px-1 pb-0.5">
          {TYPE_FILTERS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setFilterType(item.key)}
              className={`shrink-0 min-h-[38px] rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                filterType === item.key
                  ? 'bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30'
                  : 'bg-[#131A2A] text-slate-400 border border-slate-800 hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}

          <span className="ml-1 shrink-0 text-xs text-slate-500">
            {filteredSessions.length}{' '}
            {filteredSessions.length === 1 ? 'sesión' : 'sesiones'}
          </span>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          {/* Selector de mes */}
          <div className="relative">
            <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <select
              aria-label="Filtrar por mes"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full appearance-none rounded-xl border border-slate-800 bg-[#131A2A] py-2 pl-9 pr-8 text-sm text-white focus:border-[#10B981] focus:outline-none sm:w-48 cursor-pointer"
            >
              <option value="ALL">Todos los meses</option>
              {availableMonths.map((monthKey) => (
                <option key={monthKey} value={monthKey}>
                  {formatMonthLabel(monthKey)}
                </option>
              ))}
            </select>
          </div>

          {/* Buscador */}
          <div className="relative w-full sm:w-60">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              placeholder="Buscar título o rival..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-slate-800 bg-[#131A2A] py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-[#10B981] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Listado de tarjetas de sesión ordenadas por fecha descendente */}
      <div className="space-y-3">
        {filteredSessions.map((rawSession) => {
          const isMatch = isMatchSession(rawSession);
          const session = getEffectiveSession(rawSession, metricsMode);
          const opponent = isMatch ? getDisplayOpponent(session) : null;
          const goals = Number(session.goals ?? 0);
          const assists = Number(session.assists ?? 0);
          const rpeBadge = getRpeBadgeStyle(session.rpe);
          const hasRealMetrics = Boolean(
            isMatch && metricsMode === 'real' && rawSession.ai_analysis?.real_metrics
          );

          return (
            <button
              key={session.id}
              type="button"
              onClick={() => setSelectedSessionId(session.id)}
              className="group w-full rounded-2xl border border-slate-800/80 bg-[#131A2A] p-4 text-left transition hover:border-[#10B981]/40 hover:bg-[#161F33] focus:border-[#10B981]/60 focus:outline-none cursor-pointer"
            >
              <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
                {/* Bloque izquierdo: tipo, fecha, título y rival */}
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        session.type === 'Partido'
                          ? 'bg-[#F59E0B]/15 text-[#F59E0B]'
                          : 'bg-[#10B981]/15 text-[#10B981]'
                      }`}
                    >
                      {session.type}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                      <Calendar className="h-3.5 w-3.5 text-slate-500" />
                      {formatCardDateEs(session.date)}
                    </span>
                    {opponent && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-700/80 bg-[#0B0F19]/80 px-2 py-0.5 text-[11px] font-medium text-slate-200">
                        <Swords className="h-3 w-3 text-[#F59E0B]" />
                        vs {opponent}
                      </span>
                    )}
                    {hasRealMetrics && (
                      <span className="inline-flex items-center rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        Sin calentamiento
                      </span>
                    )}
                  </div>

                  <h3 className="truncate text-base font-semibold text-white group-hover:text-[#10B981] transition-colors">
                    {session.title}
                  </h3>
                </div>

                {/* Bloque derecho: métricas clave + badge RPE */}
                <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 lg:justify-end">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B0F19]/70 px-2.5 py-1.5 text-xs font-medium text-slate-200">
                    <Route className="h-3.5 w-3.5 text-[#10B981]" />
                    {Number(session.distance_km ?? 0).toFixed(2)} km
                  </span>

                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B0F19]/70 px-2.5 py-1.5 text-xs font-medium text-slate-200">
                    <Zap className="h-3.5 w-3.5 text-[#F59E0B]" />
                    {Number(session.max_speed_kmh ?? 0).toFixed(1)} km/h
                  </span>

                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B0F19]/70 px-2.5 py-1.5 text-xs font-medium text-slate-200">
                    <Footprints className="h-3.5 w-3.5 text-purple-400" />
                    {session.sprints ?? 0} sprints
                  </span>

                  {isMatch && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B0F19]/70 px-2.5 py-1.5 text-xs font-medium text-slate-200">
                      <Trophy className="h-3.5 w-3.5 text-sky-400" />
                      {goals}G · {assists}A
                    </span>
                  )}

                  <span
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${rpeBadge.className}`}
                  >
                    <Flame className="h-3.5 w-3.5" />
                    {rpeBadge.text}
                  </span>

                  <span className="hidden items-center text-xs font-medium text-slate-500 group-hover:text-slate-300 sm:inline-flex">
                    <ChevronRight className="h-4 w-4" />
                  </span>
                </div>
              </div>
            </button>
          );
        })}

        {filteredSessions.length === 0 && (
          <div className="rounded-2xl border border-slate-800 bg-[#131A2A] p-8 text-center text-sm text-slate-400">
            No se encontraron sesiones con los filtros actuales.
          </div>
        )}
      </div>

      {/* Modal de detalle y edición */}
      <SessionDetailModal
        session={selectedSession}
        allSessions={sessions}
        metricsMode={metricsMode}
        onClose={() => setSelectedSessionId(null)}
        onSave={onUpdateSession}
        onAnalyze={onAnalyzeSession}
      />
    </div>
  );
}
