import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

/**
 * Crea un cliente de Supabase con Service Role Key para operaciones de backend
 * (lectura/escritura en `oauth_tokens` y upsert en `sessions` sin restricciones RLS).
 */
export function createSupabaseAdmin(): SupabaseClient {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      'Faltan variables de entorno de Supabase (SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY).',
    );
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
