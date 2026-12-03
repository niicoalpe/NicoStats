const FOOTBAR_AUTH_URL = 'https://api.footbar.com/oauth/authorize/';
const FOOTBAR_STATUS_KEY = 'nicostats_footbar_status_v1';

export function getFootbarClientId() {
  return (import.meta.env.VITE_FOOTBAR_CLIENT_ID || '').trim();
}

export function getFootbarRedirectUri() {
  const envRedirect = (import.meta.env.VITE_FOOTBAR_REDIRECT_URI || '').trim();
  if (envRedirect) return envRedirect;
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/auth/footbar/callback`;
  }
  return '';
}

export function buildFootbarAuthorizeUrl() {
  const clientId = getFootbarClientId();
  const redirectUri = getFootbarRedirectUri();

  if (!clientId) {
    throw new Error(
      'Falta VITE_FOOTBAR_CLIENT_ID en tu archivo .env para iniciar la conexión con Footbar.'
    );
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'read',
  });

  return `${FOOTBAR_AUTH_URL}?${params.toString()}`;
}

export function loadFootbarStatus() {
  try {
    const raw = localStorage.getItem(FOOTBAR_STATUS_KEY);
    if (!raw) return { connected: false, lastSyncedAt: null, expiresAt: null };
    const parsed = JSON.parse(raw);
    return {
      connected: Boolean(parsed.connected),
      lastSyncedAt: parsed.lastSyncedAt || null,
      expiresAt: parsed.expiresAt || null,
    };
  } catch {
    return { connected: false, lastSyncedAt: null, expiresAt: null };
  }
}

export function saveFootbarStatus(patch) {
  const current = loadFootbarStatus();
  const next = { ...current, ...patch };
  try {
    localStorage.setItem(FOOTBAR_STATUS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

/**
 * Extrae un mensaje legible de los errores devueltos por `supabase.functions.invoke`.
 */
export async function extractFunctionErrorMessage(error, data, fallbackMessage) {
  if (data && typeof data.error === 'string' && data.error.trim()) {
    return data.error;
  }

  if (error?.context && typeof error.context.json === 'function') {
    try {
      const payload = await error.context.json();
      if (payload?.error) return payload.error;
    } catch {
      // ignore json parse error
    }
  }

  if (error?.message) {
    return error.message;
  }

  return fallbackMessage;
}
