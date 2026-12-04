import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Dashboard } from './pages/Dashboard';
import { Sessions } from './pages/Sessions';
import { Progress } from './pages/Progress';
import { Settings } from './pages/Settings';
import { FootbarCallback } from './pages/FootbarCallback';
import { useSessions } from './hooks/useSessions';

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

  return (
    <BrowserRouter>
      <Layout dataSource={source}>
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
