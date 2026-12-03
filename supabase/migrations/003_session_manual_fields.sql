-- Añade columnas manuales adicionales para la vista de detalle de sesiones
ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS position TEXT,
  ADD COLUMN IF NOT EXISTS is_starter BOOLEAN,
  ADD COLUMN IF NOT EXISTS surface TEXT;
