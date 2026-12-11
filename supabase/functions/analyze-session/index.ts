import { handleCorsPreflight, jsonResponse } from '../_shared/cors.ts';
import {
  generateSessionAiAnalysis,
  resolveNormalizedSessionType,
  type SessionForAi,
} from '../_shared/gemini.ts';
import { createSupabaseAdmin } from '../_shared/supabaseAdmin.ts';

Deno.serve(async (req: Request): Promise<Response> => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (req.method !== 'POST') {
    return jsonResponse(
      { ok: false, error: 'Método no permitido. Usa POST con { sessionId }.' },
      405,
      req,
    );
  }

  try {
    let body: { sessionId?: string } = {};
    try {
      body = await req.json();
    } catch {
      return jsonResponse(
        { ok: false, error: 'Cuerpo JSON inválido. Envía { "sessionId": "..." }.' },
        400,
        req,
      );
    }

    const sessionId =
      typeof body?.sessionId === 'string' ? body.sessionId.trim() : '';
    if (!sessionId) {
      return jsonResponse(
        { ok: false, error: 'Falta el parámetro obligatorio sessionId.' },
        400,
        req,
      );
    }

    const supabase = createSupabaseAdmin();

    // 1. Leer la sesión actualizada
    const { data: session, error: sessionError } = await supabase
      .from('sessions')
      .select('*')
      .eq('id', sessionId)
      .maybeSingle<SessionForAi>();

    if (sessionError) {
      console.error('[analyze-session] Error leyendo sesión:', sessionError);
      return jsonResponse(
        {
          ok: false,
          error: 'No se pudo consultar la sesión en Supabase.',
          details: sessionError.message,
        },
        500,
        req,
      );
    }

    if (!session) {
      return jsonResponse(
        { ok: false, error: 'Sesión no encontrada.' },
        404,
        req,
      );
    }

    // 2. Leer las últimas 5 sesiones anteriores del mismo tipo como contexto
    const sessionType = resolveNormalizedSessionType(session);
    let recentQuery = supabase
      .from('sessions')
      .select(
        'id, date, title, type, duration_minutes, distance_km, high_intensity_km, sprints, max_speed_kmh, max_shot_speed_kmh, time_with_ball_seconds, passes, shots, workload_score, opponent, position, is_starter, surface, goals, assists, rpe, notes',
      )
      .eq('type', sessionType)
      .neq('id', sessionId);
    if (session.date) {
      recentQuery = recentQuery.lte('date', session.date);
    }
    const { data: recentSameType, error: recentError } = await recentQuery
      .order('date', { ascending: false })
      .limit(5);

    if (recentError) {
      console.warn(
        '[analyze-session] No se pudieron leer sesiones recientes de contexto:',
        recentError.message,
      );
    }

    // 3. Ejecutar análisis IA con Gemini + cálculo determinista de real_metrics
    const analysis = await generateSessionAiAnalysis(
      session,
      (recentSameType as SessionForAi[] | null) ?? [],
    );

    if (!analysis) {
      return jsonResponse(
        {
          ok: false,
          error:
            'No se pudo generar el análisis IA. Verifica que GEMINI_API_KEY esté configurada en Supabase.',
        },
        503,
        req,
      );
    }

    // 4. Guardar ai_analysis en Supabase
    const { error: updateError } = await supabase
      .from('sessions')
      .update({ ai_analysis: analysis })
      .eq('id', sessionId);

    if (updateError) {
      console.error('[analyze-session] Error guardando ai_analysis:', updateError);
      return jsonResponse(
        {
          ok: false,
          error: 'El análisis se generó pero no se pudo guardar en Supabase.',
          details: updateError.message,
        },
        500,
        req,
      );
    }

    return jsonResponse(
      {
        ok: true,
        sessionId,
        ai_analysis: analysis,
      },
      200,
      req,
    );
  } catch (err) {
    console.error('[analyze-session] Error no controlado:', err);
    return jsonResponse(
      {
        ok: false,
        error: 'Error interno al analizar la sesión con IA.',
        details: err instanceof Error ? err.message : String(err),
      },
      500,
      req,
    );
  }
});
