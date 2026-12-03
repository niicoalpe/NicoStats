import { useState, useEffect, useCallback } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { extractFunctionErrorMessage } from '../lib/footbar';
import { MOCK_SESSIONS } from '../data/mockSessions';
import { calculateWorkloadScore } from '../utils/metrics';

const LOCAL_STORAGE_KEY = 'footbar_sessions_v1';
const DATA_MODE_STORAGE_KEY = 'nicostats_data_mode_v1';
const METRICS_MODE_STORAGE_KEY = 'nicostats_metrics_mode_v1';

function getInitialMetricsMode() {
  try {
    const saved = localStorage.getItem(METRICS_MODE_STORAGE_KEY);
    if (saved === 'real') return 'real';
    if (saved === 'total' || saved === 'sensor') return 'total';
  } catch {
    // ignore storage errors
  }
  return 'real';
}

function getInitialMode() {
  if (!isSupabaseConfigured) return 'local';
  try {
    const saved = localStorage.getItem(DATA_MODE_STORAGE_KEY);
    if (saved === 'local' || saved === 'supabase') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'supabase';
}

export function useSessions() {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [mode, setModeState] = useState(getInitialMode);
  const [source, setSource] = useState(getInitialMode);
  const [metricsMode, setMetricsModeState] = useState(getInitialMetricsMode);

  const setMetricsMode = useCallback((nextMetricsMode) => {
    const resolved =
      nextMetricsMode === 'total' || nextMetricsMode === 'sensor'
        ? 'total'
        : 'real';
    try {
      localStorage.setItem(METRICS_MODE_STORAGE_KEY, resolved);
    } catch {
      // ignore storage errors
    }
    setMetricsModeState(resolved);
  }, []);

  const setDataMode = useCallback((nextMode) => {
    const resolvedMode =
      nextMode === 'supabase' && isSupabaseConfigured ? 'supabase' : 'local';
    try {
      localStorage.setItem(DATA_MODE_STORAGE_KEY, resolvedMode);
    } catch {
      // ignore storage errors
    }
    setModeState(resolvedMode);
  }, []);

  const fetchSessions = useCallback(
    async (overrideMode) => {
      const targetMode = overrideMode || mode;
      setLoading(true);
      setError(null);

      if (targetMode === 'supabase' && isSupabaseConfigured && supabase) {
        try {
          const { data, error: sbError } = await supabase
            .from('sessions')
            .select('*')
            .order('date', { ascending: false });

          if (sbError) throw sbError;

          const normalized = (data || []).map((item) => ({
            ...item,
            workload_score:
              item.workload_score != null
                ? Number(item.workload_score)
                : calculateWorkloadScore(item),
          }));

          setSessions(normalized);
          setSource('supabase');
          setLoading(false);
          return normalized;
        } catch (err) {
          setError(
            err.message ||
              'Error al conectar con Supabase. Mostrando datos locales.'
          );
        }
      }

      try {
        const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (saved) {
          setSessions(JSON.parse(saved));
        } else {
          localStorage.setItem(
            LOCAL_STORAGE_KEY,
            JSON.stringify(MOCK_SESSIONS)
          );
          setSessions(MOCK_SESSIONS);
        }
        setSource('local');
      } catch {
        setSessions(MOCK_SESSIONS);
        setSource('local');
      } finally {
        setLoading(false);
      }
    },
    [mode]
  );

  useEffect(() => {
    fetchSessions(mode);
  }, [fetchSessions, mode]);

  const addSession = useCallback(
    async (newSessionInput) => {
      const enriched = {
        ...newSessionInput,
        workload_score: calculateWorkloadScore(newSessionInput),
      };

      if (isSupabaseConfigured && supabase && source === 'supabase') {
        const { data, error: insertError } = await supabase
          .from('sessions')
          .insert([enriched])
          .select()
          .single();

        if (insertError) throw insertError;
        setSessions((prev) => [data, ...prev]);
        return data;
      }

      const localItem = {
        ...enriched,
        id: `local-${Date.now()}`,
      };

      setSessions((prev) => {
        const updated = [localItem, ...prev].sort((a, b) =>
          String(b.date).localeCompare(String(a.date))
        );
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));
        return updated;
      });

      return localItem;
    },
    [source]
  );

  const updateSession = useCallback(
    async (sessionId, updates) => {
      const existing = sessions.find((s) => s.id === sessionId);
      const merged = { ...(existing || {}), ...updates };
      const payload = {
        ...updates,
        workload_score: calculateWorkloadScore(merged),
      };

      if (isSupabaseConfigured && supabase && source === 'supabase') {
        const { data, error: updateError } = await supabase
          .from('sessions')
          .update(payload)
          .eq('id', sessionId)
          .select()
          .single();

        if (updateError) throw updateError;

        const normalized = {
          ...data,
          workload_score:
            data.workload_score != null
              ? Number(data.workload_score)
              : calculateWorkloadScore(data),
        };

        setSessions((prev) =>
          prev.map((item) => (item.id === sessionId ? normalized : item))
        );
        return normalized;
      }

      let updatedItem = null;
      setSessions((prev) => {
        const nextList = prev.map((item) => {
          if (item.id !== sessionId) return item;
          updatedItem = { ...item, ...payload };
          return updatedItem;
        });
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(nextList));
        return nextList;
      });

      return updatedItem;
    },
    [sessions, source]
  );

  const analyzeSession = useCallback(
    async (sessionId) => {
      if (!sessionId) {
        throw new Error('ID de sesión no válido para analizar.');
      }
      if (!isSupabaseConfigured || !supabase || source !== 'supabase') {
        throw new Error(
          'El análisis con IA requiere estar conectado a Supabase con sesiones sincronizadas.'
        );
      }

      const { data, error: fnError } = await supabase.functions.invoke(
        'analyze-session',
        {
          method: 'POST',
          body: { sessionId },
        }
      );

      if (fnError || !data?.ok || !data?.ai_analysis) {
        const message = await extractFunctionErrorMessage(
          fnError,
          data,
          'No se pudo completar el análisis IA de la sesión.'
        );
        throw new Error(message);
      }

      const nextAnalysis = data.ai_analysis;
      setSessions((prev) =>
        prev.map((item) =>
          item.id === sessionId ? { ...item, ai_analysis: nextAnalysis } : item
        )
      );

      return nextAnalysis;
    },
    [source]
  );

  const resetDemoData = useCallback(() => {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(MOCK_SESSIONS));
    if (source === 'local') {
      setSessions(MOCK_SESSIONS);
    }
  }, [source]);

  return {
    sessions,
    loading,
    error,
    source,
    dataMode: mode,
    setDataMode,
    metricsMode,
    setMetricsMode,
    addSession,
    updateSession,
    analyzeSession,
    refreshSessions: fetchSessions,
    resetDemoData,
  };
}
