import React, { useState, useCallback } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Dashboard } from './pages/Dashboard';
import { Sessions } from './pages/Sessions';
import { Progress } from './pages/Progress';
import { Settings } from './pages/Settings';
import { FootbarCallback } from './pages/FootbarCallback';
import { useSessions } from './hooks/useSessions';
import { supabase, isSupabaseConfigured } from './lib/supabase';
import {
  extractFunctionErrorMessage,
  saveFootbarStatus,
} from './lib/footbar';

export default function App() {
  const {
    sessions,
    loading,
    error,
    source,
    dataMode,
    setDataMode,
    metricsMode,
    setMetricsMode,
    addSession,
    updateSession,
    analyzeSession,
    refreshSessions,
    resetDemoData,
  } = useSessions();

  const [syncingFootbar, setSyncingFootbar] = useState(false);
  const [syncNotice, setSyncNotice] = useState(null);

  const handleSyncFootbar = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) {
      setSyncNotice({
        type: 'error',
        title: 'Supabase no configurado',
        message:
          'Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en tu archivo .env para sincronizar con Footbar.',
      });
      return;
    }

    setSyncingFootbar(true);
    setSyncNotice(null);

    const previousCount = sessions.length;

    try {
      const { data, error: fnError } = await supabase.functions.invoke('footbar-sync', {
        method: 'POST',
      });

      if (fnError || !data?.ok) {
        const message = await extractFunctionErrorMessage(
          fnError,
          data,
          'No se pudieron sincronizar las sesiones desde Footbar.'
        );
        const requiresReauth =
          Boolean(data?.requires_reauth) || fnError?.context?.status === 401;

        if (requiresReauth) {
          saveFootbarStatus({ connected: false });
        }

        setSyncNotice({
          type: 'error',
          title: 'Error de sincronización',
          message,
          requiresReauth,
        });
        return;
      }

      saveFootbarStatus({
        connected: true,
        lastSyncedAt: new Date().toISOString(),
      });

      let updatedCount = previousCount;
      if (typeof refreshSessions === 'function') {
        const refreshed = await refreshSessions('supabase');
        if (Array.isArray(refreshed)) {
          updatedCount = refreshed.length;
        }
      }
      window.dispatchEvent(new CustomEvent('nicostats-footbar-synced'));

      const syncedTotal = Number(data.synced ?? 0);
      const explicitImported =
        data.imported ?? data.new_sessions ?? data.inserted ?? null;
      const newSessionsCount =
        explicitImported != null
          ? Math.max(0, Number(explicitImported))
          : Math.max(0, updatedCount - previousCount);

      let summaryMessage;
      if (newSessionsCount > 0) {
        summaryMessage = `Se ${
          newSessionsCount === 1
            ? 'importó 1 sesión nueva'
            : `importaron ${newSessionsCount} sesiones nuevas`
        } desde Footbar${
          syncedTotal > newSessionsCount
            ? ` (${syncedTotal} sincronizadas en total).`
            : '.'
        }`;
      } else if (syncedTotal > 0) {
        summaryMessage = `Sin sesiones nuevas. Se actualizaron ${syncedTotal} ${
          syncedTotal === 1 ? 'sesión existente' : 'sesiones existentes'
        } desde Footbar.`;
      } else {
        summaryMessage =
          data.message || 'No se encontraron sesiones nuevas en Footbar.';
      }

      setSyncNotice({
        type: 'success',
        title: 'Sincronización con Footbar completada',
        message: summaryMessage,
      });
    } catch (err) {
      setSyncNotice({
        type: 'error',
        title: 'Error inesperado',
        message:
          err instanceof Error
            ? err.message
            : 'Error inesperado al invocar footbar-sync.',
      });
    } finally {
      setSyncingFootbar(false);
    }
  }, [sessions.length, refreshSessions]);

  return (
    <BrowserRouter>
      <Layout
        dataSource={source}
        syncingFootbar={syncingFootbar}
        onSyncFootbar={handleSyncFootbar}
        syncNotice={syncNotice}
        onDismissSyncNotice={() => setSyncNotice(null)}
      >
        {error && (
          <div className="mb-4 rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-4 py-3 text-xs text-[#F59E0B]">
            {error}
          </div>
        )}
        <Routes>
          <Route
            path="/"
            element={
              <Dashboard
                sessions={sessions}
                loading={loading}
                dataMode={dataMode}
                metricsMode={metricsMode}
                onChangeMetricsMode={setMetricsMode}
                onAnalyzeSession={analyzeSession}
                onRefreshSessions={refreshSessions}
                syncingFootbar={syncingFootbar}
                onSyncFootbar={handleSyncFootbar}
              />
            }
          />
          <Route
            path="/sesiones"
            element={
              <Sessions
                sessions={sessions}
                metricsMode={metricsMode}
                onChangeMetricsMode={setMetricsMode}
                onAddSession={addSession}
                onUpdateSession={updateSession}
                onAnalyzeSession={analyzeSession}
              />
            }
          />
          <Route
            path="/progreso"
            element={
              <Progress
                sessions={sessions}
                dataMode={dataMode}
                metricsMode={metricsMode}
                onChangeMetricsMode={setMetricsMode}
                onAnalyzeSession={analyzeSession}
              />
            }
          />
          <Route
            path="/ajustes"
            element={
              <Settings
                dataSource={source}
                dataMode={dataMode}
                onChangeDataMode={setDataMode}
                onResetDemoData={resetDemoData}
                onRefresh={refreshSessions}
              />
            }
          />
          <Route
            path="/auth/footbar/callback"
            element={<FootbarCallback />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  );
}
