import React, { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  CalendarDays,
  TrendingUp,
  Settings,
  Activity,
  Database,
} from 'lucide-react';

const PROFILE_PHOTO_STORAGE_KEY = 'nicostats_profile_photo';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/sesiones', label: 'Sesiones', icon: CalendarDays },
  { to: '/progreso', label: 'Progreso', icon: TrendingUp },
  { to: '/ajustes', label: 'Ajustes', icon: Settings },
];

function getStoredProfilePhoto() {
  try {
    return localStorage.getItem(PROFILE_PHOTO_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

function BrandAvatar({ sizeClass, roundedClass, iconClass }) {
  const [customPhoto, setCustomPhoto] = useState(getStoredProfilePhoto);
  const [customFailed, setCustomFailed] = useState(false);
  const [defaultFailed, setDefaultFailed] = useState(false);

  useEffect(() => {
    const syncPhoto = () => {
      setCustomPhoto(getStoredProfilePhoto());
      setCustomFailed(false);
      setDefaultFailed(false);
    };

    const handleStorage = (event) => {
      if (!event.key || event.key === PROFILE_PHOTO_STORAGE_KEY) {
        syncPhoto();
      }
    };

    window.addEventListener('profile-photo-updated', syncPhoto);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('profile-photo-updated', syncPhoto);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const showCustom = Boolean(customPhoto) && !customFailed;
  const showDefault = !showCustom && !defaultFailed;

  return (
    <div
      className={`flex ${sizeClass} shrink-0 items-center justify-center overflow-hidden ${roundedClass} bg-[#10B981]/15 border border-[#10B981]/30 text-[#10B981]`}
    >
      {showCustom ? (
        <img
          src={customPhoto}
          alt="Foto de perfil"
          onError={() => setCustomFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : showDefault ? (
        <img
          src="/avatar.png"
          alt="Foto de perfil"
          onError={() => setDefaultFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <Activity className={iconClass} />
      )}
    </div>
  );
}

export function Layout({ children, dataSource }) {
  return (
    <div className="min-h-screen bg-[#0B0F19] text-slate-100 md:flex">
      {/* Sidebar en escritorio */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-slate-800/80 bg-[#131A2A]/95">
        <div className="flex items-center gap-3 px-6 py-5 border-b border-slate-800/80">
          <BrandAvatar
            sizeClass="h-10 w-10"
            roundedClass="rounded-xl"
            iconClass="h-5 w-5"
          />
          <div>
            <h1 className="text-sm font-bold tracking-tight text-white">
              Footbar
            </h1>
            <p className="text-[11px] font-medium text-[#10B981]">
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

      {/* Cabecera móvil */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-800/80 bg-[#0B0F19]/90 px-4 py-3 backdrop-blur-md md:hidden">
        <div className="flex items-center gap-2.5">
          <BrandAvatar
            sizeClass="h-8 w-8"
            roundedClass="rounded-lg"
            iconClass="h-4 w-4"
          />
          <div>
            <span className="text-sm font-bold text-white">Footbar Analytics</span>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
            dataSource === 'supabase'
              ? 'bg-[#10B981]/15 text-[#10B981]'
              : 'bg-[#F59E0B]/15 text-[#F59E0B]'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              dataSource === 'supabase' ? 'bg-[#10B981]' : 'bg-[#F59E0B]'
            }`}
          />
          {dataSource === 'supabase' ? 'Cloud' : 'Local'}
        </span>
      </header>

      {/* Contenido principal */}
      <main className="flex-1 md:pl-64">
        <div className="mx-auto max-w-6xl px-4 py-5 pb-24 md:px-8 md:py-8 md:pb-10">
          {children}
        </div>
      </main>

      {/* Barra de navegación inferior en pantallas pequeñas */}
      <nav className="fixed bottom-0 inset-x-0 z-40 border-t border-slate-800/80 bg-[#131A2A]/95 backdrop-blur-md pb-safe md:hidden">
        <div className="grid grid-cols-4">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition-colors ${
                  isActive ? 'text-[#10B981]' : 'text-slate-400 hover:text-slate-200'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <div
                    className={`rounded-full px-3 py-1 transition-colors ${
                      isActive ? 'bg-[#10B981]/15' : ''
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
