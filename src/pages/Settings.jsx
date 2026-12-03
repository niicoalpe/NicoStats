import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Database,
  Smartphone,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Download,
  RefreshCw,
  Link2,
  Activity,
  FlaskConical,
  Cloud,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  buildFootbarAuthorizeUrl,
  getFootbarClientId,
  getFootbarRedirectUri,
  loadFootbarStatus,
  saveFootbarStatus,
  extractFunctionErrorMessage,
} from '../lib/footbar';

function formatTimestamp(isoString) {
  if (!isoString) return null;
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString('es-ES', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function Settings({
  dataSource,
  dataMode,
  onChangeDataMode,
  onResetDemoData,
  onRefresh,
}) {
  const location = useLocation();
  const navigate = useNavigate();

  const [installPrompt, setInstallPrompt] = useState(null);
  const [installed, setInstalled] = useState(false);

  const [footbarStatus, setFootbarStatus] = useState(() => loadFootbarStatus());
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const hasFootbarClientId = Boolean(getFootbarClientId());
  const redirectUri = getFootbarRedirectUri();

  // Recoge alertas enviadas desde /auth/footbar/callback y limpia el location.state
  useEffect(() => {
    const incomingAlert = location.state?.footbarAlert;
    if (incomingAlert) {
      setFeedback(incomingAlert);
      setFootbarStatus(loadFootbarStatus());
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location, navigate]);

  useEffect(() => {
    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };

    const handleAppInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  const handleConnectFootbar = () => {
    setFeedback(null);
    try {
      const authorizeUrl = buildFootbarAuthorizeUrl();
      window.location.href = authorizeUrl;
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'No se pudo iniciar la autorización con Footbar.',
      });
    }
  };

  const handleSyncFootbar = async () => {
    if (!isSupabaseConfigured || !supabase) {
      setFeedback({
        type: 'error',
        message:
          'Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en tu .env antes de sincronizar.',
      });
      return;
    }

    setSyncing(true);
    setFeedback(null);

    try {
      const { data, error } = await supabase.functions.invoke('footbar-sync', {
        method: 'POST',
      });

      if (error || !data?.ok) {
        const message = await extractFunctionErrorMessage(
          error,
          data,
          'No se pudieron sincronizar las sesiones desde Footbar.'
        );

        let requiresReauth = Boolean(data?.requires_reauth);
        if (!requiresReauth && error?.context?.status === 401) {
          requiresReauth = true;
        }
        if (requiresReauth) {
          setFootbarStatus(saveFootbarStatus({ connected: false }));
        }

        setFeedback({ type: 'error', message });
        return;
      }

      const updatedStatus = saveFootbarStatus({
        connected: true,
        lastSyncedAt: new Date().toISOString(),
      });
      setFootbarStatus(updatedStatus);

      // Si estamos en modo Supabase (o al cambiar a datos reales), recargamos las sesiones
      if (dataMode === 'supabase') {
        await onRefresh('supabase');
      } else {
        await onRefresh();
      }

      const syncedCount = Number(data.synced ?? 0);
      setFeedback({
        type: 'success',
        message:
          data.message ||
          `Sincronización completada: ${syncedCount} ${
            syncedCount === 1 ? 'sesión actualizada' : 'sesiones actualizadas'
          }.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Error inesperado al invocar footbar-sync.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const lastSyncedFormatted = formatTimestamp(footbarStatus.lastSyncedAt);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-white">
          Ajustes
        </h2>
        <p className="text-sm text-slate-400">
          Conexión con Footbar Meteor, origen de datos (Supabase / Demo) e
          instalación PWA.
        </p>
      </div>

      {/* Integración Footbar OAuth 2.0 y Sincronización */}
      <div className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`rounded-xl p-2.5 ${
                footbarStatus.connected
                  ? 'bg-[#10B981]/15 text-[#10B981]'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">
                Sensor Footbar
              </h3>
              <p className="text-xs text-slate-400">
                Vincula tu cuenta oficial de Footbar vía OAuth 2.0 y sincroniza
                tus partidos y entrenamientos.
              </p>
            </div>
          </div>

          {footbarStatus.connected ? (
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[#10B981]/15 px-3 py-1 text-xs font-medium text-[#10B981]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Conectado con Footbar
            </span>
          ) : (
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-slate-800 px-3 py-1 text-xs font-medium text-slate-300">
              <AlertTriangle className="h-3.5 w-3.5 text-[#F59E0B]" />
              Sin vincular
            </span>
          )}
        </div>

        {feedback && (
          <div
            role="status"
            className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs ${
              feedback.type === 'success'
                ? 'border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981]'
                : 'border-red-500/40 bg-red-500/10 text-red-300'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleConnectFootbar}
            disabled={syncing || !hasFootbarClientId}
            className="inline-flex items-center gap-2 rounded-xl bg-[#10B981] px-4 py-2.5 text-xs font-semibold text-[#0B0F19] transition hover:bg-[#10B981]/90 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            <Link2 className="h-4 w-4" />
            <span>
              {footbarStatus.connected
                ? 'Reconectar con Footbar'
                : 'Conectar con Footbar'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleSyncFootbar}
            disabled={syncing || !isSupabaseConfigured}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#0B0F19] px-4 py-2.5 text-xs font-semibold text-slate-100 transition hover:border-[#10B981]/60 hover:text-white disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw
              className={`h-4 w-4 ${syncing ? 'animate-spin text-[#10B981]' : ''}`}
            />
            <span>{syncing ? 'Sincronizando...' : 'Sincronizar Datos'}</span>
          </button>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0B0F19] p-3.5 text-xs text-slate-400 space-y-1">
          {lastSyncedFormatted && (
            <p className="text-slate-300">
              Última sincronización:{' '}
              <span className="font-medium text-[#10B981]">
                {lastSyncedFormatted}
              </span>
            </p>
          )}
          {!hasFootbarClientId && (
            <p className="text-[#F59E0B]">
              Define <code className="text-slate-200">VITE_FOOTBAR_CLIENT_ID</code>{' '}
              en tu archivo <code className="text-slate-200">.env</code> para
              activar el botón de conexión.
            </p>
          )}
          <p>
            Callback OAuth configurado:{' '}
            <code className="text-slate-200 break-all">{redirectUri}</code>
          </p>
        </div>
      </div>

      {/* Modo de Datos: Supabase vs Demo */}
      <div className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`rounded-xl p-2.5 ${
                dataSource === 'supabase'
                  ? 'bg-[#10B981]/15 text-[#10B981]'
                  : 'bg-[#F59E0B]/15 text-[#F59E0B]'
              }`}
            >
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">
                Origen de Datos
              </h3>
              <p className="text-xs text-slate-400">
                Origen activo:{' '}
                <span className="font-medium text-slate-200">
                  {dataSource === 'supabase'
                    ? 'Datos Reales (Supabase Cloud)'
                    : 'Modo Demo (Almacenamiento Local)'}
                </span>
              </p>
            </div>
          </div>

          {isSupabaseConfigured ? (
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[#10B981]/15 px-3 py-1 text-xs font-medium text-[#10B981]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Supabase Configurado
            </span>
          ) : (
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[#F59E0B]/15 px-3 py-1 text-xs font-medium text-[#F59E0B]">
              <AlertTriangle className="h-3.5 w-3.5" />
              Pendiente (.env)
            </span>
          )}
        </div>

        {/* Selector rápido de modo */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onChangeDataMode('supabase')}
            disabled={!isSupabaseConfigured}
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
              dataMode === 'supabase'
                ? 'border-[#10B981]/60 bg-[#10B981]/10 text-white'
                : 'border-slate-800 bg-[#0B0F19] text-slate-300 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Cloud
                className={`h-4 w-4 ${
                  dataMode === 'supabase' ? 'text-[#10B981]' : 'text-slate-400'
                }`}
              />
              <div>
                <p className="text-xs font-semibold">Datos Reales (Supabase)</p>
                <p className="text-[11px] text-slate-400">
                  Sesiones sincronizadas y persistidas en la nube
                </p>
              </div>
            </div>
            {dataMode === 'supabase' && (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onChangeDataMode('local')}
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition cursor-pointer ${
              dataMode === 'local'
                ? 'border-[#F59E0B]/60 bg-[#F59E0B]/10 text-white'
                : 'border-slate-800 bg-[#0B0F19] text-slate-300 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <FlaskConical
                className={`h-4 w-4 ${
                  dataMode === 'local' ? 'text-[#F59E0B]' : 'text-slate-400'
                }`}
              />
              <div>
                <p className="text-xs font-semibold">Modo Demo (Pruebas)</p>
                <p className="text-[11px] text-slate-400">
                  Datos de ejemplo guardados solo en este navegador
                </p>
              </div>
            </div>
            {dataMode === 'local' && (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#F59E0B]" />
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onRefresh()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#0B0F19] px-4 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Recargar sesiones</span>
          </button>

          {dataSource === 'local' && (
            <button
              type="button"
              onClick={onResetDemoData}
              className="inline-flex items-center gap-2 rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-4 py-2 text-xs font-semibold text-[#F59E0B] transition hover:bg-[#F59E0B]/20 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Restaurar datos demo</span>
            </button>
          )}
        </div>
      </div>

      {/* Instalación PWA */}
      <div className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#10B981]/15 p-2.5 text-[#10B981]">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-white">
              Aplicación Web Progresiva (PWA)
            </h3>
            <p className="text-xs text-slate-400">
              Instala NicoStats en tu móvil o escritorio.
            </p>
          </div>
        </div>

        {installed ? (
          <p className="text-xs font-medium text-[#10B981]">
            La aplicación ya está instalada en este dispositivo.
          </p>
        ) : installPrompt ? (
          <button
            type="button"
            onClick={handleInstallClick}
            className="inline-flex items-center gap-2 rounded-xl bg-[#10B981] px-4 py-2.5 text-sm font-semibold text-[#0B0F19] transition hover:bg-[#10B981]/90 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>Instalar App</span>
          </button>
        ) : (
          <p className="text-xs text-slate-400">
            En Chrome/Edge o Safari iOS, usa el menú del navegador (&ldquo;Añadir
            a pantalla de inicio&rdquo; / &ldquo;Instalar aplicación&rdquo;).
          </p>
        )}
      </div>
    </div>
  );
}
