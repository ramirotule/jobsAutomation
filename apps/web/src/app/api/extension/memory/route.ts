import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createClient } from '@/utils/supabase/server'
import { normalizeSavedAnswers, questionKey, type SavedAnswer } from '@/lib/applicationPrefs'

const MAX_SAVED = 300

// Saves the answers the user gave on an application form, so the extension
// can reuse them the next time a similar question shows up.
export async function POST(request: Request) {
  const supabase = createClient(await cookies())
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const now = new Date().toISOString()
  const incoming: SavedAnswer[] = (Array.isArray(body.answers) ? body.answers : [])
    .filter((item: SavedAnswer) => typeof item?.question === 'string' && typeof item?.answer === 'string')
    .map((item: SavedAnswer) => ({
      question: item.question.replace(/\s+/g, ' ').trim().slice(0, 400),
      answer: item.answer.trim().slice(0, 4000),
      updatedAt: now,
    }))
    .filter((item: SavedAnswer) => questionKey(item.question).length > 3 && item.answer)
    .slice(0, 60)
  if (incoming.length === 0) return NextResponse.json({ saved: 0 })

  const { data: profile, error: readError } = await supabase
    .from('profiles')
    .select('saved_answers')
    .eq('id', user.id)
    .maybeSingle()
  if (readError) return NextResponse.json({ error: readError.message }, { status: 500 })

  // Newer answers replace older ones for the same question.
  const byKey = new Map<string, SavedAnswer>()
  for (const item of [...normalizeSavedAnswers(profile?.saved_answers), ...incoming]) {
    byKey.delete(questionKey(item.question))
    byKey.set(questionKey(item.question), item)
  }
  const merged = [...byKey.values()].slice(-MAX_SAVED)

  const { error } = await supabase.from('profiles').update({ saved_answers: merged }).eq('id', user.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ saved: incoming.length, total: merged.length })
}
