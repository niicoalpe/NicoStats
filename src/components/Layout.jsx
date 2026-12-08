import React from 'react';
import { NavLink, Link } from 'react-router-dom';
import {
  LayoutDashboard,
  CalendarDays,
  TrendingUp,
  Settings,
  Database,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  X,
} from 'lucide-react';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/sesiones', label: 'Sesiones', icon: CalendarDays },
  { to: '/progreso', label: 'Progreso', icon: TrendingUp },
  { to: '/ajustes', label: 'Ajustes', icon: Settings },
];

export function Layout({
  children,
  dataSource,
  syncingFootbar = false,
  onSyncFootbar,
  syncNotice = null,
  onDismissSyncNotice,
}) {
  return (
    <div className="min-h-screen overflow-x-hidden bg-[#0B0F19] text-slate-100 md:flex">
      {/* Sidebar en escritorio */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-slate-800/80 bg-[#131A2A]/95">
        <div className="flex items-center gap-3 px-6 py-5 border-b border-slate-800/80">
          <img
            src="/logo.png"
            alt="NicoStats — Footbar Personal Analytics"
            className="h-10 w-10 shrink-0 rounded-xl object-cover"
          />
          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold tracking-tight text-white">
              Footbar
            </h1>
            <p className="truncate text-[11px] font-medium text-[#10B981]">
              Personal Analytics
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1.5 px-3 py-5">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30 shadow-sm'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200 border border-transparent'
                }`
              }
            >
              <Icon className="h-4.5 w-4.5" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-800/80">
          <div className="flex items-center gap-2.5 rounded-xl bg-[#0B0F19]/80 px-3 py-2.5 border border-slate-800/80">
            <Database
              className={`h-4 w-4 ${
                dataSource === 'supabase' ? 'text-[#10B981]' : 'text-[#F59E0B]'
              }`}
            />
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-200 truncate">
                {dataSource === 'supabase' ? 'Supabase Conectado' : 'Modo Demo Local'}
              </p>
              <p className="text-[11px] text-slate-500">PWA v1.0</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Cabecera móvil compacta */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0B0F19]/85 px-3.5 py-2.5 backdrop-blur-xl md:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          <img
            src="/logo.png"
            alt="NicoStats — Footbar Personal Analytics"
            className="h-9 w-9 shrink-0 rounded-xl object-cover"
          />
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-bold tracking-tight text-white">
              Footbar
            </p>
            <p className="truncate text-[10px] font-medium text-[#10B981]">
              Personal Analytics
            </p>
          </div>
        </div>

        {typeof onSyncFootbar === 'function' && (
          <button
            type="button"
            onClick={onSyncFootbar}
            disabled={syncingFootbar}
            className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#10B981] px-3 py-1.5 text-xs font-semibold text-[#0B0F19] shadow-md shadow-[#10B981]/15 transition active:scale-[0.98] hover:bg-[#10B981]/90 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 shrink-0 ${syncingFootbar ? 'animate-spin' : ''}`}
            />
            <span>{syncingFootbar ? 'Sincronizando...' : 'Sincronizar'}</span>
          </button>
        )}
      </header>

      {/* Contenido principal */}
      <main className="min-w-0 flex-1 md:pl-64">
        <div className="mx-auto max-w-6xl px-3.5 py-4 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] sm:px-4 sm:py-5 md:px-8 md:py-8 md:pb-10">
          {syncNotice && (
            <div
              role="status"
              className={`mb-4 flex items-start justify-between gap-3 rounded-2xl border px-3.5 py-3 text-xs sm:px-4 sm:py-3.5 ${
                syncNotice.type === 'success'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                  : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
              }`}
            >
              <div className="flex min-w-0 items-start gap-2.5">
                {syncNotice.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                )}
                <div className="min-w-0 space-y-0.5">
                  <p className="font-semibold text-white">{syncNotice.title}</p>
                  <p className="break-words">{syncNotice.message}</p>
                  {syncNotice.requiresReauth && (
                    <Link
                      to="/ajustes"
                      className="mt-1 inline-flex items-center font-semibold text-amber-300 underline underline-offset-2 hover:text-amber-200"
                    >
                      Ir a Ajustes para reconectar Footbar →
                    </Link>
                  )}
                </div>
              </div>
              {typeof onDismissSyncNotice === 'function' && (
                <button
                  type="button"
                  onClick={onDismissSyncNotice}
                  aria-label="Cerrar notificación"
                  className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800/70 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          )}

          {children}
        </div>
      </main>

      {/* Barra de navegación inferior fija estilo PWA nativa */}
      <nav
        aria-label="Navegación principal"
        className="fixed bottom-0 inset-x-0 z-40 border-t border-slate-800/80 bg-[#0B0F19]/85 backdrop-blur-xl pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="grid grid-cols-4 px-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex min-h-[56px] flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition-colors ${
                  isActive ? 'text-[#10B981]' : 'text-slate-400 hover:text-slate-200'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <div
                    className={`flex items-center justify-center rounded-full px-3.5 py-1 transition-colors ${
                      isActive ? 'bg-[#10B981]/15' : ''
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="leading-none">{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
