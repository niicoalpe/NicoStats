-- Columnas adicionales de Footbar para la Carta FIFA (velocidad de tiro y posesión)
ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS max_shot_speed_kmh NUMERIC(5, 1) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS time_with_ball_seconds INTEGER DEFAULT 0;

-- Tabla de objetivos personales (si aún no existe)
CREATE TABLE IF NOT EXISTS public.goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  metric TEXT NOT NULL DEFAULT 'distance_km',
  period TEXT NOT NULL DEFAULT 'monthly',
  target_value NUMERIC(10, 2) NOT NULL DEFAULT 0,
  current_value NUMERIC(10, 2),
  unit TEXT DEFAULT '',
  deadline DATE,
  status TEXT NOT NULL DEFAULT 'active',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Añadir columnas opcionales si la tabla goals ya existía con otro subconjunto
ALTER TABLE public.goals
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS metric TEXT DEFAULT 'distance_km',
  ADD COLUMN IF NOT EXISTS period TEXT DEFAULT 'monthly',
  ADD COLUMN IF NOT EXISTS unit TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS deadline DATE,
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.goals ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'goals' AND policyname = 'Permitir lectura de objetivos'
  ) THEN
    CREATE POLICY "Permitir lectura de objetivos" ON public.goals FOR SELECT USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'goals' AND policyname = 'Permitir insertar objetivos'
  ) THEN
    CREATE POLICY "Permitir insertar objetivos" ON public.goals FOR INSERT WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'goals' AND policyname = 'Permitir actualizar objetivos'
  ) THEN
    CREATE POLICY "Permitir actualizar objetivos" ON public.goals FOR UPDATE USING (true);
  END IF;
END $$;
