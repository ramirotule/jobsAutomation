import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createClient } from '@/utils/supabase/server'

// Records an application the user just sent from an external form.
// Idempotent per apply URL so clicking "Registrar" twice does not duplicate it.
export async function POST(request: Request) {
  const supabase = createClient(await cookies())
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const title = String(body.title ?? '').trim().slice(0, 300)
  const company = String(body.company ?? '').trim().slice(0, 200)
  const applyUrl = String(body.applyUrl ?? '').trim().slice(0, 2000)
  if (!title || !applyUrl) {
    return NextResponse.json({ error: 'Faltan el título o el link de la postulación' }, { status: 400 })
  }

  const { data: existing } = await supabase
    .from('applications')
    .select('id')
    .eq('user_id', user.id)
    .eq('apply_url', applyUrl)
    .maybeSingle()
  if (existing) return NextResponse.json({ success: true, id: existing.id, alreadyTracked: true })

  const { data, error } = await supabase
    .from('applications')
    .insert({
      user_id: user.id,
      title,
      company: company || 'Sin empresa',
      apply_url: applyUrl,
      platform: String(body.platform ?? '').slice(0, 100) || null,
      applied_at: new Date().toISOString(),
      status: 'applied',
      currency: 'USD',
      contact_type: 'self_initiated',
    })
    .select('id')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true, id: data.id, alreadyTracked: false })
}
