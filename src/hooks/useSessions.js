import { useState, useEffect, useCallback } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { MOCK_SESSIONS } from '../data/mockSessions';
import { calculateWorkloadScore } from '../utils/metrics';

const LOCAL_STORAGE_KEY = 'footbar_sessions_v1';
const DATA_MODE_STORAGE_KEY = 'nicostats_data_mode_v1';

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
    addSession,
    refreshSessions: fetchSessions,
    resetDemoData,
  };
}
