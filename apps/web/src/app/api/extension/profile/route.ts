import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createClient } from '@/utils/supabase/server'
import { normalizePrefs, normalizeSavedAnswers } from '@/lib/applicationPrefs'

// Everything the Chrome extension needs to fill an application form.
// Auth is the regular session cookie: the extension calls this with
// credentials included, so it only works while the user is logged in.
export async function GET() {
  const supabase = createClient(await cookies())
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const [{ data: profile }, { data: search }, { data: resume }] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
    supabase.from('search_profiles').select('title, years_experience, location, llm_provider').eq('user_id', user.id).maybeSingle(),
    supabase.from('resumes').select('file_url, file_name').eq('user_id', user.id).eq('is_active', true).maybeSingle(),
  ])

  let cv: { fileName: string; url: string } | null = null
  if (resume?.file_url) {
    const { data: signed } = await supabase.storage.from('resumes').createSignedUrl(resume.file_url, 300)
    if (signed?.signedUrl) cv = { fileName: resume.file_name || 'CV.pdf', url: signed.signedUrl }
  }

  const firstName = profile?.first_name ?? user.user_metadata?.first_name ?? ''
  const lastName = profile?.last_name ?? user.user_metadata?.last_name ?? ''

  return NextResponse.json({
    firstName,
    lastName,
    fullName: `${firstName} ${lastName}`.trim(),
    email: user.email ?? '',
    phone: profile?.phone ?? '',
    city: profile?.city ?? '',
    country: profile?.country ?? '',
    location: [profile?.city, profile?.country].filter(Boolean).join(', ') || search?.location || '',
    linkedin: profile?.linkedin_url ?? '',
    github: profile?.github_url ?? '',
    portfolio: profile?.portfolio_url ?? '',
    title: search?.title ?? '',
    yearsExperience: search?.years_experience ? String(search.years_experience) : '',
    englishLevel: profile?.english_level ?? '',
    salaryExpectation: profile?.salary_expectation ?? '',
    noticePeriod: profile?.notice_period ?? '',
    coverLetterEs: profile?.cover_letter_es ?? '',
    coverLetterEn: profile?.cover_letter_en ?? '',
    prefs: normalizePrefs(profile?.application_prefs),
    savedAnswers: normalizeSavedAnswers(profile?.saved_answers),
    hasLlm: Boolean(search?.llm_provider),
    cv,
  })
}
