-- Esquema recomendado para la integración con Footbar en Supabase
-- Ejecuta este script en el SQL Editor de tu proyecto Supabase si aún no tienes estas tablas/columnas.

-- 1. Tabla de tokens OAuth 2.0 (registro único con id = 1 para tu app personal)
CREATE TABLE IF NOT EXISTS public.oauth_tokens (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  token_type TEXT DEFAULT 'Bearer',
  scope TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Proteger oauth_tokens con RLS sin políticas públicas (solo accesible con Service Role Key desde Edge Functions)
ALTER TABLE public.oauth_tokens ENABLE ROW LEVEL SECURITY;

-- 2. Tabla de sesiones (asegura footbar_session_id UNIQUE y campos manuales preservados)
CREATE TABLE IF NOT EXISTS public.sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  footbar_session_id TEXT UNIQUE,
  date DATE NOT NULL,
  title TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'Partido',
  duration_minutes INTEGER DEFAULT 0,
  distance_km NUMERIC(6, 2) DEFAULT 0,
  high_intensity_km NUMERIC(6, 2) DEFAULT 0,
  sprints INTEGER DEFAULT 0,
  max_speed_kmh NUMERIC(5, 1) DEFAULT 0,
  passes INTEGER DEFAULT 0,
  shots INTEGER DEFAULT 0,
  workload_score NUMERIC(6, 1) DEFAULT 0,
  -- Campos manuales que footbar-sync NUNCA sobrescribe:
  opponent TEXT,
  goals INTEGER DEFAULT 0,
  assists INTEGER DEFAULT 0,
  rpe INTEGER CHECK (rpe IS NULL OR (rpe >= 1 AND rpe <= 10)),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Si la tabla sessions ya existía previamente, añade las columnas que puedan faltar:
ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS footbar_session_id TEXT,
  ADD COLUMN IF NOT EXISTS opponent TEXT,
  ADD COLUMN IF NOT EXISTS goals INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS assists INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS rpe INTEGER,
  ADD COLUMN IF NOT EXISTS notes TEXT;

-- Nota: En PostgreSQL, un índice UNIQUE estándar ya permite múltiples NULLs
-- y es obligatorio (sin cláusula WHERE) para que PostgREST pueda usar onConflict: 'footbar_session_id'.
CREATE UNIQUE INDEX IF NOT EXISTS sessions_footbar_session_id_key
  ON public.sessions (footbar_session_id);
