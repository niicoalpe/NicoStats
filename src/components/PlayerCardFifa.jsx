import React, { useMemo, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import {
  Download,
  Loader2,
  Sparkles,
  Info,
  Check,
  User,
  Camera,
  Shield,
  RotateCcw,
  ClipboardCheck,
  CheckCircle2,
  AlertTriangle,
  TrendingDown,
} from 'lucide-react';
import {
  calculateFifaPlayerRatings,
  analyzePlayerTrend,
  getEffectiveSessions,
} from '../utils/metrics';

const PROFILE_STORAGE_KEY = 'nicostats_fifa_profile_v1';
const PROFILE_PHOTO_STORAGE_KEY = 'nicostats_profile_photo';
const TEAM_BADGE_STORAGE_KEY = 'nicostats_team_badge';

const POSITION_OPTIONS = [
  { value: 'DC', label: 'DC · Delantero Centro' },
  { value: 'EI', label: 'EI · Extremo Izquierdo' },
  { value: 'ED', label: 'ED · Extremo Derecho' },
  { value: 'MCO', label: 'MCO · Mediapunta' },
  { value: 'MC', label: 'MC · Mediocentro' },
  { value: 'MCD', label: 'MCD · Pivote Defensivo' },
  { value: 'CAD', label: 'CAD · Carrilero Derecho' },
  { value: 'CAI', label: 'CAI · Carrilero Izquierdo' },
  { value: 'LD', label: 'LD · Lateral Derecho' },
  { value: 'LI', label: 'LI · Lateral Izquierdo' },
  { value: 'DFC', label: 'DFC · Defensa Central' },
  { value: 'POR', label: 'POR · Portero' },
];

const POSITIONS = POSITION_OPTIONS.map((p) => p.value);

function loadSavedProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name : 'NICO',
        position: POSITIONS.includes(parsed.position) ? parsed.position : 'MC',
      };
    }
  } catch {
    // ignore storage errors
  }
  return { name: 'NICO', position: 'MC' };
}

function loadStoredImage(key) {
  try {
    return localStorage.getItem(key) || null;
  } catch {
    return null;
  }
}

function compressImageToDataUrl(
  file,
  { maxSize = 320, mimeType = 'image/jpeg', quality = 0.85 } = {}
) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type?.startsWith('image/')) {
      reject(new Error('Selecciona un archivo de imagen válido.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo de imagen.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('No se pudo procesar la imagen seleccionada.'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width || 1, img.height || 1));
        const targetWidth = Math.max(1, Math.round(img.width * scale));
        const targetHeight = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('El navegador no soporta compresión mediante canvas.'));
          return;
        }

        ctx.clearRect(0, 0, targetWidth, targetHeight);
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

        try {
          const dataUrl =
            mimeType === 'image/png'
              ? canvas.toDataURL('image/png')
              : canvas.toDataURL(mimeType, quality);
          resolve(dataUrl);
        } catch {
          reject(new Error('No se pudo convertir la imagen a Base64.'));
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function getTierTheme(overall) {
  if (overall >= 85) {
    return {
      label: 'TOTW GOLD',
      outerGradient:
        'linear-gradient(155deg, #FDE68A 0%, #D97706 32%, #78350F 65%, #F59E0B 100%)',
      innerGradient:
        'linear-gradient(165deg, #27200E 0%, #17140C 48%, #0E1525 100%)',
      accentText: '#FDE68A',
      subText: '#F59E0B',
      divider: 'rgba(251, 191, 36, 0.35)',
    };
  }
  if (overall >= 72) {
    return {
      label: 'RARE EMERALD',
      outerGradient:
        'linear-gradient(155deg, #6EE7B7 0%, #10B981 35%, #065F46 68%, #F59E0B 100%)',
      innerGradient:
        'linear-gradient(165deg, #0D221D 0%, #0D1626 52%, #090E18 100%)',
      accentText: '#A7F3D0',
      subText: '#34D399',
      divider: 'rgba(52, 211, 153, 0.32)',
    };
  }
  return {
    label: 'PRO CARD',
    outerGradient:
      'linear-gradient(155deg, #CBD5E1 0%, #64748B 40%, #1E293B 75%, #94A3B8 100%)',
    innerGradient:
      'linear-gradient(165deg, #1E293B 0%, #0F172A 55%, #0B0F19 100%)',
    accentText: '#F1F5F9',
    subText: '#94A3B8',
    divider: 'rgba(148, 163, 184, 0.3)',
  };
}

function formatPossession(seconds) {
  if (!seconds || seconds <= 0) return '0s';
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  if (mins <= 0) return `${secs}s`;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function PlayerCardFifa({ sessions = [], metricsMode = 'real' }) {
  const cardRef = useRef(null);
  const profilePhotoInputRef = useRef(null);
  const teamBadgeInputRef = useRef(null);

  const [profile, setProfile] = useState(loadSavedProfile);
  const [profilePhoto, setProfilePhoto] = useState(() =>
    loadStoredImage(PROFILE_PHOTO_STORAGE_KEY)
  );
  const [teamBadge, setTeamBadge] = useState(() =>
    loadStoredImage(TEAM_BADGE_STORAGE_KEY)
  );
  const [mediaError, setMediaError] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadSuccess, setDownloadSuccess] = useState(false);
  const [downloadError, setDownloadError] = useState(null);

  const effectiveSessions = useMemo(
    () => getEffectiveSessions(sessions, metricsMode),
    [sessions, metricsMode]
  );

  const fifa = useMemo(
    () =>
      calculateFifaPlayerRatings(
        sessions,
        profile.position,
        new Date(),
        metricsMode
      ),
    [sessions, profile.position, metricsMode]
  );
  const playerTrend = useMemo(
    () => analyzePlayerTrend(effectiveSessions, profile.position),
    [effectiveSessions, profile.position]
  );
  const theme = useMemo(() => getTierTheme(fifa.overall), [fifa.overall]);

  const updateProfile = (patch) => {
    setProfile((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleProfilePhotoChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setMediaError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxSize: 320,
        mimeType: 'image/jpeg',
        quality: 0.85,
      });
      localStorage.setItem(PROFILE_PHOTO_STORAGE_KEY, dataUrl);
      setProfilePhoto(dataUrl);
      window.dispatchEvent(new Event('profile-photo-updated'));
    } catch (err) {
      setMediaError(
        err?.message || 'No se pudo guardar la foto de perfil en el navegador.'
      );
    }
  };

  const handleRemoveProfilePhoto = () => {
    setMediaError(null);
    try {
      localStorage.removeItem(PROFILE_PHOTO_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    setProfilePhoto(null);
    window.dispatchEvent(new Event('profile-photo-updated'));
  };

  const handleTeamBadgeChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setMediaError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxSize: 160,
        mimeType: 'image/png',
      });
      localStorage.setItem(TEAM_BADGE_STORAGE_KEY, dataUrl);
      setTeamBadge(dataUrl);
    } catch (err) {
      setMediaError(
        err?.message || 'No se pudo guardar el escudo del equipo en el navegador.'
      );
    }
  };

  const handleRemoveTeamBadge = () => {
    setMediaError(null);
    try {
      localStorage.removeItem(TEAM_BADGE_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    setTeamBadge(null);
  };

  const handleDownloadPng = async () => {
    if (!cardRef.current || downloading) return;
    setDownloading(true);
    setDownloadError(null);
    setDownloadSuccess(false);

    try {
      const dataUrl = await toPng(cardRef.current, {
        cacheBust: true,
        pixelRatio: 2.5,
        backgroundColor: '#0B0F19',
      });
      const link = document.createElement('a');
      const safeName = (profile.name || 'jugador')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-');
      link.download = `nicostats-carta-${safeName}-${fifa.overall || 0}.png`;
      link.href = dataUrl;
      link.click();
      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 2500);
    } catch (err) {
      setDownloadError(
        err?.message || 'No se pudo generar la imagen PNG de la carta.'
      );
    } finally {
      setDownloading(false);
    }
  };

  const statRows = [
    {
      code: 'RIT',
      label: 'Ritmo',
      value: fifa.ratings.ritmo,
      detail: `${fifa.averages.maxSpeedKmh} km/h punta`,
      estimated: false,
    },
    {
      code: 'FIS',
      label: 'Físico',
      value: fifa.ratings.fisico,
      detail: `${fifa.averages.distanceKm} km · ${fifa.averages.sprints} sprints`,
      estimated: false,
    },
    {
      code: 'TIR',
      label: 'Tiro',
      value: fifa.ratings.tiro,
      detail: `${fifa.averages.shotSpeedKmh} km/h · ${fifa.averages.shots} tiros`,
      estimated: fifa.fallbacks.shotSpeedEstimated,
    },
    {
      code: 'PAS',
      label: 'Pase',
      value: fifa.ratings.pase,
      detail: `${fifa.averages.passes} pases / sesión`,
      estimated: false,
    },
    {
      code: 'POS',
      label: 'Posesión',
      value: fifa.ratings.posesion,
      detail: `${formatPossession(fifa.averages.possessionSeconds)} con balón`,
      estimated: fifa.fallbacks.possessionEstimated,
    },
  ];

  return (
    <section className="rounded-2xl border border-slate-800/80 bg-[#131A2A] p-5">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#F59E0B]/30 bg-[#F59E0B]/15 text-[#F59E0B]">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-white">
              Carta de Jugador (Últimos 30 días)
            </h3>
            <p className="text-xs text-slate-400">
              {fifa.sessionCount > 0
                ? fifa.windowFallback
                  ? `Sin sesiones en 30 días · usando tus ${fifa.sessionCount} sesiones históricas.`
                  : `Calculada con tus medias de ${fifa.sessionCount} ${
                      fifa.sessionCount === 1 ? 'sesión' : 'sesiones'
                    } recientes.`
                : 'Registra o sincroniza sesiones para generar tus puntuaciones.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDownloadPng}
          disabled={downloading}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#10B981] px-4 py-2.5 text-xs font-semibold text-[#062118] shadow-sm transition hover:bg-[#34D399] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
        >
          {downloading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Exportando...
            </>
          ) : downloadSuccess ? (
            <>
              <Check className="h-4 w-4" />
              PNG descargado
            </>
          ) : (
            <>
              <Download className="h-4 w-4" />
              Descargar PNG
            </>
          )}
        </button>
      </div>

      {(downloadError || mediaError) && (
        <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
          {downloadError || mediaError}
        </div>
      )}

      <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
        {/* Carta visual exportable */}
        <div className="flex justify-center lg:col-span-5">
          <div
            ref={cardRef}
            className="inline-block rounded-3xl p-3"
            style={{ backgroundColor: '#0B0F19' }}
          >
            <div
              className="relative w-[268px] overflow-hidden rounded-[28px] p-[2.5px] shadow-2xl"
              style={{
                background: theme.outerGradient,
              }}
            >
              <div
                className="relative overflow-hidden rounded-[25.5px] px-5 pb-5 pt-5"
                style={{
                  background: theme.innerGradient,
                }}
              >
                {/* Patrón geométrico de fondo SVG (seguro para html-to-image) */}
                <svg
                  className="pointer-events-none absolute inset-0 h-full w-full opacity-15"
                  viewBox="0 0 268 380"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M0 70L268 0V120L0 190V70Z"
                    fill={theme.subText}
                    fillOpacity="0.25"
                  />
                  <path
                    d="M0 240L268 175V235L0 300V240Z"
                    fill={theme.accentText}
                    fillOpacity="0.14"
                  />
                  <circle
                    cx="195"
                    cy="92"
                    r="62"
                    stroke={theme.accentText}
                    strokeOpacity="0.25"
                    strokeWidth="1.5"
                  />
                </svg>

                {/* Etiqueta superior */}
                <div className="relative flex items-center justify-between text-[9px] font-bold tracking-[0.2em] uppercase">
                  <span style={{ color: theme.subText }}>{theme.label}</span>
                  <span className="text-slate-400">FOOTBAR 30D</span>
                </div>

                {/* Bloque superior: OVR + Posición + Escudo + Foto/Silueta */}
                <div className="relative mt-2 flex items-center justify-between">
                  <div className="flex flex-col items-center">
                    <span
                      className="text-5xl font-black leading-none tracking-tight"
                      style={{ color: theme.accentText }}
                    >
                      {fifa.overall || '--'}
                    </span>
                    <span
                      className="mt-1 text-sm font-extrabold tracking-wider"
                      style={{ color: theme.subText }}
                    >
                      {profile.position}
                    </span>
                    <div
                      className="my-2 h-[1px] w-9"
                      style={{ backgroundColor: theme.divider }}
                    />
                    {teamBadge ? (
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-black/25 p-1">
                        <img
                          src={teamBadge}
                          alt="Escudo del equipo"
                          className="h-full w-full object-contain"
                        />
                      </div>
                    ) : (
                      <span className="rounded-md border border-slate-700/80 bg-slate-900/80 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-emerald-400">
                        NICOSTATS
                      </span>
                    )}
                  </div>

                  {/* Foto de perfil centrada o silueta del jugador */}
                  <div className="relative flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border border-white/15 bg-black/30">
                    {profilePhoto ? (
                      <img
                        src={profilePhoto}
                        alt={profile.name || 'Foto de perfil'}
                        className="h-full w-full object-cover object-center"
                      />
                    ) : (
                      <svg
                        viewBox="0 0 100 100"
                        className="h-22 w-22"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <circle
                          cx="50"
                          cy="32"
                          r="16"
                          fill={theme.accentText}
                          fillOpacity="0.9"
                        />
                        <path
                          d="M22 86C22 68.3269 34.536 54 50 54C65.464 54 78 68.3269 78 86"
                          fill={theme.accentText}
                          fillOpacity="0.85"
                        />
                        <circle
                          cx="76"
                          cy="74"
                          r="10"
                          fill="#0B0F19"
                          stroke={theme.subText}
                          strokeWidth="2.5"
                        />
                        <path
                          d="M76 68L80 72L78 78H74L72 72L76 68Z"
                          fill={theme.subText}
                        />
                      </svg>
                    )}
                  </div>
                </div>

                {/* Nombre del jugador */}
                <div className="relative mt-3 text-center">
                  <div
                    className="mb-2 h-[1px] w-full"
                    style={{ backgroundColor: theme.divider }}
                  />
                  <p
                    className="truncate text-lg font-black tracking-[0.14em] uppercase"
                    style={{ color: theme.accentText }}
                  >
                    {profile.name || 'JUGADOR'}
                  </p>
                  <div
                    className="mt-2 h-[1px] w-full"
                    style={{ backgroundColor: theme.divider }}
                  />
                </div>

                {/* Grid de 5 atributos FIFA */}
                <div className="relative mt-3.5 grid grid-cols-2 gap-x-5 gap-y-2 px-1">
                  {statRows.slice(0, 4).map((st) => (
                    <div
                      key={st.code}
                      className="flex items-baseline justify-between"
                    >
                      <span
                        className="text-xl font-black tabular-nums"
                        style={{ color: theme.accentText }}
                      >
                        {st.value || '--'}
                      </span>
                      <span
                        className="text-xs font-bold tracking-wider"
                        style={{ color: theme.subText }}
                      >
                        {st.code}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Quinto atributo centrado: Posesión */}
                <div className="relative mt-2.5 flex justify-center">
                  <div
                    className="inline-flex items-baseline gap-2.5 rounded-full px-4 py-1"
                    style={{
                      backgroundColor: 'rgba(15, 23, 42, 0.7)',
                      border: `1px solid ${theme.divider}`,
                    }}
                  >
                    <span
                      className="text-xl font-black tabular-nums"
                      style={{ color: theme.accentText }}
                    >
                      {fifa.ratings.posesion || '--'}
                    </span>
                    <span
                      className="text-xs font-bold tracking-wider"
                      style={{ color: theme.subText }}
                    >
                      POS
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Controles + desglose de medias de 30 días */}
        <div className="space-y-4 lg:col-span-7">
          {/* Personalización rápida del nombre, posición, foto y escudo */}
          <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0B0F19]/70 p-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                  <User className="h-3.5 w-3.5 text-slate-500" />
                  Nombre en la carta
                </label>
                <input
                  type="text"
                  maxLength={18}
                  value={profile.name}
                  onChange={(e) => updateProfile({ name: e.target.value })}
                  placeholder="NICO"
                  className="w-full rounded-lg border border-slate-700/80 bg-[#131A2A] px-3 py-1.5 text-sm font-semibold text-white uppercase placeholder-slate-500 focus:border-[#10B981] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-400">
                  Posición (ajusta el OVR)
                </label>
                <select
                  value={profile.position}
                  onChange={(e) => updateProfile({ position: e.target.value })}
                  className="w-full rounded-lg border border-slate-700/80 bg-[#131A2A] px-3 py-1.5 text-sm font-semibold text-white focus:border-[#10B981] focus:outline-none"
                >
                  {POSITION_OPTIONS.map((pos) => (
                    <option key={pos.value} value={pos.value}>
                      {pos.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Botones de carga de Foto de Perfil y Escudo */}
            <div className="grid grid-cols-1 gap-2.5 border-t border-slate-800/80 pt-3 sm:grid-cols-2">
              <div className="flex items-center gap-2">
                <input
                  ref={profilePhotoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleProfilePhotoChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => profilePhotoInputRef.current?.click()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#131A2A] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-[#10B981]/60 hover:text-white cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5 text-[#10B981]" />
                  <span>{profilePhoto ? 'Cambiar foto' : 'Subir foto de perfil'}</span>
                </button>
                {profilePhoto && (
                  <button
                    type="button"
                    onClick={handleRemoveProfilePhoto}
                    title="Restaurar silueta original"
                    className="inline-flex items-center justify-center rounded-lg border border-slate-700/80 bg-[#131A2A] p-1.5 text-slate-400 transition hover:border-rose-500/50 hover:text-rose-400 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={teamBadgeInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleTeamBadgeChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => teamBadgeInputRef.current?.click()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#131A2A] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-[#F59E0B]/60 hover:text-white cursor-pointer"
                >
                  <Shield className="h-3.5 w-3.5 text-[#F59E0B]" />
                  <span>{teamBadge ? 'Cambiar escudo' : 'Subir escudo'}</span>
                </button>
                {teamBadge && (
                  <button
                    type="button"
                    onClick={handleRemoveTeamBadge}
                    title="Quitar escudo del equipo"
                    className="inline-flex items-center justify-center rounded-lg border border-slate-700/80 bg-[#131A2A] p-1.5 text-slate-400 transition hover:border-rose-500/50 hover:text-rose-400 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Barras de desglose por atributo */}
          <div className="space-y-2.5">
            {statRows.map((st) => (
              <div
                key={st.code}
                className="rounded-xl border border-slate-800/80 bg-[#0B0F19]/70 px-3.5 py-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-8 font-bold text-[#F59E0B]">
                      {st.code}
                    </span>
                    <span className="font-medium text-white">{st.label}</span>
                    {st.estimated && (
                      <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                        estimado
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="text-[11px] text-slate-400">
                      {st.detail}
                    </span>
                    <span className="w-7 text-right text-sm font-bold text-[#10B981] tabular-nums">
                      {st.value}
                    </span>
                  </div>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#10B981] to-[#F59E0B] transition-all duration-500"
                    style={{ width: `${Math.min(100, st.value)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {(fifa.fallbacks.shotSpeedEstimated ||
            fifa.fallbacks.possessionEstimated) && (
            <div className="flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-2.5 text-[11px] text-slate-400">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
              <p>
                Algunos valores (
                {[
                  fifa.fallbacks.shotSpeedEstimated && 'velocidad de tiro',
                  fifa.fallbacks.possessionEstimated && 'tiempo con balón',
                ]
                  .filter(Boolean)
                  .join(' y ')}
                ) aún no vienen en tus sesiones guardadas; se calculan con una
                estimación limpia hasta la próxima sincronización con Footbar.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Resumen del Entrenador del último mes (fuera del contenedor `cardRef` exportable a PNG) */}
      {playerTrend.sessionCount > 0 && (
        <div className="mt-5 rounded-xl border border-slate-800/90 bg-[#0B0F19]/80 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-emerald-400" />
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Resumen del Entrenador · Último mes
              </h4>
            </div>
            <span className="text-[11px] text-slate-400">
              {playerTrend.headline}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {playerTrend.strengths.map((item, idx) => (
              <div
                key={`strength-${idx}`}
                className="flex items-start gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-200"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>{item}</span>
              </div>
            ))}

            {playerTrend.improvements.map((item, idx) => {
              const isNegative = item.severity === 'negative';
              return (
                <div
                  key={`improvement-${idx}`}
                  className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
                    isNegative
                      ? 'border-rose-500/25 bg-rose-500/10 text-rose-200'
                      : 'border-amber-500/25 bg-amber-500/10 text-amber-200'
                  }`}
                >
                  {isNegative ? (
                    <TrendingDown className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  )}
                  <span>{item.text}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
