-- Asegurar columnas raw_json y ai_analysis en public.sessions para análisis IA y métricas reales
ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS raw_json JSONB,
  ADD COLUMN IF NOT EXISTS ai_analysis JSONB;

-- Mantener permisos explícitos para PostgREST
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.sessions TO anon, authenticated;

-- Recargar caché de esquema de PostgREST
NOTIFY pgrst, 'reload schema';
