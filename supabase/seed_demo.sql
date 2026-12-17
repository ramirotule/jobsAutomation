-- ============================================================
-- Demo account seed / reset for Job Hunter
-- ============================================================
-- Loads mock data for the public demo user only. Safe to run again: it first
-- deletes everything that belongs to that user, so it also works as a reset.
--
-- 1. Create the user in Supabase → Authentication → Users → "Add user"
--    (email + password, "Auto Confirm User" checked).
-- 2. Put the same email below in v_email.
-- 3. Run this file in the SQL editor (it runs as postgres, so RLS does not apply).
-- 4. Set NEXT_PUBLIC_DEMO_EMAIL and NEXT_PUBLIC_DEMO_PASSWORD in Vercel.
--
-- All companies and people below are fictional.
-- ============================================================

DO $$
DECLARE
  v_email   text := 'demo@buscatrabajo.app';   -- ← change to the demo user's email
  v_user    uuid;
  j         uuid[] := ARRAY[]::uuid[];
  v_id      uuid;
  rec       record;
BEGIN
  SELECT id INTO v_user FROM auth.users WHERE lower(email) = lower(v_email);
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'No auth user with email %. Create it first in Authentication → Users.', v_email;
  END IF;

  -- ---------- reset ----------
  DELETE FROM public.applications           WHERE user_id = v_user;
  DELETE FROM public.ignored_jobs           WHERE user_id = v_user;
  DELETE FROM public.ignored_linkedin_posts WHERE user_id = v_user;
  DELETE FROM public.job_posts              WHERE user_id = v_user;
  DELETE FROM public.resumes                WHERE user_id = v_user;
  DELETE FROM public.search_profiles        WHERE user_id = v_user;

  -- ---------- user + profile ----------
  UPDATE auth.users
     SET raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb)
                              || '{"first_name":"Demo","last_name":"Recruiter"}'::jsonb
   WHERE id = v_user;

  INSERT INTO public.profiles (id, first_name, last_name, target_area, target_roles,
                               linkedin_url, github_url, portfolio_url,
                               city, country, english_level, salary_expectation, notice_period)
  VALUES (v_user, 'Demo', 'Recruiter', 'Frontend / Mobile',
          ARRAY['Senior React Developer','React Native Engineer','Frontend Engineer'],
          'https://www.linkedin.com/', 'https://github.com/', 'https://example.com',
          'Buenos Aires', 'Argentina', 'B2', 'USD 5.000/mes', '2 semanas')
  ON CONFLICT (id) DO UPDATE SET
    first_name = EXCLUDED.first_name, last_name = EXCLUDED.last_name,
    target_area = EXCLUDED.target_area, target_roles = EXCLUDED.target_roles,
    linkedin_url = EXCLUDED.linkedin_url, github_url = EXCLUDED.github_url,
    portfolio_url = EXCLUDED.portfolio_url, city = EXCLUDED.city, country = EXCLUDED.country,
    english_level = EXCLUDED.english_level, salary_expectation = EXCLUDED.salary_expectation,
    notice_period = EXCLUDED.notice_period, updated_at = now();

  INSERT INTO public.search_profiles (user_id, name, title, seniority, primary_skills, secondary_skills,
                                      years_experience, target_roles, preferred_modality, location,
                                      languages, min_salary, salary_currency, salary_period,
                                      contract_types, min_score_threshold, alert_score_threshold, is_active)
  VALUES (v_user, 'default', 'Senior React / React Native Developer', 'senior',
          ARRAY['React','React Native','TypeScript','Next.js'],
          ARRAY['Node.js','PostgreSQL','Jest','Redux Toolkit','TanStack Query'],
          7, ARRAY['Senior Frontend Engineer','React Native Engineer','Full Stack Engineer'],
          'remote', 'Buenos Aires, Argentina',
          '[{"lang":"Spanish","level":"native"},{"lang":"English","level":"B2"}]'::jsonb,
          60000, 'USD', 'yearly', ARRAY['fulltime','contract'], 60, 75, true);

  -- ---------- vacancies (with precomputed AI match so no LLM call is needed) ----------
  FOR rec IN
    SELECT * FROM (VALUES
      ('Senior React Native Engineer', 'Nimbus Labs', 'Remote · LATAM', 'remote', 'senior', 60000, 80000,
       ARRAY['React Native','TypeScript','Redux Toolkit','Jest'], ARRAY['Detox','Fastlane'], 'linkedin', 1,
       92, '{"score":92,"pros":["React Native + TypeScript are the core of the role","Remote for LATAM","Seniority matches"],"cons":["Detox E2E not in profile"],"recommendation":"Postular hoy: encaje muy alto."}'),
      ('Frontend Engineer (React / Next.js)', 'Orbita Health', 'Remote · Americas', 'remote', 'senior', 55000, 75000,
       ARRAY['React','Next.js','TypeScript','Testing Library'], ARRAY['GraphQL','Storybook'], 'indeed', 2,
       85, '{"score":85,"pros":["Next.js and TypeScript match","Product team with design system"],"cons":["Mentions GraphQL as a plus"],"recommendation":"Buen encaje; destacar experiencia en design systems."}'),
      ('Mobile Developer – Fintech', 'Pampa Fintech', 'Remote · Argentina', 'remote', 'mid', 40000, 55000,
       ARRAY['React Native','TypeScript','Zustand'], ARRAY['KYC flows','Biometrics'], 'computrabajo', 3,
       80, '{"score":80,"pros":["Fintech mobile experience is a strong signal","Zustand + RN match"],"cons":["Mid-level salary range"],"recommendation":"Postular y negociar por seniority."}'),
      ('Full Stack Engineer (TypeScript)', 'Lumen Commerce', 'Remote · Worldwide', 'remote', 'senior', 70000, 95000,
       ARRAY['TypeScript','Node.js','React','PostgreSQL'], ARRAY['AWS','Terraform'], 'linkedin', 4,
       74, '{"score":74,"pros":["Full stack TypeScript fits","Worldwide remote"],"cons":["Heavy AWS infra expected"],"recommendation":"Postular resaltando backend con PostgreSQL."}'),
      ('Senior Frontend Developer', 'Kiwi Learning', 'Remote · Spain (LATAM ok)', 'remote', 'senior', 50000, 65000,
       ARRAY['React','TypeScript','CSS','Accessibility'], ARRAY['Vue'], 'glassdoor', 6,
       70, '{"score":70,"pros":["Accessibility focus matches","EdTech product"],"cons":["Spanish timezone overlap required"],"recommendation":"Encaje correcto; confirmar horario."}'),
      ('React Developer – Travel Platform', 'Brava Travel', 'Hybrid · Buenos Aires', 'hybrid', 'mid', 35000, 45000,
       ARRAY['React','JavaScript','REST'], ARRAY['Next.js'], 'computrabajo', 8,
       58, '{"score":58,"pros":["React stack matches"],"cons":["Hybrid, not fully remote","Below salary target"],"recommendation":"Baja prioridad."}'),
      ('Staff Mobile Engineer', 'Delta Mobility', 'Remote · US time zones', 'remote', 'staff', 110000, 140000,
       ARRAY['React Native','Swift','Kotlin','System design'], ARRAY['Expo'], 'linkedin', 9,
       63, '{"score":63,"pros":["React Native core","Very high salary range"],"cons":["Staff level expects native iOS/Android depth"],"recommendation":"Postular solo si hay recruiter de contacto."}'),
      ('Frontend Engineer – Data Viz', 'Cobalt Analytics', 'Remote · LATAM', 'remote', 'senior', 60000, 78000,
       ARRAY['React','TypeScript','D3','Recharts'], ARRAY['WebGL'], 'indeed', 11,
       77, '{"score":77,"pros":["Charts and dashboards experience","Remote LATAM"],"cons":["D3 depth required"],"recommendation":"Postular con ejemplos de dashboards."}')
    ) AS t(title, company, location, modality, seniority, smin, smax, req, nice, source, days_ago, score, result)
  LOOP
    INSERT INTO public.job_posts (user_id, external_id, title, company, description, location, modality, seniority,
                                  salary_min, salary_max, salary_currency, salary_period,
                                  required_skills, nice_to_have_skills, apply_url, posted_at,
                                  is_active, source, match_score, match_result)
    VALUES (v_user, 'demo-' || md5(rec.company), rec.title, rec.company,
            'Vacante de ejemplo para la demo. ' || rec.company || ' busca ' || rec.title ||
            ' para su equipo de producto. Stack: ' || array_to_string(rec.req, ', ') || '.',
            rec.location, rec.modality, rec.seniority, rec.smin, rec.smax, 'USD', 'yearly',
            rec.req, rec.nice, 'https://example.com/jobs/' || md5(rec.company),
            now() - make_interval(days => rec.days_ago), true, rec.source, rec.score, rec.result::jsonb)
    RETURNING id INTO v_id;
    j := j || v_id;
  END LOOP;

  -- ---------- applications across every board column ----------
  INSERT INTO public.applications (user_id, job_id, title, company, location, apply_url, applied_at, status,
                                   platform, salary_expectation, salary_offered, currency, notes,
                                   recruiter_name, contact_email, contact_type, next_step, next_step_date)
  VALUES
    (v_user, j[1], 'Senior React Native Engineer', 'Nimbus Labs', 'Remote · LATAM', 'https://example.com/jobs/1',
     now() - interval '1 day', 'applied', 'LinkedIn', 70000, NULL, 'USD', 'Postulé con el CV mobile.',
     NULL, NULL, 'self_initiated', 'Esperar respuesta', (now() + interval '5 days')::date),
    (v_user, j[2], 'Frontend Engineer (React / Next.js)', 'Orbita Health', 'Remote · Americas', 'https://example.com/jobs/2',
     now() - interval '4 days', 'screening', 'Indeed', 65000, NULL, 'USD', 'Call con talent el jueves.',
     'Laura Pérez', 'talent@orbita.example', 'self_initiated', 'Screening call', (now() + interval '2 days')::date),
    (v_user, j[3], 'Mobile Developer – Fintech', 'Pampa Fintech', 'Remote · Argentina', 'https://example.com/jobs/3',
     now() - interval '9 days', 'interview', 'Computrabajo', 50000, NULL, 'USD', 'Entrevista técnica: live coding en RN.',
     'Martín Gómez', 'martin@pampa.example', 'recruiter_initiated', 'Entrevista técnica', (now() + interval '3 days')::date),
    (v_user, j[8], 'Frontend Engineer – Data Viz', 'Cobalt Analytics', 'Remote · LATAM', 'https://example.com/jobs/8',
     now() - interval '15 days', 'offer', 'Indeed', 70000, 72000, 'USD', 'Oferta recibida, revisar beneficios.',
     'Sofía Ruiz', 'sofia@cobalt.example', 'self_initiated', 'Responder oferta', (now() + interval '4 days')::date),
    (v_user, j[6], 'React Developer – Travel Platform', 'Brava Travel', 'Hybrid · Buenos Aires', 'https://example.com/jobs/6',
     now() - interval '20 days', 'rejected', 'Computrabajo', 45000, NULL, 'USD', 'Buscaban presencial 3 días.',
     NULL, NULL, 'self_initiated', NULL, NULL),
    (v_user, NULL, 'Senior Frontend Engineer', 'Faro Media', 'Remote', 'https://example.com/jobs/faro',
     now() - interval '30 days', 'ghosted', 'Referido', 60000, NULL, 'USD', 'Sin respuesta después de la primera entrevista.',
     'Diego Sosa', NULL, 'recruiter_initiated', NULL, NULL),
    (v_user, NULL, 'React Native Developer', 'Atlas Logistics', 'Remote · LATAM', 'https://example.com/jobs/atlas',
     now() - interval '2 days', 'applied', 'Sitio de la empresa', 55000, NULL, 'USD', 'Formulario con preguntas sobre New Architecture.',
     NULL, NULL, 'self_initiated', NULL, NULL);

  RAISE NOTICE 'Demo data loaded for % (%).', v_email, v_user;
END $$;
