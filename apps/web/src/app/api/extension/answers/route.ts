import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createClient } from '@/utils/supabase/server'
import { generateText, parseJsonReply, resolveLlmCredentials } from '@/lib/llm'

export const maxDuration = 60

interface Question {
  id: string
  label: string
}

// Drafts answers for the open questions of an application form, using the
// user's own CV and LLM key. Drafts are for review: the extension never submits.
export async function POST(request: Request) {
  const supabase = createClient(await cookies())
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const questions: Question[] = (Array.isArray(body.questions) ? body.questions : [])
    .filter((q: Question) => q?.id && q?.label)
    .slice(0, 12)
    .map((q: Question) => ({ id: String(q.id), label: String(q.label).slice(0, 400) }))
  if (questions.length === 0) return NextResponse.json({ answers: {} })

  const [{ data: search }, { data: resume }] = await Promise.all([
    supabase.from('search_profiles').select('*').eq('user_id', user.id).maybeSingle(),
    supabase.from('resumes').select('raw_text').eq('user_id', user.id).eq('is_active', true).maybeSingle(),
  ])

  const credentials = resolveLlmCredentials(search)
  if (!credentials) {
    return NextResponse.json({ error: 'Configurá un proveedor de IA y su key en Perfil → Tokens' }, { status: 402 })
  }
  if (!resume?.raw_text) {
    return NextResponse.json({ error: 'Cargá el texto de tu CV en Perfil → Mi CV' }, { status: 400 })
  }

  const language = body.language === 'es' ? 'Spanish' : 'English'
  const prompt = `You are helping a candidate fill in a job application form. Write each answer in first person, in ${language}, as the candidate.

RULES:
- Use ONLY facts found in the CV below. Never invent employers, dates, numbers, skills or achievements.
- If the CV does not contain what a question asks for, answer with an empty string so the candidate writes it.
- Keep answers concrete and short: 2 to 5 sentences, no greetings, no bullet lists unless the question asks for a list.

CANDIDATE CV:
${resume.raw_text.slice(0, 12000)}

JOB (page text, may be partial):
${String(body.jobText ?? '').slice(0, 5000)}

QUESTIONS:
${questions.map((q) => `[${q.id}] ${q.label}`).join('\n')}

Respond ONLY with valid JSON, no markdown: { "answers": { "<question id>": "<answer>" } }`

  try {
    const reply = parseJsonReply<{ answers?: Record<string, string> }>(await generateText(credentials, prompt))
    const answers: Record<string, string> = {}
    for (const question of questions) {
      const value = reply.answers?.[question.id]
      if (typeof value === 'string' && value.trim()) answers[question.id] = value.trim()
    }
    return NextResponse.json({ answers })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error generando respuestas'
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
