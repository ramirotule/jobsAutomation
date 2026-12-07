// ============================================================
// Region / language screening for search results.
// Goal: keep Argentina and LatAm opportunities, drop anything written in
// Portuguese or aimed only at Brazil. Mirrors the rules in
// services/jobspy-api/main.py (_is_portuguese / _brazil_only) — keep both in sync.
// ============================================================

export type Region = 'argentina' | 'latam' | 'brazil' | 'unknown'

export interface RegionVerdict {
  region: Region
  /** True when the item should not be shown at all. */
  hidden: boolean
  /** Short Spanish label for the UI, only set when hidden. */
  reason?: string
}

// Words that exist in Portuguese but not in Spanish or English. Accents matter
// here ("experiência" is Portuguese, "experiencia" is Spanish), so these run on
// the original text, not on an accent-stripped copy.
const PORTUGUESE_MARKERS: RegExp[] = [
  /\bvocê/i,
  /\bnão\b/i,
  /ção\b/i,
  /ções\b/i,
  /\btambém\b/i,
  /\bconhecimentos?\b/i,
  /\bexperiência\b/i,
  /\bdesenvolv/i,
  /\bvagas?\b/i,
  /\bbenefícios\b/i,
  /\boportunidade\b/i,
  /\btrabalho\b/i,
  /\bpessoas?\b/i,
  /\bequipe\b/i,
  /\bsalário\b/i,
  /\binglês\b/i,
  /\banos de\b/i,
  /\bsênior\b/i,
  /\bpleno\b/i,
  /\bengenheir[oa]\b/i,
]

const ARGENTINA =
  /\b(argentina|argentino|argentinos|buenos aires|caba|cordoba|rosario|mendoza|la pampa|santa fe|tucuman|neuquen|mar del plata)\b/
const LATAM =
  /\b(latam|latin america|latin american|latinoamerica|america latina|hispanoamerica|south america|sudamerica|americas|uruguay|chile|paraguay|bolivia|peru|ecuador|colombia|venezuela|mexico|costa rica|panama|guatemala|el salvador|honduras|nicaragua|republica dominicana|dominican republic|puerto rico|cuba)\b/
const BRAZIL =
  /\b(brazil|brasil|brazilian|brasileiro|brasileira|sao paulo|rio de janeiro|belo horizonte|curitiba|porto alegre|florianopolis|brasilia|recife|campinas|clt)\b/

function stripAccents(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

export function isPortuguese(text: string): boolean {
  const sample = text.slice(0, 6000)
  let hits = 0
  for (const marker of PORTUGUESE_MARKERS) {
    if (marker.test(sample) && ++hits >= 3) return true
  }
  return false
}

export function screenRegion(text: string): RegionVerdict {
  if (isPortuguese(text)) {
    return { region: 'brazil', hidden: true, reason: 'En portugués' }
  }

  const plain = stripAccents(text.slice(0, 8000))
  if (ARGENTINA.test(plain)) return { region: 'argentina', hidden: false }
  if (LATAM.test(plain)) return { region: 'latam', hidden: false }
  if (BRAZIL.test(plain)) return { region: 'brazil', hidden: true, reason: 'Solo Brasil' }
  return { region: 'unknown', hidden: false }
}

/** Splits a list into what stays visible and what is hidden by region/language. */
export function splitByRegion<T>(items: T[], getText: (item: T) => string): { kept: T[]; hidden: T[] } {
  const kept: T[] = []
  const hidden: T[] = []
  for (const item of items) {
    ;(screenRegion(getText(item)).hidden ? hidden : kept).push(item)
  }
  return { kept, hidden }
}
