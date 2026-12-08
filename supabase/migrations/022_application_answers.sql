-- Migration 022: respuestas para la postulación asistida
--
-- application_prefs: lo que la persona contesta siempre igual (permiso de
--   trabajo, modalidad, años por tecnología, motivación, datos demográficos).
-- saved_answers: preguntas que ya contestó en otros formularios, guardadas
--   desde la extensión, para reutilizarlas cuando aparece una pregunta parecida.
--   Formato: [{ "question": "...", "answer": "...", "updatedAt": "..." }]

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS application_prefs JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS saved_answers JSONB NOT NULL DEFAULT '[]'::jsonb;
