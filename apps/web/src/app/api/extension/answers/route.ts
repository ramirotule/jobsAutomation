import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createClient } from '@/utils/supabase/server'
import { generateText, parseJsonReply, resolveLlmCredentials } from '@/lib/llm'
import { describePrefs, normalizePrefs, normalizeSavedAnswers } from '@/lib/applicationPrefs'

export const maxDuration = 60

interface Question {
  id: string
  label: string
  /** Present for radio buttons, selects and checkboxes: the answer must be one of them. */
  options?: string[]
  /** "number" when the field only accepts a number. */
  kind?: string
}

// Drafts answers for the questions of an application form the extension could
// not fill on its own, using the user's CV, preferences and past answers.
// Drafts are for review: the extension never submits.
export async function POST(request: Request) {
  const supabase = createClient(await cookies())
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const questions: Question[] = (Array.isArray(body.questions) ? body.questions : [])
    .filter((q: Question) => q?.id && q?.label)
    .slice(0, 25)
    .map((q: Question) => ({
      id: String(q.id),
      label: String(q.label).slice(0, 400),
      options: Array.isArray(q.options) ? q.options.map((o) => String(o).slice(0, 200)).slice(0, 40) : undefined,
      kind: q.kind === 'number' ? 'number' : undefined,
    }))
  if (questions.length === 0) return NextResponse.json({ answers: {} })

  const [{ data: search }, { data: resume }, { data: profile }] = await Promise.all([
    supabase.from('search_profiles').select('*').eq('user_id', user.id).maybeSingle(),
    supabase.from('resumes').select('raw_text').eq('user_id', user.id).eq('is_active', true).maybeSingle(),
    supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
  ])

  const credentials = resolveLlmCredentials(search)
  if (!credentials) {
    return NextResponse.json({ error: 'Configurá un proveedor de IA y su key en Perfil → Tokens' }, { status: 402 })
  }
  if (!resume?.raw_text) {
    return NextResponse.json({ error: 'Cargá el texto de tu CV en Perfil → Mi CV' }, { status: 400 })
  }

  const facts = [
    profile?.city || profile?.country ? `Location: ${[profile?.city, profile?.country].filter(Boolean).join(', ')}` : '',
    profile?.english_level ? `English level: ${profile.english_level}` : '',
    profile?.salary_expectation ? `Salary expectation: ${profile.salary_expectation}` : '',
    profile?.notice_period ? `Availability to start: ${profile.notice_period}` : '',
    search?.years_experience ? `Total years of professional experience: ${search.years_experience}` : '',
    describePrefs(normalizePrefs(profile?.application_prefs)),
  ].filter(Boolean).join('\n')

  // Recent past answers show the candidate's voice and their usual choices.
  const examples = normalizeSavedAnswers(profile?.saved_answers)
    .slice(-25)
    .map((item) => `Q: ${item.question}\nA: ${item.answer.slice(0, 600)}`)
    .join('\n\n')

  const language = body.language === 'es' ? 'Spanish' : 'English'
  const prompt = `You are helping a candidate fill in a job application form. Answer as the candidate, in first person, in ${language}.

RULES:
- Use ONLY facts from the CV, the candidate facts and the past answers below. Never invent employers, dates, numbers, skills or achievements.
- Questions with OPTIONS: answer with one option copied exactly as written. If the facts do not settle it, answer "".
- Questions marked NUMBER: answer with digits only. For years of experience with a technology, use the facts or the CV; if the technology never appears in either, answer "0".
- Motivation questions ("why this role/company", "what do you expect", "why do you want to work here"): connect what the candidate values with something concrete from the job text. Do not flatter, no clichés like "passionate" or "excited", no greetings.
- Open questions: 2 to 5 sentences, concrete, no bullet lists unless asked.
- If nothing in the material answers a question, answer "" so the candidate writes it.

CANDIDATE FACTS:
${facts || '(none)'}

PAST ANSWERS BY THE CANDIDATE:
${examples || '(none)'}

CANDIDATE CV:
${resume.raw_text.slice(0, 12000)}

JOB (page text, may be partial):
${String(body.jobText ?? '').slice(0, 6000)}

QUESTIONS:
${questions
  .map((q) => `[${q.id}] ${q.label}${q.kind === 'number' ? ' (NUMBER)' : ''}${q.options?.length ? `\n  OPTIONS: ${q.options.map((o) => `"${o}"`).join(' | ')}` : ''}`)
  .join('\n')}

Respond ONLY with valid JSON, no markdown: { "answers": { "<question id>": "<answer>" } }`

  try {
    const reply = parseJsonReply<{ answers?: Record<string, unknown> }>(await generateText(credentials, prompt))
    const answers: Record<string, string> = {}
    for (const question of questions) {
      const raw = reply.answers?.[question.id]
      const value = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : ''
      if (!value) continue
      if (question.options?.length && !question.options.includes(value)) continue
      if (question.kind === 'number' && !/^\d+([.,]\d+)?$/.test(value)) continue
      answers[question.id] = value
    }
    return NextResponse.json({ answers })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error generando respuestas'
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
