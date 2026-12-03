import React, { useMemo, useState } from 'react';
import {
  Target,
  Plus,
  Pencil,
  Power,
  RotateCcw,
  CheckCircle2,
  X,
  Loader2,
  Calendar,
} from 'lucide-react';
import { normalizeGoal } from '../hooks/useGoals';

const METRIC_OPTIONS = [
  { value: 'distance_km', label: 'Distancia (km)', unit: 'km' },
  { value: 'max_speed_kmh', label: 'Velocidad Máxima (km/h)', unit: 'km/h' },
  { value: 'sprints', label: 'Sprints', unit: 'sprints' },
  { value: 'workload_score', label: 'Carga / Workload (pts)', unit: 'pts' },
  { value: 'high_intensity_km', label: 'Alta Intensidad (km)', unit: 'km' },
  { value: 'intensity_m_min', label: 'Intensidad media (m/min)', unit: 'm/min' },
  { value: 'passes', label: 'Pases', unit: 'pases' },
  { value: 'shots', label: 'Tiros', unit: 'tiros' },
  { value: 'sessions', label: 'Sesiones jugadas', unit: 'sesiones' },
];

const PERIOD_OPTIONS = [
  { value: 'monthly', label: 'Mensual' },
  { value: 'weekly', label: 'Semanal (7d)' },
  { value: 'all_time', label: 'Temporada / Histórico' },
];

const EMPTY_FORM = {
  title: '',
  metric: 'distance_km',
  period: 'monthly',
  target_value: '',
  unit: 'km',
  deadline: '',
};

export function GoalsManager({
  allGoals = [],
  sessions = [],
  loading = false,
  error = null,
  onCreateGoal,
  onUpdateGoal,
  onToggleGoalActive,
}) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [showInactive, setShowInactive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState(null);
  const [formFeedback, setFormFeedback] = useState(null);

  const normalizedGoals = useMemo(
    () =>
      allGoals.map((row) => ({
        raw: row,
        norm: normalizeGoal(row, sessions),
      })),
    [allGoals, sessions]
  );

  const activeGoals = useMemo(
    () => normalizedGoals.filter((g) => g.norm.isActive),
    [normalizedGoals]
  );

  const inactiveGoals = useMemo(
    () => normalizedGoals.filter((g) => !g.norm.isActive),
    [normalizedGoals]
  );

  const visibleGoals = showInactive ? normalizedGoals : activeGoals;

  const handleMetricChange = (nextMetric) => {
    const found = METRIC_OPTIONS.find((m) => m.value === nextMetric);
    setForm((prev) => ({
      ...prev,
      metric: nextMetric,
      unit: found ? found.unit : prev.unit,
    }));
  };

  const handleStartEdit = (goalPair) => {
    const { norm } = goalPair;
    setEditingId(norm.id);
    setForm({
      title: norm.title || '',
      metric: norm.metric || 'distance_km',
      period: norm.period || 'monthly',
      target_value: norm.targetValue ? String(norm.targetValue) : '',
      unit: norm.unit || '',
      deadline: norm.deadline ? String(norm.deadline).slice(0, 10) : '',
    });
    setFormFeedback(null);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormFeedback(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormFeedback(null);

    const title = form.title.trim();
    const targetVal = Number(form.target_value);
    if (!title) {
      setFormFeedback({ type: 'error', text: 'Escribe un título para el objetivo.' });
      return;
    }
    if (!Number.isFinite(targetVal) || targetVal <= 0) {
      setFormFeedback({
        type: 'error',
        text: 'El valor objetivo debe ser mayor que 0.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        title,
        metric: form.metric,
        period: form.period,
        target_value: targetVal,
        unit: form.unit.trim(),
        deadline: form.deadline || null,
      };

      if (editingId) {
        await onUpdateGoal(editingId, payload);
        setFormFeedback({ type: 'success', text: 'Objetivo actualizado correctamente.' });
      } else {
        await onCreateGoal(payload);
        setFormFeedback({ type: 'success', text: 'Objetivo creado correctamente.' });
      }
      setEditingId(null);
      setForm(EMPTY_FORM);
    } catch (err) {
      setFormFeedback({
        type: 'error',
        text: err?.message || 'No se pudo guardar el objetivo.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggle = async (rawGoal) => {
    setTogglingId(rawGoal.id);
    setFormFeedback(null);
    try {
      await onToggleGoalActive(rawGoal);
      if (editingId === rawGoal.id) {
        setEditingId(null);
        setForm(EMPTY_FORM);
      }
    } catch (err) {
      setFormFeedback({
        type: 'error',
        text: err?.message || 'No se pudo cambiar el estado del objetivo.',
      });
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-5">
      <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#10B981]/30 bg-[#10B981]/15 text-[#10B981]">
            <Target className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-white">
              Gestor de Objetivos
            </h3>
            <p className="text-xs text-slate-400">
              Crea, edita o desactiva objetivos conectados automáticamente a tus sesiones.
            </p>
          </div>
        </div>

        {inactiveGoals.length > 0 && (
          <button
            type="button"
            onClick={() => setShowInactive((v) => !v)}
            className="self-start rounded-xl border border-slate-700/80 bg-[#0B0F19] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:text-white"
          >
            {showInactive
              ? 'Ocultar desactivados'
              : `Ver desactivados (${inactiveGoals.length})`}
          </button>
        )}
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-300">
          {error}
        </div>
      )}

      {formFeedback && (
        <div
          className={`mb-4 rounded-xl border px-3.5 py-2.5 text-xs ${
            formFeedback.type === 'error'
              ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
          }`}
        >
          {formFeedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Formulario crear / editar */}
        <form
          onSubmit={handleSubmit}
          className="space-y-3.5 rounded-xl border border-slate-800 bg-[#0B0F19]/80 p-4 lg:col-span-5"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              {editingId ? 'Editar objetivo' : 'Nuevo objetivo'}
            </h4>
            {editingId && (
              <button
                type="button"
                onClick={handleCancelEdit}
                className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
                Cancelar
              </button>
            )}
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">
              Título
            </label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="Ej. Superar 50 km este mes"
              className="w-full rounded-lg border border-slate-700/80 bg-[#131A2A] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">
                Métrica
              </label>
              <select
                value={form.metric}
                onChange={(e) => handleMetricChange(e.target.value)}
                className="w-full rounded-lg border border-slate-700/80 bg-[#131A2A] px-3 py-2 text-sm text-white focus:border-[#10B981] focus:outline-none"
              >
                {METRIC_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">
                Periodo
              </label>
              <select
                value={form.period}
                onChange={(e) => setForm((f) => ({ ...f, period: e.target.value }))}
                className="w-full rounded-lg border border-slate-700/80 bg-[#131A2A] px-3 py-2 text-sm text-white focus:border-[#10B981] focus:outline-none"
              >
                {PERIOD_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">
                Valor objetivo
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={form.target_value}
                onChange={(e) =>
                  setForm((f) => ({ ...f, target_value: e.target.value }))
                }
                placeholder="45"
                className="w-full rounded-lg border border-slate-700/80 bg-[#131A2A] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#10B981] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">
                Unidad
              </label>
              <input
                type="text"
                value={form.unit}
                onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}
                placeholder="km"
                className="w-full rounded-lg border border-slate-700/80 bg-[#131A2A] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#10B981] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">
              Fecha límite (opcional)
            </label>
            <input
              type="date"
              value={form.deadline}
              onChange={(e) => setForm((f) => ({ ...f, deadline: e.target.value }))}
              className="w-full rounded-lg border border-slate-700/80 bg-[#131A2A] px-3 py-2 text-sm text-white focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#10B981] px-4 py-2.5 text-xs font-semibold text-[#062118] transition hover:bg-[#34D399] disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Guardando...
              </>
            ) : editingId ? (
              <>
                <CheckCircle2 className="h-4 w-4" />
                Guardar cambios
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                Crear objetivo
              </>
            )}
          </button>
        </form>

        {/* Lista de objetivos */}
        <div className="space-y-3 lg:col-span-7">
          {loading ? (
            <div className="flex h-40 items-center justify-center rounded-xl border border-slate-800 bg-[#0B0F19]/50 text-xs text-slate-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#10B981]" />
              Cargando objetivos...
            </div>
          ) : visibleGoals.length === 0 ? (
            <div className="flex h-40 flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-[#0B0F19]/40 px-4 text-center">
              <Target className="mb-2 h-6 w-6 text-slate-600" />
              <p className="text-sm font-medium text-slate-300">
                No hay objetivos activos
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Crea tu primer objetivo desde el formulario para hacer seguimiento automático.
              </p>
            </div>
          ) : (
            visibleGoals.map((item) => {
              const { raw, norm } = item;
              const isEditingThis = editingId === norm.id;
              const isToggling = togglingId === norm.id;
              const periodLabel =
                PERIOD_OPTIONS.find((p) => p.value === norm.period)?.label ||
                norm.period;

              return (
                <div
                  key={norm.id}
                  className={`rounded-xl border p-4 transition-all ${
                    !norm.isActive
                      ? 'border-slate-800/60 bg-[#0B0F19]/40 opacity-65'
                      : isEditingThis
                      ? 'border-[#10B981]/60 bg-[#0B0F19]/90'
                      : 'border-slate-800 bg-[#0B0F19]/70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="truncate text-sm font-semibold text-white">
                          {norm.title}
                        </h4>
                        <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                          {periodLabel}
                        </span>
                        {!norm.isActive && (
                          <span className="rounded-md bg-slate-800/90 px-2 py-0.5 text-[10px] font-medium text-slate-400">
                            Desactivado
                          </span>
                        )}
                        {norm.isActive && norm.completed && (
                          <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                            Completado
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                        <span>
                          <strong className="text-white">{norm.currentValue}</strong> /{' '}
                          {norm.targetValue} {norm.unit}
                        </span>
                        {norm.deadline && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                            <Calendar className="h-3 w-3" />
                            {String(norm.deadline).slice(0, 10)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(item)}
                        title="Editar objetivo"
                        className="rounded-lg border border-slate-800 bg-[#131A2A] p-2 text-slate-400 transition hover:border-slate-700 hover:text-white"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggle(raw)}
                        disabled={isToggling}
                        title={
                          norm.isActive
                            ? 'Desactivar objetivo'
                            : 'Reactivar objetivo'
                        }
                        className={`rounded-lg border p-2 transition disabled:opacity-50 ${
                          norm.isActive
                            ? 'border-slate-800 bg-[#131A2A] text-slate-400 hover:border-rose-500/40 hover:text-rose-400'
                            : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
                        }`}
                      >
                        {isToggling ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : norm.isActive ? (
                          <Power className="h-3.5 w-3.5" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-3">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          norm.completed ? 'bg-[#10B981]' : 'bg-[#F59E0B]'
                        }`}
                        style={{ width: `${norm.percent}%` }}
                      />
                    </div>
                    <span className="w-10 text-right text-xs font-semibold text-slate-300 tabular-nums">
                      {norm.percent}%
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
