import { getDashboardStats, getJobPosts } from '@/lib/supabase'
import { createClient } from '@/utils/supabase/server'
import { cookies } from 'next/headers'
import Link from 'next/link'
import { Bell, BriefcaseBusiness, MessageSquareText, Send, type LucideIcon } from 'lucide-react'
import { comparePriority, regionOf, verdictOf, REGION_LABELS, VERDICT_STYLES } from '@/lib/verdict'

// Force re-render on every request so stats always reflect latest DB data
export const dynamic = 'force-dynamic'

export default async function DashboardPage() {
  const cookieStore = await cookies()
  const supabaseServer = createClient(cookieStore)
  
  const [stats, todayJobs] = await Promise.all([
    getDashboardStats(supabaseServer).catch(() => null),
    getJobPosts({ search: undefined }, 0, 60, supabaseServer).catch(() => ({ data: [], total: 0 })),
  ])

  // Best opportunities first: Argentina, then LatAm, by match score. Skips the
  // ones the AI match already marked as not worth applying to.
  const priority = [...todayJobs.data]
    .filter((job) => verdictOf(job) !== 'No aplicar')
    .sort(comparePriority)
    .slice(0, 6)

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <div className="max-w-7xl mx-auto px-4 py-5 lg:py-10">

        {/* Header */}
        <div className="mb-6">
          <h1 className="text-2xl lg:text-3xl font-bold text-gray-900 dark:text-gray-100">Dashboard</h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1 text-sm">Gestión centralizada de tu búsqueda de empleo</p>
        </div>

        {/* Vacantes stats */}
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Vacantes</p>
        <div className="grid grid-cols-3 gap-3 mb-5">
          <StatCard label="Total"      value={stats?.total    ?? '—'} color="text-gray-900 dark:text-gray-100" />
          <StatCard label="Hoy"        value={stats?.todayNew ?? '—'} color="text-primary-600" />
          <StatCard label="Esta sem."  value={stats?.weekNew  ?? '—'} color="text-indigo-600" />
        </div>

        {/* Postulaciones stats */}
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Postulaciones</p>
        <div className="grid grid-cols-3 lg:grid-cols-6 gap-3 mb-8">
          <StatCard label="Postulé"    value={stats?.applied   ?? '—'} color="text-gray-900 dark:text-gray-100" />
          <StatCard label="Revisión"   value={stats?.screening ?? '—'} color="text-yellow-600" />
          <StatCard label="Entrevista" value={stats?.interview ?? '—'} color="text-purple-600" />
          <StatCard label="Oferta"     value={stats?.offer     ?? '—'} color="text-green-600" />
          <StatCard label="Rechazado"  value={stats?.rejected  ?? '—'} color="text-red-500" />
          <StatCard label="Ghosteado"  value={stats?.ghosted   ?? '—'} color="text-gray-400" />
        </div>

        {/* Para aplicar */}
        {priority.length > 0 && (
          <section className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-4 lg:p-5 mb-6">
            <div className="flex items-baseline justify-between gap-3 mb-3">
              <h2 className="font-heading text-lg font-semibold text-gray-900 dark:text-gray-100">Para aplicar</h2>
              <Link href="/vacantes" className="text-sm text-primary-700 dark:text-primary-300 hover:underline">
                Ver todas
              </Link>
            </div>
            <ul className="divide-y divide-gray-100 dark:divide-gray-800">
              {priority.map(job => {
                const verdict = verdictOf(job)
                const region = regionOf(job)
                return (
                  <li key={job.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">{job.title}</p>
                      <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                        {job.company}{region !== 'otra' ? ` · ${REGION_LABELS[region]}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {verdict && (
                        <span className={`hidden sm:inline text-[11px] font-semibold px-2 py-0.5 rounded-full ${VERDICT_STYLES[verdict]}`}>
                          {verdict}
                        </span>
                      )}
                      {job.applyUrl && (
                        <a href={job.applyUrl} target="_blank" rel="noopener noreferrer"
                          className="text-xs bg-primary-600 text-white px-3 py-1.5 rounded-lg hover:bg-primary-700 transition-colors">
                          Aplicar
                        </a>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        {/* Quick nav */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <NavCard href="/vacantes"      title="Vacantes"      description="Buscar en LinkedIn, Himalayas y más" icon={BriefcaseBusiness} cta="Buscar" />
          <NavCard href="/buscar-empleo" title="Posts"         description="Posts de LinkedIn, sin Brasil"       icon={MessageSquareText} cta="Buscar" />
          <NavCard href="/postulaciones" title="Postulaciones" description="Tablero de tus postulaciones"        icon={Send}              cta="Ver tablero" />
          <NavCard href="/configuracion" title="Alertas"       description="Notificaciones por email"            icon={Bell}              cta="Configurar" />
        </div>

      </div>
    </div>
  )
}

function StatCard({ label, value, color }: { label: string; value: number | string; color: string }) {
  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-3 lg:p-5">
      <p className={`text-3xl lg:text-4xl font-bold ${color}`}>{value}</p>
      <p className="text-xs lg:text-sm text-gray-500 dark:text-gray-400 mt-1">{label}</p>
    </div>
  )
}

function NavCard({ href, title, description, icon, cta }: {
  href: string; title: string; description: string; icon: LucideIcon; cta: string
}) {
  const Icon = icon
  return (
    <Link href={href} className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-4 hover:shadow-md hover:border-primary-200 dark:hover:border-primary-800 transition-all group">
      <Icon className="size-5 mb-3 text-primary-600 dark:text-primary-400" strokeWidth={1.75} />
      <h2 className="font-semibold text-sm text-gray-900 dark:text-gray-100 group-hover:text-primary-700 transition-colors">{title}</h2>
      <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 mb-3">{description}</p>
      <span className="text-xs text-primary-700 dark:text-primary-300 font-medium">{cta} →</span>
    </Link>
  )
}
