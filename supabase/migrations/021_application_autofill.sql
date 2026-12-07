-- Migration 021: datos personales para la postulación asistida
--
-- La extensión de Chrome (extension/) completa formularios de postulación con
-- estos campos. Todos son opcionales: lo que esté vacío simplemente no se llena.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS country TEXT,
  ADD COLUMN IF NOT EXISTS english_level TEXT,
  ADD COLUMN IF NOT EXISTS salary_expectation TEXT,
  ADD COLUMN IF NOT EXISTS notice_period TEXT;
