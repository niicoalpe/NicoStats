import { handleCorsPreflight, jsonResponse } from '../_shared/cors.ts';
import {
  FOOTBAR_TOKEN_URL,
  type FootbarTokenResponse,
} from '../_shared/footbar.ts';
import { createSupabaseAdmin } from '../_shared/supabaseAdmin.ts';

interface AuthRequestBody {
  code?: string;
  code_verifier?: string;
}

Deno.serve(async (req: Request): Promise<Response> => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (req.method !== 'POST') {
    return jsonResponse(
      { error: 'Método no permitido. Usa POST con { "code": "..." }.' },
      405,
      req,
    );
  }

  try {
    let body: AuthRequestBody;
    try {
      body = await req.json();
    } catch {
      return jsonResponse(
        { error: 'El cuerpo de la petición debe ser un JSON válido.' },
        400,
        req,
      );
    }

    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const codeVerifier =
      typeof body.code_verifier === 'string' ? body.code_verifier.trim() : '';

    if (!code) {
      return jsonResponse(
        { error: 'Falta el parámetro obligatorio "code" de OAuth 2.0.' },
        400,
        req,
      );
    }

    const clientId = Deno.env.get('FOOTBAR_CLIENT_ID');
    const clientSecret = Deno.env.get('FOOTBAR_CLIENT_SECRET');
    const redirectUri = Deno.env.get('FOOTBAR_REDIRECT_URI');

    if (!clientId || !clientSecret || !redirectUri) {
      console.error('[footbar-auth] Faltan secretos de Footbar en Supabase.');
      return jsonResponse(
        {
          error:
            'Configuración incompleta en el servidor: faltan FOOTBAR_CLIENT_ID, FOOTBAR_CLIENT_SECRET o FOOTBAR_REDIRECT_URI.',
        },
        500,
        req,
      );
    }

    // Intercambio del authorization_code por access_token y refresh_token
    const formParams = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    });

    if (codeVerifier) {
      formParams.set('code_verifier', codeVerifier);
    }

    const tokenRes = await fetch(FOOTBAR_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Cache-Control': 'no-cache',
        Accept: 'application/json',
      },
      body: formParams.toString(),
    });

    const rawText = await tokenRes.text();
    let tokenPayload: FootbarTokenResponse & {
      error?: string;
      error_description?: string;
    };

    try {
      tokenPayload = JSON.parse(rawText);
    } catch {
      console.error(
        '[footbar-auth] Respuesta no JSON desde Footbar:',
        tokenRes.status,
        rawText,
      );
      return jsonResponse(
        {
          error: 'Respuesta inesperada al intercambiar el código con Footbar.',
          status: tokenRes.status,
        },
        502,
        req,
      );
    }

    if (!tokenRes.ok || !tokenPayload.access_token || !tokenPayload.refresh_token) {
      console.error('[footbar-auth] Error OAuth de Footbar:', tokenPayload);
      return jsonResponse(
        {
          error:
            tokenPayload.error_description ||
            tokenPayload.error ||
            'Footbar rechazó el código de autorización (recuerda que caduca en 60 segundos).',
          footbar_error: tokenPayload.error ?? null,
        },
        tokenRes.status >= 400 && tokenRes.status < 500 ? 400 : 502,
        req,
      );
    }

    const expiresInSeconds = Number(tokenPayload.expires_in) || 28800; // 8h por defecto
    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();

    const supabase = createSupabaseAdmin();
    const { error: dbError } = await supabase.from('oauth_tokens').upsert(
      {
        id: 1,
        access_token: tokenPayload.access_token,
        refresh_token: tokenPayload.refresh_token,
        expires_at: expiresAt,
        token_type: tokenPayload.token_type ?? 'Bearer',
        scope: tokenPayload.scope ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );

    if (dbError) {
      console.error('[footbar-auth] Error guardando tokens en Supabase:', dbError);
      return jsonResponse(
        {
          error: 'No se pudieron guardar los tokens en la tabla oauth_tokens.',
          details: dbError.message,
        },
        500,
        req,
      );
    }

    // No exponemos access_token ni refresh_token al frontend
    return jsonResponse(
      {
        ok: true,
        message: 'Cuenta de Footbar vinculada correctamente.',
        expires_at: expiresAt,
        token_type: tokenPayload.token_type ?? 'Bearer',
        scope: tokenPayload.scope ?? null,
      },
      200,
      req,
    );
  } catch (err) {
    console.error('[footbar-auth] Error no controlado:', err);
    return jsonResponse(
      {
        error: 'Error interno procesando la autenticación con Footbar.',
        details: err instanceof Error ? err.message : String(err),
      },
      500,
      req,
    );
  }
});
