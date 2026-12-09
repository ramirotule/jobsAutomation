-- Migration 023: nota para solicitudes de conexión de LinkedIn (Kit de postulación)

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS connect_note_es TEXT,
  ADD COLUMN IF NOT EXISTS connect_note_en TEXT;
