// ============================================================
// Verdict and region for a vacancy, the way buscajobs labelled them:
// Aplicá / Dudoso / No aplicar, with Argentina ranked before LatAm.
// ============================================================

import { screenRegion } from '@/lib/regionFilter'

export type Verdict = 'Aplicá' | 'Dudoso' | 'No aplicar'
export type JobRegion = 'argentina' | 'latam' | 'otra'

export const VERDICT_STYLES: Record<Verdict, string> = {
  Aplicá: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  Dudoso: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  'No aplicar': 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200',
}

export const REGION_LABELS: Record<JobRegion, string> = {
  argentina: 'Argentina',
  latam: 'LATAM',
  otra: 'Global',
}

const REGION_RANK: Record<JobRegion, number> = { argentina: 0, latam: 1, otra: 2 }

interface VerdictInput {
  title: string
  location?: string | null
  matchScore?: number | null
}

// Labels such as "LATAM (incluye Argentina)" name Argentina but are open to
// the whole region, so a LatAm mention in the location wins.
const LATAM_LOCATION = /latam|latin america|latinoam[eé]rica|am[eé]rica latina|south america/i // LatAm country names are handled by screenRegion

export function regionOf(job: VerdictInput): JobRegion {
  if (LATAM_LOCATION.test(job.location ?? '')) return 'latam'
  const region = screenRegion(`${job.location ?? ''} ${job.title}`).region
  return region === 'argentina' || region === 'latam' ? region : 'otra'
}

/** Null while the AI match has not scored the vacancy yet. */
export function verdictOf(job: VerdictInput): Verdict | null {
  const score = job.matchScore
  if (score == null || score < 0) return null
  if (score < 50) return 'No aplicar'
  // A strong match outside Argentina/LatAm still needs a check on hiring from Argentina.
  if (score >= 70 && regionOf(job) !== 'otra') return 'Aplicá'
  return 'Dudoso'
}

/** Argentina first, then LatAm, then the rest; best score first inside each group. */
export function comparePriority(a: VerdictInput, b: VerdictInput): number {
  return (
    REGION_RANK[regionOf(a)] - REGION_RANK[regionOf(b)] ||
    (b.matchScore ?? -1) - (a.matchScore ?? -1)
  )
}
