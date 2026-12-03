import { handleCorsPreflight, jsonResponse } from '../_shared/cors.ts';
import {
  FOOTBAR_SESSIONS_URL,
  FOOTBAR_TOKEN_URL,
  mapFootbarSession,
  type FootbarSessionItem,
  type FootbarSessionsPage,
  type FootbarTokenResponse,
  type OAuthTokenRow,
} from '../_shared/footbar.ts';
import { createSupabaseAdmin } from '../_shared/supabaseAdmin.ts';

// Margen de seguridad de 5 minutos antes de la expiración real del access_token
const EXPIRY_BUFFER_MS = 5 * 60 * 1000;
const MAX_PAGES = 20;

class FootbarAuthError extends Error {
  status: number;
  requiresReauth: boolean;

  constructor(message: string, status = 401, requiresReauth = true) {
    super(message);
    this.name = 'FootbarAuthError';
    this.status = status;
    this.requiresReauth = requiresReauth;
  }
}

/**
 * Refresca el access_token usando el refresh_token almacenado y persiste
 * INMEDIATAMENTE el nuevo par en `oauth_tokens` (id = 1), ya que los
 * refresh_tokens de Footbar son de un solo uso.
 */
async function refreshAndPersistToken(
  supabase: ReturnType<typeof createSupabaseAdmin>,
  currentRefreshToken: string,
): Promise<OAuthTokenRow> {
  const clientId = Deno.env.get('FOOTBAR_CLIENT_ID');
  const clientSecret = Deno.env.get('FOOTBAR_CLIENT_SECRET');

  if (!clientId || !clientSecret) {
    throw new Error(
      'Faltan FOOTBAR_CLIENT_ID o FOOTBAR_CLIENT_SECRET en las variables de entorno.',
    );
  }

  const formParams = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'refresh_token',
    refresh_token: currentRefreshToken,
  });

  const res = await fetch(FOOTBAR_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Cache-Control': 'no-cache',
      Accept: 'application/json',
    },
    body: formParams.toString(),
  });

  const rawText = await res.text();
  let payload: FootbarTokenResponse & {
    error?: string;
    error_description?: string;
  };

  try {
    payload = JSON.parse(rawText);
  } catch {
    throw new Error(
      `Respuesta no JSON al refrescar el token de Footbar (HTTP ${res.status}).`,
    );
  }

  if (!res.ok || !payload.access_token || !payload.refresh_token) {
    const isInvalidGrant =
      payload.error === 'invalid_grant' || res.status === 400 || res.status === 401;
    throw new FootbarAuthError(
      payload.error_description ||
        payload.error ||
        'El refresh_token de Footbar es inválido o fue revocado. Vuelve a conectar tu cuenta.',
      isInvalidGrant ? 401 : 502,
      isInvalidGrant,
    );
  }

  const expiresInSeconds = Number(payload.expires_in) || 28800;
  const updatedRow: OAuthTokenRow = {
    id: 1,
    access_token: payload.access_token,
    refresh_token: payload.refresh_token,
    expires_at: new Date(Date.now() + expiresInSeconds * 1000).toISOString(),
    token_type: payload.token_type ?? 'Bearer',
    scope: payload.scope ?? null,
    updated_at: new Date().toISOString(),
  };

  const { error: updateError } = await supabase
    .from('oauth_tokens')
    .upsert(updatedRow, { onConflict: 'id' });

  if (updateError) {
    throw new Error(
      `Error al guardar el nuevo token refrescado en oauth_tokens: ${updateError.message}`,
    );
  }

  return updatedRow;
}

/**
 * Obtiene todas las sesiones del usuario desde Footbar soportando paginación (`next`).
 */
async function fetchAllFootbarSessions(
  accessToken: string,
): Promise<FootbarSessionItem[]> {
  const allSessions: FootbarSessionItem[] = [];
  let nextUrl: string | null = FOOTBAR_SESSIONS_URL;
  let pageCount = 0;

  while (nextUrl && pageCount < MAX_PAGES) {
    pageCount += 1;

    const res = await fetch(nextUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    });

    if (res.status === 401) {
      throw new FootbarAuthError(
        'Access token rechazado por Footbar (401 Unauthorized).',
        401,
        true,
      );
    }

    if (res.status === 503) {
      const retryAfter = res.headers.get('Retry-After');
      throw new Error(
        `La API de Footbar está procesando sesiones (503 Service Unavailable).${
          retryAfter ? ` Reintenta en ${retryAfter}s.` : ''
        }`,
      );
    }

    if (!res.ok) {
      const errorBody = await res.text();
      throw new Error(
        `Error consultando sesiones de Footbar (HTTP ${res.status}): ${errorBody.slice(0, 300)}`,
      );
    }

    const data: FootbarSessionsPage | FootbarSessionItem[] = await res.json();

    if (Array.isArray(data)) {
      allSessions.push(...data);
      nextUrl = null;
    } else {
      if (Array.isArray(data.results)) {
        allSessions.push(...data.results);
      }
      nextUrl = typeof data.next === 'string' && data.next.length > 0 ? data.next : null;
    }
  }

  return allSessions;
}

Deno.serve(async (req: Request): Promise<Response> => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (req.method !== 'POST' && req.method !== 'GET') {
    return jsonResponse(
      { error: 'Método no permitido. Usa POST o GET para sincronizar sesiones.' },
      405,
    );
  }

  try {
    const supabase = createSupabaseAdmin();

    // 1. Leer el token actual de oauth_tokens (id = 1)
    const { data: tokenRow, error: tokenError } = await supabase
      .from('oauth_tokens')
      .select('*')
      .eq('id', 1)
      .maybeSingle<OAuthTokenRow>();

    if (tokenError) {
      console.error('[footbar-sync] Error leyendo oauth_tokens:', tokenError);
      return jsonResponse(
        {
          error: 'No se pudo consultar la tabla oauth_tokens.',
          details: tokenError.message,
        },
        500,
      );
    }

    if (!tokenRow || !tokenRow.access_token || !tokenRow.refresh_token) {
      return jsonResponse(
        {
          error: 'Footbar no está conectado. Completa primero la autorización OAuth.',
          requires_reauth: true,
        },
        401,
      );
    }

    // 2. Comprobar caducidad y refrescar si es necesario
    let activeToken = tokenRow;
    let tokenRefreshed = false;

    const expiresAtMs = new Date(tokenRow.expires_at).getTime();
    const isExpiredOrExpiringSoon =
      Number.isNaN(expiresAtMs) || Date.now() >= expiresAtMs - EXPIRY_BUFFER_MS;

    if (isExpiredOrExpiringSoon) {
      activeToken = await refreshAndPersistToken(supabase, tokenRow.refresh_token);
      tokenRefreshed = true;
    }

    // 3. Consultar sesiones en Footbar (con 1 reintento tras refresh si Footbar devuelve 401)
    let rawSessions: FootbarSessionItem[];
    try {
      rawSessions = await fetchAllFootbarSessions(activeToken.access_token);
    } catch (err) {
      if (err instanceof FootbarAuthError && !tokenRefreshed) {
        activeToken = await refreshAndPersistToken(supabase, activeToken.refresh_token);
        tokenRefreshed = true;
        rawSessions = await fetchAllFootbarSessions(activeToken.access_token);
      } else {
        throw err;
      }
    }

    const validSessions = rawSessions.filter(
      (item) => item && item.id !== undefined && item.id !== null,
    );

    if (validSessions.length === 0) {
      return jsonResponse({
        ok: true,
        synced: 0,
        token_refreshed: tokenRefreshed,
        message: 'No se encontraron sesiones en Footbar para sincronizar.',
      });
    }

    // 4. Leer RPE ya guardado para sesiones existentes (así mantenemos preciso el workload_score
    //    sin tocar nunca los campos manuales: opponent, goals, assists, rpe, notes)
    const footbarIds = validSessions.map((s) => String(s.id));
    const { data: existingRows, error: existingError } = await supabase
      .from('sessions')
      .select('footbar_session_id, rpe')
      .in('footbar_session_id', footbarIds);

    if (existingError) {
      console.warn(
        '[footbar-sync] No se pudo leer el RPE previo (se usará valor por defecto):',
        existingError.message,
      );
    }

    const rpeByFootbarId = new Map<string, number | null>();
    for (const row of existingRows ?? []) {
      if (row.footbar_session_id) {
        rpeByFootbarId.set(String(row.footbar_session_id), row.rpe ?? null);
      }
    }

    // 5. Mapear sesiones calculando workload_score y omitiendo campos manuales
    const upsertRows = validSessions.map((session) =>
      mapFootbarSession(session, rpeByFootbarId.get(String(session.id))),
    );

    // 6. Upsert por footbar_session_id sin sobrescribir opponent, goals, assists, rpe ni notes
    const { error: upsertError } = await supabase
      .from('sessions')
      .upsert(upsertRows, {
        onConflict: 'footbar_session_id',
        ignoreDuplicates: false,
      });

    if (upsertError) {
      console.error('[footbar-sync] Error en upsert de sessions:', upsertError);
      return jsonResponse(
        {
          error: 'Error al guardar las sesiones sincronizadas en Supabase.',
          details: upsertError.message,
        },
        500,
      );
    }

    return jsonResponse({
      ok: true,
      synced: upsertRows.length,
      token_refreshed: tokenRefreshed,
      message: `${upsertRows.length} sesiones sincronizadas correctamente desde Footbar.`,
    });
  } catch (err) {
    if (err instanceof FootbarAuthError) {
      return jsonResponse(
        {
          error: err.message,
          requires_reauth: err.requiresReauth,
        },
        err.status,
      );
    }

    console.error('[footbar-sync] Error no controlado:', err);
    return jsonResponse(
      {
        error: 'Error interno sincronizando sesiones de Footbar.',
        details: err instanceof Error ? err.message : String(err),
      },
      500,
    );
  }
});
