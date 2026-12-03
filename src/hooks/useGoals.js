import { useState, useEffect, useCallback } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { MOCK_GOALS } from '../data/mockGoals';
import { getSessionShotSpeedKmh, getSessionWorkload } from '../utils/metrics';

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
    default:
      return 0;
  }
}

function isGoalActive(row) {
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

  return {
    id: row.id,
    title: row.title || row.name || 'Objetivo sin título',
    description: row.description || null,
    metric: row.metric || row.metric_type || null,
    unit: row.unit || '',
    targetValue,
    currentValue,
    percent: pct,
    completed: Boolean(row.completed) || (targetValue > 0 && currentValue >= targetValue),
    deadline: row.deadline || row.due_date || row.target_date || row.end_date || null,
    status: row.status || 'active',
  };
}

export function useGoals(dataMode = 'supabase') {
  const [goals, setGoals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchGoals = useCallback(async () => {
    setLoading(true);
    setError(null);

    if (dataMode === 'supabase' && isSupabaseConfigured && supabase) {
      try {
        const { data, error: sbError } = await supabase
          .from('goals')
          .select('*')
          .order('created_at', { ascending: false });

        if (sbError) {
          // Si falla el order por created_at (columna inexistente), reintenta sin order
          if (sbError.message && sbError.message.toLowerCase().includes('created_at')) {
            const { data: fallbackData, error: fallbackError } = await supabase
              .from('goals')
              .select('*');
            if (fallbackError) throw fallbackError;
            setGoals((fallbackData || []).filter(isGoalActive));
            setLoading(false);
            return;
          }
          throw sbError;
        }

        setGoals((data || []).filter(isGoalActive));
        setLoading(false);
        return;
      } catch (err) {
        setError(
          err?.message || 'No se pudieron cargar los objetivos desde Supabase.'
        );
        setGoals([]);
        setLoading(false);
        return;
      }
    }

    // Modo demo local
    try {
      const saved = localStorage.getItem(LOCAL_GOALS_KEY);
      if (saved) {
        setGoals(JSON.parse(saved).filter(isGoalActive));
      } else {
        localStorage.setItem(LOCAL_GOALS_KEY, JSON.stringify(MOCK_GOALS));
        setGoals(MOCK_GOALS.filter(isGoalActive));
      }
    } catch {
      setGoals(MOCK_GOALS.filter(isGoalActive));
    } finally {
      setLoading(false);
    }
  }, [dataMode]);

  useEffect(() => {
    fetchGoals();
  }, [fetchGoals]);

  return {
    goals,
    loading,
    error,
    refreshGoals: fetchGoals,
  };
}
