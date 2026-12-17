/**
 * Public demo account. When NEXT_PUBLIC_DEMO_EMAIL and NEXT_PUBLIC_DEMO_PASSWORD
 * are set, the login page shows a "Probar demo" button that signs in with them.
 * The password is public on purpose: the account only holds mock data.
 */
export const DEMO_EMAIL = process.env.NEXT_PUBLIC_DEMO_EMAIL?.trim().toLowerCase() || "";
export const DEMO_PASSWORD = process.env.NEXT_PUBLIC_DEMO_PASSWORD || "";
export const DEMO_ENABLED = Boolean(DEMO_EMAIL && DEMO_PASSWORD);

export function isDemoUser(email: string | null | undefined): boolean {
  return DEMO_ENABLED && !!email && email.toLowerCase() === DEMO_EMAIL;
}

/**
 * API routes that call paid services (LLMs, scrapers, SerpAPI, Apify, LinkedIn).
 * The demo account gets a 403 on these so visitors cannot run up costs.
 */
const BLOCKED_FOR_DEMO = [
  "/api/match",
  "/api/cv",
  "/api/scrape",
  "/api/serpapi",
  "/api/jobs",
  "/api/linkedin-",
  "/api/publish",
  "/api/apify-usage",
  "/api/extension",
];

export function isBlockedForDemo(pathname: string): boolean {
  return BLOCKED_FOR_DEMO.some((p) => pathname.startsWith(p));
}

export const DEMO_BLOCKED_MESSAGE =
  "Esta acción usa servicios pagos (IA o scraping) y está deshabilitada en la demo.";
