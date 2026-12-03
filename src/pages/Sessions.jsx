import React, { useState, useMemo } from 'react';
import { Plus, Search, Timer, Route, Zap, Flame, X } from 'lucide-react';
import { calculateWorkloadScore, getSessionWorkload } from '../utils/metrics';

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

export function Sessions({ sessions, onAddSession }) {
  const [filterType, setFilterType] = useState('Todas');
  const [searchQuery, setSearchQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);

  const filteredSessions = useMemo(() => {
    return sessions.filter((session) => {
      const matchesType =
        filterType === 'Todas' || session.type === filterType;
      const matchesSearch =
        !searchQuery.trim() ||
        session.title.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesType && matchesSearch;
    });
  }, [sessions, filterType, searchQuery]);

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
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">
            Sesiones
          </h2>
          <p className="text-sm text-slate-400">
            Historial completo de partidos y entrenamientos registrados.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((prev) => !prev)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#10B981] px-4 py-2.5 text-sm font-semibold text-[#0B0F19] transition hover:bg-[#10B981]/90 cursor-pointer"
        >
          {showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          <span>{showForm ? 'Cancelar' : 'Nueva Sesión'}</span>
        </button>
      </div>

      {/* Formulario de nueva sesión */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-[#10B981]/30 bg-[#131A2A] p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-white">
              Registrar sesión de Footbar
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
              <span className="text-xs font-medium text-slate-400">Duración (min)</span>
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
              <span className="text-xs font-medium text-slate-400">Distancia (km)</span>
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
              <span className="text-xs font-medium text-slate-400">Sprints</span>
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
              <span className="text-xs font-medium text-slate-400">Vel. Máx (km/h)</span>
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
              <span className="text-xs font-medium text-slate-400">RPE (1-10)</span>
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

      {/* Filtros */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-2">
          {['Todas', 'Partido', 'Entrenamiento'].map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setFilterType(type)}
              className={`rounded-xl px-3.5 py-2 text-xs font-medium transition cursor-pointer ${
                filterType === type
                  ? 'bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30'
                  : 'bg-[#131A2A] text-slate-400 border border-slate-800 hover:text-slate-200'
              }`}
            >
              {type}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            placeholder="Buscar sesión..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-xl border border-slate-800 bg-[#131A2A] py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-[#10B981] focus:outline-none"
          />
        </div>
      </div>

      {/* Lista de sesiones */}
      <div className="space-y-3">
        {filteredSessions.map((session) => (
          <div
            key={session.id}
            className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-4 transition hover:border-slate-700"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      session.type === 'Partido'
                        ? 'bg-[#F59E0B]/15 text-[#F59E0B]'
                        : 'bg-[#10B981]/15 text-[#10B981]'
                    }`}
                  >
                    {session.type}
                  </span>
                  <span className="text-xs text-slate-400">{session.date}</span>
                </div>
                <h3 className="text-base font-semibold text-white">
                  {session.title}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                <span className="flex items-center gap-1.5">
                  <Timer className="h-3.5 w-3.5 text-slate-400" />
                  {session.duration_minutes} min
                </span>
                <span className="flex items-center gap-1.5">
                  <Route className="h-3.5 w-3.5 text-slate-400" />
                  {session.distance_km} km
                </span>
                <span className="flex items-center gap-1.5">
                  <Zap className="h-3.5 w-3.5 text-[#F59E0B]" />
                  {session.max_speed_kmh} km/h
                </span>
                <span className="inline-flex items-center gap-1 rounded-xl bg-[#10B981]/15 px-3 py-1.5 font-semibold text-[#10B981]">
                  <Flame className="h-3.5 w-3.5" />
                  {getSessionWorkload(session)} pts
                </span>
              </div>
            </div>
          </div>
        ))}

        {filteredSessions.length === 0 && (
          <div className="rounded-2xl border border-slate-800 bg-[#131A2A] p-8 text-center text-sm text-slate-400">
            No se encontraron sesiones con los filtros actuales.
          </div>
        )}
      </div>
    </div>
  );
}
