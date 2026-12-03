import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { MOCK_GOALS } from '../data/mockGoals';
import {
  getSessionIntensityMPerMin,
  getSessionShotSpeedKmh,
  getSessionWorkload,
} from '../utils/metrics';

const LOCAL_GOALS_KEY = 'footbar_goals_v1';

function toFiniteNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

/**
 * Calcula el progreso actual de un objetivo a partir de `sessions` cuando
 * la fila de `goals` no trae `current_value` explícito pero sí indica una métrica.
 */
export function computeGoalCurrentFromSessions(goal, sessions = []) {
  const metric = String(
    goal.metric || goal.metric_type || goal.type || goal.category || ''
  )
    .trim()
    .toLowerCase();

  if (!metric || !sessions.length) return 0;

  const period = String(goal.period || goal.timeframe || 'monthly')
    .trim()
    .toLowerCase();

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();

  const scopedSessions = sessions.filter((s) => {
    if (period === 'all_time' || period === 'all' || period === 'season' || period === 'total') {
      return true;
    }
    const rawDate = s.date || s.played_at || s.created_at;
    if (!rawDate) return false;

    const dateStr = String(rawDate).slice(0, 10);
    const parts = dateStr.split('-').map(Number);
    let sessionDate;
    if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
      sessionDate = new Date(parts[0], parts[1] - 1, parts[2]);
    } else {
      sessionDate = new Date(rawDate);
    }
    if (Number.isNaN(sessionDate.getTime())) return false;

    if (period === 'weekly' || period === 'week' || period === '7d') {
      const diffDays = (now.getTime() - sessionDate.getTime()) / (1000 * 60 * 60 * 24);
      return diffDays >= 0 && diffDays < 7;
    }

    // Por defecto: mensual
    return (
      sessionDate.getFullYear() === currentYear &&
      sessionDate.getMonth() === currentMonth
    );
  });

  switch (metric) {
    case 'distance':
    case 'distance_km':
    case 'km':
      return (
        Math.round(
          scopedSessions.reduce((acc, s) => acc + toFiniteNumber(s.distance_km), 0) * 100
        ) / 100
      );
    case 'sessions':
    case 'sessions_count':
    case 'matches':
      return scopedSessions.length;
    case 'sprints':
    case 'sprint_count':
      return Math.round(
        scopedSessions.reduce((acc, s) => acc + toFiniteNumber(s.sprints), 0)
      );
    case 'max_speed':
    case 'max_speed_kmh':
    case 'sprint_speed':
    case 'sprint_speed_kmh':
      return (
        Math.round(
          scopedSessions.reduce(
            (max, s) => Math.max(max, toFiniteNumber(s.max_speed_kmh)),
            0
          ) * 10
        ) / 10
      );
    case 'shot_speed':
    case 'shot_speed_kmh':
    case 'max_shot_speed_kmh':
      return (
        Math.round(
          scopedSessions.reduce(
            (max, s) => Math.max(max, getSessionShotSpeedKmh(s)),
            0
          ) * 10
        ) / 10
      );
    case 'workload':
    case 'workload_score':
      return (
        Math.round(
          scopedSessions.reduce((acc, s) => acc + getSessionWorkload(s), 0) * 10
        ) / 10
      );
    case 'goals':
      return Math.round(
        scopedSessions.reduce((acc, s) => acc + toFiniteNumber(s.goals), 0)
      );
    case 'assists':
      return Math.round(
        scopedSessions.reduce((acc, s) => acc + toFiniteNumber(s.assists), 0)
      );
    case 'passes':
      return Math.round(
        scopedSessions.reduce((acc, s) => acc + toFiniteNumber(s.passes), 0)
      );
    case 'shots':
      return Math.round(
        scopedSessions.reduce((acc, s) => acc + toFiniteNumber(s.shots), 0)
      );
    case 'high_intensity_km':
    case 'high_intensity':
      return (
        Math.round(
          scopedSessions.reduce((acc, s) => acc + toFiniteNumber(s.high_intensity_km), 0) * 100
        ) / 100
      );
    case 'intensity_m_min':
    case 'intensity':
      return scopedSessions.length
        ? Math.round(
            (scopedSessions.reduce((acc, s) => acc + getSessionIntensityMPerMin(s), 0) /
              scopedSessions.length) *
              10
          ) / 10
        : 0;
    default:
      return 0;
  }
}

export function isGoalActive(row) {
  if (!row) return false;
  if (row.is_active === false || row.active === false) return false;
  if (typeof row.status === 'string') {
    const normalized = row.status.trim().toLowerCase();
    if (normalized === 'archived' || normalized === 'cancelled' || normalized === 'inactive') {
      return false;
    }
  }
  return true;
}

export function normalizeGoal(row, sessions = []) {
  const targetValue = Math.max(
    0,
    toFiniteNumber(row.target_value ?? row.target ?? row.goal_value, 0)
  );

  const hasExplicitCurrent =
    row.current_value != null || row.current != null || row.progress != null;

  const currentValue = hasExplicitCurrent
    ? Math.max(
        0,
        toFiniteNumber(row.current_value ?? row.current ?? row.progress, 0)
      )
    : computeGoalCurrentFromSessions(row, sessions);

  const pct =
    targetValue > 0 ? Math.min(100, Math.round((currentValue / targetValue) * 100)) : 0;

  const active = isGoalActive(row);

  return {
    id: row.id,
    title: row.title || row.name || 'Objetivo sin título',
    description: row.description || null,
    metric: row.metric || row.metric_type || 'distance_km',
    period: row.period || row.timeframe || 'monthly',
    unit: row.unit || '',
    targetValue,
    currentValue,
    hasExplicitCurrent,
    percent: pct,
    completed: Boolean(row.completed) || (targetValue > 0 && currentValue >= targetValue),
    deadline: row.deadline || row.due_date || row.target_date || row.end_date || null,
    status: row.status || (active ? 'active' : 'inactive'),
    isActive: active,
  };
}

function readLocalGoals() {
  try {
    const saved = localStorage.getItem(LOCAL_GOALS_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed;
    }
    localStorage.setItem(LOCAL_GOALS_KEY, JSON.stringify(MOCK_GOALS));
    return MOCK_GOALS;
  } catch {
    return MOCK_GOALS;
  }
}

function writeLocalGoals(list) {
  try {
    localStorage.setItem(LOCAL_GOALS_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

function extractMissingColumn(errorMessage = '') {
  const msg = String(errorMessage);
  const patterns = [
    /Could not find the '([^']+)' column/i,
    /column "([^"]+)" of relation/i,
    /column goals\.([a-zA-Z0-9_]+) does not exist/i,
  ];
  for (const re of patterns) {
    const m = msg.match(re);
    if (m && m[1]) return m[1];
  }
  return null;
}

export function useGoals(dataMode = 'supabase') {
  const [allGoals, setAllGoals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const useSupabaseMode =
    dataMode === 'supabase' && isSupabaseConfigured && Boolean(supabase);

  const fetchGoals = useCallback(async () => {
    setLoading(true);
    setError(null);

    if (useSupabaseMode) {
      try {
        const { data, error: sbError } = await supabase
          .from('goals')
          .select('*')
          .order('created_at', { ascending: false });

        if (sbError) {
          if (sbError.message && sbError.message.toLowerCase().includes('created_at')) {
            const { data: fallbackData, error: fallbackError } = await supabase
              .from('goals')
              .select('*');
            if (fallbackError) throw fallbackError;
            setAllGoals(fallbackData || []);
            setLoading(false);
            return;
          }
          throw sbError;
        }

        setAllGoals(data || []);
        setLoading(false);
        return;
      } catch (err) {
        setError(
          err?.message || 'No se pudieron cargar los objetivos desde Supabase.'
        );
        setAllGoals([]);
        setLoading(false);
        return;
      }
    }

    // Modo demo local
    setAllGoals(readLocalGoals());
    setLoading(false);
  }, [useSupabaseMode]);

  useEffect(() => {
    fetchGoals();
  }, [fetchGoals]);

  const createGoal = useCallback(
    async (goalInput) => {
      const basePayload = {
        title: String(goalInput.title || '').trim(),
        description: goalInput.description ? String(goalInput.description).trim() : null,
        metric: goalInput.metric || 'distance_km',
        period: goalInput.period || 'monthly',
        target_value: Math.max(0, toFiniteNumber(goalInput.target_value, 0)),
        current_value:
          goalInput.current_value === '' || goalInput.current_value == null
            ? null
            : Math.max(0, toFiniteNumber(goalInput.current_value, 0)),
        unit: goalInput.unit || '',
        deadline: goalInput.deadline || null,
        status: 'active',
        is_active: true,
      };

      if (useSupabaseMode) {
        const payload = { ...basePayload };
        let lastError = null;

        for (let attempt = 0; attempt < 6; attempt++) {
          const { data, error: insertError } = await supabase
            .from('goals')
            .insert([payload])
            .select()
            .single();

          if (!insertError) {
            setAllGoals((prev) => [data, ...prev]);
            return data;
          }

          lastError = insertError;
          const missingCol = extractMissingColumn(insertError.message);
          if (missingCol && Object.prototype.hasOwnProperty.call(payload, missingCol)) {
            delete payload[missingCol];
            continue;
          }
          throw insertError;
        }
        throw lastError;
      }

      const localRow = {
        ...basePayload,
        id: `goal-${Date.now()}`,
        created_at: new Date().toISOString(),
      };
      setAllGoals((prev) => {
        const next = [localRow, ...prev];
        writeLocalGoals(next);
        return next;
      });
      return localRow;
    },
    [useSupabaseMode]
  );

  const updateGoal = useCallback(
    async (goalId, updates) => {
      const cleanUpdates = {};
      if (updates.title !== undefined) cleanUpdates.title = String(updates.title).trim();
      if (updates.description !== undefined) {
        cleanUpdates.description = updates.description
          ? String(updates.description).trim()
          : null;
      }
      if (updates.metric !== undefined) cleanUpdates.metric = updates.metric;
      if (updates.period !== undefined) cleanUpdates.period = updates.period;
      if (updates.target_value !== undefined) {
        cleanUpdates.target_value = Math.max(0, toFiniteNumber(updates.target_value, 0));
      }
      if (updates.current_value !== undefined) {
        cleanUpdates.current_value =
          updates.current_value === '' || updates.current_value == null
            ? null
            : Math.max(0, toFiniteNumber(updates.current_value, 0));
      }
      if (updates.unit !== undefined) cleanUpdates.unit = updates.unit || '';
      if (updates.deadline !== undefined) cleanUpdates.deadline = updates.deadline || null;
      if (updates.status !== undefined) cleanUpdates.status = updates.status;
      if (updates.is_active !== undefined) cleanUpdates.is_active = Boolean(updates.is_active);

      if (useSupabaseMode) {
        const payload = { ...cleanUpdates };
        let lastError = null;

        for (let attempt = 0; attempt < 6; attempt++) {
          const { data, error: updateError } = await supabase
            .from('goals')
            .update(payload)
            .eq('id', goalId)
            .select()
            .single();

          if (!updateError) {
            setAllGoals((prev) =>
              prev.map((item) => (item.id === goalId ? data : item))
            );
            return data;
          }

          lastError = updateError;
          const missingCol = extractMissingColumn(updateError.message);
          if (missingCol && Object.prototype.hasOwnProperty.call(payload, missingCol)) {
            delete payload[missingCol];
            if (Object.keys(payload).length === 0) break;
            continue;
          }
          throw updateError;
        }
        throw lastError;
      }

      let updatedRow = null;
      setAllGoals((prev) => {
        const next = prev.map((item) => {
          if (item.id !== goalId) return item;
          updatedRow = { ...item, ...cleanUpdates };
          return updatedRow;
        });
        writeLocalGoals(next);
        return next;
      });
      return updatedRow;
    },
    [useSupabaseMode]
  );

  const toggleGoalActive = useCallback(
    async (goalRow) => {
      const nextActive = !isGoalActive(goalRow);
      return updateGoal(goalRow.id, {
        is_active: nextActive,
        status: nextActive ? 'active' : 'inactive',
      });
    },
    [updateGoal]
  );

  const goals = useMemo(() => allGoals.filter(isGoalActive), [allGoals]);

  return {
    goals,
    allGoals,
    loading,
    error,
    refreshGoals: fetchGoals,
    createGoal,
    updateGoal,
    toggleGoalActive,
  };
}
