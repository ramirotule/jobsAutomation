// ============================================================
// Keeps only LinkedIn posts where someone is hiring. Hides posts where a
// person shows off a project ("hice una app…") or is looking for a job
// ("open to work"). Spanish and English, run on accent-free lowercase text.
// ============================================================

export type PostIntent = 'hiring' | 'seeker' | 'showcase' | 'other'

// Strong: someone explicitly hiring or asking people to apply.
const HIRING: RegExp[] = [
  /\b(estamos|seguimos|nos encontramos|me encuentro|estoy) (buscando|en (la )?busqueda de) (un|una|uno|dos|tres|perfiles?|personas?|talentos?|devs?|desarrollador|desarrolladora|desarrolladores|programador|ingenier|frontend|front end|backend|fullstack|full stack|mobile|react|engineers?|developers?|alguien)/,
  /\b(nos encontramos|estamos) en (plena )?busqueda\b/,
  /\bbusqueda (activa|abierta)\b|#busquedas? ?it\b|\bbusquedas (que (estoy|estamos|tenemos)|activas|abiertas)\b/,
  /\bestamos contratando\b|\bnueva (oportunidad|busqueda)\b/,
  /\b(empresa|compania|startup|cliente|equipo)\b[^.]{0,80}\bbusca (un|una|un\(a\)|una?\/o|perfiles?|talento|devs?|desarrollador|desarrolladora|ingenier|programador|engineer|developer|senior|semi ?senior|ssr|junior)/,
  /\bsumate\b|\bsumarse a (nuestro|el) equipo\b|\bse sume a (nuestro|el) equipo\b/,
  /\bpostula(te|r|ciones)\b|\bpostulen\b/,
  /\b(envia|enviar|envianos|mandame|mandanos|dejame|dejanos|compartime|comparti) (tu|el|su) (cv|curriculum)\b/,
  /\bwe('| a)re hiring\b|#hiring\b|\bis hiring\b|\bnow hiring\b|\bhiring now\b|\bhiring ?:|\bi('| a)m hiring\b/,
  /\b(we are|we're|i am|i'm|currently|actively) (looking for|looking to (add|hire|grow)|seeking|searching for) (a|an|two|three|the|senior|mid|junior|talented|experienced|\d)/,
  /\b(we are|we're) looking to (add|hire|grow)\b/,
  /\bjoin (our|the) team\b/,
  /\b(open|new) (role|roles|position|positions)\b|\b(international|job) opportunity\b/,
  /\b(send|share|dm) (me |us )?(your )?(cv|resume)\b/,
  /\b(apply here|apply now|how to apply|link to apply)\b/,
]

// Weak: words that show up in job ads but also in posts about the job market.
const HIRING_WEAK: RegExp[] = [
  /\bbuscamos\b/,
  /\b(vacante|vacantes|posicion abierta|posiciones abiertas|oportunidad laboral|propuesta laboral)\b/,
  /\b(requisitos|responsabilidades|funciones)\b/,
  /\b(que ofrecemos|ofrecemos|beneficios|relacion de dependencia)\b/,
  /\b(remuneracion|salario|sueldo|pago en (usd|dolares))\b/,
  /\b(requirements|job description|what we offer|must[- ]have|nice[- ]to[- ]have|responsibilities)\b/,
  /\b(remoto|remote)\b.*(\busd\b|\bus\$|\bu\$s)/,
]

// Posts built on statistics ("fuente: INE", several percentages) are commentary.
function looksLikeCommentary(text: string): boolean {
  return /\bfuente ?:|\bsource ?:/.test(text) || (text.match(/\d+(,\d+)?%/g) ?? []).length >= 3
}

const SEEKER: RegExp[] = [
  /#?open ?to ?work\b/,
  /\bbusco (trabajo|empleo|nuevas oportunidades|nuevos desafios|oportunidades)\b/,
  /\b(estoy|me encuentro|sigo) (buscando|en (la )?busqueda de) (trabajo|empleo|nuevas oportunidades|nuevos desafios|oportunidades|mi (proximo|siguiente))/,
  /\b(en|inicio mi|comienzo mi) busqueda laboral\b/,
  /\b(me quede sin trabajo|fui desvinculad|quede sin empleo)\b/,
  /\b(i('| a)m|currently) (looking for|seeking) (a |my )?(new |next )?(job|role|position|opportunit)/,
  /\b(open to new opportunities|seeking new opportunities|looking for my next)\b/,
  /\b(laid off|got laid off)\b/,
]

const SHOWCASE: RegExp[] = [
  /\b(hice|cree|arme|desarrolle|construi|programe|lance|publique) (una|un|mi)\b/,
  /\b(proyecto personal|side project|mi proyecto|mi app|mi aplicacion|mi portfolio|mi portafolio)\b/,
  /\b(les comparto|quiero compartir|les presento|hoy les muestro)\b/,
  /\b(i built|i made|i created|i launched|just launched|just shipped|check out my)\b/,
  /\b(disponible en|ya esta en|available on) (google play|play store|app store)\b/,
  /\b(descargala|descargalo|pruebenla|me encantaria que la prueben)\b/,
]

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, ' ')
}

const hits = (patterns: RegExp[], text: string) => patterns.filter((pattern) => pattern.test(text)).length

export function postIntent(text: string): PostIntent {
  const plain = normalize(text.slice(0, 6000))
  const strong = hits(HIRING, plain)
  const weak = hits(HIRING_WEAK, plain)
  const seeker = hits(SEEKER, plain)
  const showcase = hits(SHOWCASE, plain)
  // Two loose job-ad words count as one strong signal, except in commentary.
  const hiring = strong + (weak >= 2 && !looksLikeCommentary(plain) ? 1 : 0)

  if (seeker > 0 && hiring <= seeker) return 'seeker'
  if (hiring === 0) return showcase > 0 ? 'showcase' : 'other'
  // A project post that mentions one hiring word in passing is still a project post.
  if (showcase >= 2 && hiring < showcase) return 'showcase'
  return 'hiring'
}

export const isHiringPost = (text: string) => postIntent(text) === 'hiring'
