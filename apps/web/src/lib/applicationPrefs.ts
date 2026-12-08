// Answers the user gives the same way on every application form.
// Stored in profiles.application_prefs and read by the Chrome extension.

export type WorkAuthorization = '' | 'argentina_only' | 'eu_citizen' | 'other'
export type WorkMode = '' | 'remote_only' | 'hybrid_local' | 'relocate'

export interface ApplicationPrefs {
  workAuthorization: WorkAuthorization
  workAuthorizationNotes: string
  workMode: WorkMode
  howHeard: string
  /** "React: 5, TypeScript: 4, Node.js: 3" */
  techYears: string
  /** Share of hands-on work that is front-end, 0-100. */
  frontendPercent: string
  motivations: string[]
  motivationNotes: string
  expectationNotes: string
  gender: string
  pronouns: string
  ethnicity: string
  veteran: string
  disability: string
}

export interface SavedAnswer {
  question: string
  answer: string
  updatedAt: string
}

export const EMPTY_PREFS: ApplicationPrefs = {
  workAuthorization: '',
  workAuthorizationNotes: '',
  workMode: '',
  howHeard: 'LinkedIn',
  techYears: '',
  frontendPercent: '',
  motivations: [],
  motivationNotes: '',
  expectationNotes: '',
  gender: '',
  pronouns: '',
  ethnicity: '',
  veteran: '',
  disability: '',
}

export const WORK_AUTHORIZATION_OPTIONS: { value: WorkAuthorization; label: string }[] = [
  { value: 'argentina_only', label: 'Solo Argentina (para EE.UU. o Europa necesito sponsor)' },
  { value: 'eu_citizen', label: 'Argentina y Unión Europea (pasaporte europeo)' },
  { value: 'other', label: 'Otro (detallalo abajo)' },
]

export const WORK_MODE_OPTIONS: { value: WorkMode; label: string }[] = [
  { value: 'remote_only', label: 'Solo remoto' },
  { value: 'hybrid_local', label: 'Remoto o híbrido en mi ciudad' },
  { value: 'relocate', label: 'Remoto, híbrido o mudarme' },
]

export const MOTIVATION_OPTIONS: { value: string; label: string; prompt: string }[] = [
  { value: 'product', label: 'Producto e impacto', prompt: 'building a product real people use and seeing the impact of my work' },
  { value: 'growth', label: 'Stack y crecimiento técnico', prompt: 'working with a modern stack and learning from senior engineers' },
  { value: 'international', label: 'Equipo internacional', prompt: 'working with international teams' },
  { value: 'stability', label: 'Estabilidad y largo plazo', prompt: 'a long-term place to grow for years, with a good remote culture' },
]

export function normalizePrefs(raw: unknown): ApplicationPrefs {
  const value = raw && typeof raw === 'object' ? (raw as Partial<ApplicationPrefs>) : {}
  return {
    ...EMPTY_PREFS,
    ...value,
    motivations: Array.isArray(value.motivations) ? value.motivations.filter((m) => typeof m === 'string') : [],
  }
}

export function normalizeSavedAnswers(raw: unknown): SavedAnswer[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((item) => item && typeof item.question === 'string' && typeof item.answer === 'string')
    .map((item) => ({ question: item.question, answer: item.answer, updatedAt: item.updatedAt || '' }))
}

/** Same normalisation the extension uses to recognise a repeated question. */
export function questionKey(question: string): string {
  return question
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/^\s*\d+[.)]\s*/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Plain-language summary of the preferences, for the LLM prompt. */
export function describePrefs(prefs: ApplicationPrefs): string {
  const lines: string[] = []
  const auth = {
    argentina_only:
      'Lives in Argentina, Argentine citizen. Authorized to work in Argentina and as a remote contractor from Argentina. Would need visa sponsorship to work physically in the US, EU or any other country.',
    eu_citizen: 'Lives in Argentina. Holds an EU passport: authorized to work in Argentina and in the European Union without sponsorship.',
    other: prefs.workAuthorizationNotes,
    '': '',
  }[prefs.workAuthorization]
  if (auth) lines.push(`Work authorization: ${auth}`)
  const mode = {
    remote_only: 'Only open to fully remote roles. Not willing to relocate or to go to an office.',
    hybrid_local: 'Open to remote, or hybrid if the office is in their city. Not willing to relocate.',
    relocate: 'Open to remote, hybrid or relocating for the right role.',
    '': '',
  }[prefs.workMode]
  if (mode) lines.push(`Work mode: ${mode}`)
  if (prefs.techYears) lines.push(`Years of hands-on experience per technology: ${prefs.techYears}`)
  if (prefs.frontendPercent) lines.push(`Current work split: ${prefs.frontendPercent}% front-end, ${100 - Number(prefs.frontendPercent || 0)}% back-end`)
  const motivations = MOTIVATION_OPTIONS.filter((m) => prefs.motivations.includes(m.value)).map((m) => m.prompt)
  if (motivations.length) lines.push(`What motivates them in a job: ${motivations.join('; ')}`)
  if (prefs.motivationNotes) lines.push(`In their own words, why they would join a company: ${prefs.motivationNotes}`)
  if (prefs.expectationNotes) lines.push(`What they expect from the company and the role: ${prefs.expectationNotes}`)
  return lines.join('\n')
}
