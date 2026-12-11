import { handleCorsPreflight, jsonResponse } from '../_shared/cors.ts';
import {
  FOOTBAR_SESSION_DETAIL_URL,
  FOOTBAR_SESSIONS_URL,
  FOOTBAR_TOKEN_URL,
  mapFootbarSession,
  unwrapFootbarSessionDetail,
  type FootbarSessionDetailResponse,
  type FootbarSessionItem,
  type FootbarSessionsPage,
  type FootbarTokenResponse,
  type OAuthTokenRow,
} from '../_shared/footbar.ts';
import {
  generateSessionAiAnalysis,
  resolveNormalizedSessionType,
  type SessionForAi,
} from '../_shared/gemini.ts';
import { createSupabaseAdmin } from '../_shared/supabaseAdmin.ts';

// Margen de seguridad de 5 minutos antes de la expiración real del access_token
const EXPIRY_BUFFER_MS = 5 * 60 * 1000;
const MAX_PAGES = 20;
const DETAIL_CONCURRENCY = 4;
const DETAIL_MAX_RETRIES = 3;
const DETAIL_BATCH_DELAY_MS = 100;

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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Obtiene el detalle completo de una sesión desde `/v2/session/detail/?id=<id>`
 * con reintentos ante rate-limit (429) o procesamiento temporal (503).
 */
async function fetchFootbarSessionDetail(
  accessToken: string,
  sessionId: number | string,
): Promise<FootbarSessionItem | null> {
  const detailUrl = new URL(FOOTBAR_SESSION_DETAIL_URL);
  detailUrl.searchParams.set('id', String(sessionId));

  for (let attempt = 1; attempt <= DETAIL_MAX_RETRIES; attempt++) {
    const res = await fetch(detailUrl.toString(), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    });

    if (res.status === 401) {
      throw new FootbarAuthError(
        'Access token rechazado por Footbar al consultar detalle de sesión (401 Unauthorized).',
        401,
        true,
      );
    }

    if ((res.status === 429 || res.status === 503) && attempt < DETAIL_MAX_RETRIES) {
      const retryAfterHeader = res.headers.get('Retry-After');
      const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : NaN;
      const waitMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0
        ? Math.min(retryAfterSec * 1000, 5000)
        : Math.min(500 * 2 ** (attempt - 1), 4000);
      console.warn(
        `[footbar-sync] HTTP ${res.status} en detalle de sesión ${sessionId} (intento ${attempt}/${DETAIL_MAX_RETRIES}). Esperando ${waitMs}ms...`,
      );
      await sleep(waitMs);
      continue;
    }

    if (!res.ok) {
      const errorBody = await res.text();
      console.warn(
        `[footbar-sync] No se pudo obtener detalle de sesión ${sessionId} (HTTP ${res.status}): ${errorBody.slice(0, 200)}`,
      );
      return null;
    }

    const payload = (await res.json()) as FootbarSessionDetailResponse;
    return unwrapFootbarSessionDetail(payload);
  }

  return null;
}

/**
 * Enriquece las sesiones del listado con los datos de `/v2/session/detail/`
 * usando lotes con concurrencia limitada para respetar los rate limits de Footbar.
 */
async function enrichSessionsWithDetails(
  accessToken: string,
  listSessions: FootbarSessionItem[],
): Promise<FootbarSessionItem[]> {
  const enriched: FootbarSessionItem[] = [];

  for (let i = 0; i < listSessions.length; i += DETAIL_CONCURRENCY) {
    const batch = listSessions.slice(i, i + DETAIL_CONCURRENCY);
    const batchResults = await Promise.all(
      batch.map(async (listItem) => {
        const detail = await fetchFootbarSessionDetail(accessToken, listItem.id);
        if (!detail) {
          return listItem;
        }
        return {
          ...listItem,
          ...detail,
          id: detail.id ?? listItem.id,
          title: detail.title ?? listItem.title,
          start_date: detail.start_date ?? listItem.start_date,
          stop_date: detail.stop_date ?? listItem.stop_date,
          match_type: detail.match_type ?? listItem.match_type,
        } as FootbarSessionItem;
      }),
    );

    enriched.push(...batchResults);

    if (i + DETAIL_CONCURRENCY < listSessions.length) {
      await sleep(DETAIL_BATCH_DELAY_MS);
    }
  }

  return enriched;
}

Deno.serve(async (req: Request): Promise<Response> => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (req.method !== 'POST' && req.method !== 'GET') {
    return jsonResponse(
      { error: 'Método no permitido. Usa POST o GET para sincronizar sesiones.' },
      405,
      req,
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
        req,
      );
    }

    if (!tokenRow || !tokenRow.access_token || !tokenRow.refresh_token) {
      return jsonResponse(
        {
          error: 'Footbar no está conectado. Completa primero la autorización OAuth.',
          requires_reauth: true,
        },
        401,
        req,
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
      return jsonResponse(
        {
          ok: true,
          synced: 0,
          token_refreshed: tokenRefreshed,
          message: 'No se encontraron sesiones en Footbar para sincronizar.',
        },
        200,
        req,
      );
    }

    // 3b. Obtener el detalle completo de cada sesión (/v2/session/detail/?id=...)
    let detailedSessions: FootbarSessionItem[];
    try {
      detailedSessions = await enrichSessionsWithDetails(activeToken.access_token, validSessions);
    } catch (err) {
      if (err instanceof FootbarAuthError && !tokenRefreshed) {
        activeToken = await refreshAndPersistToken(supabase, activeToken.refresh_token);
        tokenRefreshed = true;
        detailedSessions = await enrichSessionsWithDetails(activeToken.access_token, validSessions);
      } else {
        throw err;
      }
    }

    // 4. Leer RPE ya guardado para sesiones existentes (así mantenemos preciso el workload_score
    //    sin tocar nunca los campos manuales: opponent, goals, assists, rpe, notes)
    const footbarIds = detailedSessions.map((s) => String(s.id));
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
    const upsertRows = detailedSessions.map((session) =>
      mapFootbarSession(session, rpeByFootbarId.get(String(session.id))),
    );

    // 6. Upsert por footbar_session_id sin sobrescribir opponent, goals, assists, rpe ni notes
    let { error: upsertError } = await supabase
      .from('sessions')
      .upsert(upsertRows, {
        onConflict: 'footbar_session_id',
        ignoreDuplicates: false,
      });

    // Fallback seguro si las columnas opcionales (max_shot_speed_kmh / time_with_ball_seconds / raw_json) aún no existen en Supabase
    if (
      upsertError &&
      /max_shot_speed_kmh|time_with_ball_seconds|raw_json|schema cache/i.test(
        upsertError.message || '',
      )
    ) {
      console.warn(
        '[footbar-sync] Columnas opcionales no encontradas en sessions; reintentando sin max_shot_speed_kmh/time_with_ball_seconds/raw_json.',
      );
      const fallbackRows = upsertRows.map(
        ({
          max_shot_speed_kmh: _shotSpeed,
          time_with_ball_seconds: _twb,
          raw_json: _rawJson,
          ...core
        }) => core,
      );
      const retry = await supabase
        .from('sessions')
        .upsert(fallbackRows, {
          onConflict: 'footbar_session_id',
          ignoreDuplicates: false,
        });
      upsertError = retry.error;
    }

    if (upsertError) {
      console.error('[footbar-sync] Error en upsert de sessions:', upsertError);
      return jsonResponse(
        {
          error: 'Error al guardar las sesiones sincronizadas en Supabase.',
          details: upsertError.message,
        },
        500,
        req,
      );
    }

    // 7. Auto-análisis IA de hasta las 2 sesiones más recientes con ai_analysis IS NULL
    let aiAnalyzedCount = 0;
    try {
      const { data: pendingSessions, error: pendingError } = await supabase
        .from('sessions')
        .select('*')
        .is('ai_analysis', null)
        .order('date', { ascending: false })
        .limit(2);

      if (pendingError) {
        console.warn(
          '[footbar-sync] No se pudieron consultar sesiones pendientes de análisis IA:',
          pendingError.message,
        );
      } else if (Array.isArray(pendingSessions) && pendingSessions.length > 0) {
        for (const pending of pendingSessions as SessionForAi[]) {
          if (!pending?.id) continue;

          const sessionType = resolveNormalizedSessionType(pending);
          let recentQuery = supabase
            .from('sessions')
            .select(
              'id, date, title, type, duration_minutes, distance_km, high_intensity_km, sprints, max_speed_kmh, max_shot_speed_kmh, time_with_ball_seconds, passes, shots, workload_score, opponent, position, is_starter, surface, goals, assists, rpe, notes',
            )
            .eq('type', sessionType)
            .neq('id', pending.id);
          if (pending.date) {
            recentQuery = recentQuery.lte('date', pending.date);
          }
          const { data: recentSameType } = await recentQuery
            .order('date', { ascending: false })
            .limit(5);

          const analysis = await generateSessionAiAnalysis(
            pending,
            (recentSameType as SessionForAi[] | null) ?? [],
          );

          if (analysis) {
            const { error: saveAiError } = await supabase
              .from('sessions')
              .update({ ai_analysis: analysis })
              .eq('id', pending.id);

            if (saveAiError) {
              console.warn(
                `[footbar-sync] Error guardando ai_analysis para sesión ${pending.id}:`,
                saveAiError.message,
              );
            } else {
              aiAnalyzedCount += 1;
            }
          }
        }
      }
    } catch (aiErr) {
      console.warn(
        '[footbar-sync] Error durante el auto-análisis IA (sincronización no afectada):',
        aiErr instanceof Error ? aiErr.message : String(aiErr),
      );
    }

    const importedCount = footbarIds.filter((id) => !rpeByFootbarId.has(id)).length;
    const updatedCount = upsertRows.length - importedCount;

    return jsonResponse(
      {
        ok: true,
        synced: upsertRows.length,
        imported: importedCount,
        updated: updatedCount,
        ai_analyzed: aiAnalyzedCount,
        token_refreshed: tokenRefreshed,
        message:
          importedCount > 0
            ? `${importedCount} sesiones nuevas importadas (${upsertRows.length} sincronizadas en total).`
            : `${upsertRows.length} sesiones sincronizadas correctamente desde Footbar (sin sesiones nuevas).`,
      },
      200,
      req,
    );
  } catch (err) {
    if (err instanceof FootbarAuthError) {
      return jsonResponse(
        {
          error: err.message,
          requires_reauth: err.requiresReauth,
        },
        err.status,
        req,
      );
    }

    console.error('[footbar-sync] Error no controlado:', err);
    return jsonResponse(
      {
        error: 'Error interno sincronizando sesiones de Footbar.',
        details: err instanceof Error ? err.message : String(err),
      },
      500,
      req,
    );
  }
});
