import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { DEMO_BLOCKED_MESSAGE, isBlockedForDemo, isDemoUser } from "@/lib/demo";

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options?: any }[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Verificamos el usuario
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Si no hay usuario y no está intentando entrar a /login, redirigimos a /login
  if (
    !user &&
    !request.nextUrl.pathname.startsWith('/login') &&
    !request.nextUrl.pathname.startsWith('/auth')
  ) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }

  // La cuenta demo no puede usar rutas que llaman a servicios pagos.
  if (user && isDemoUser(user.email) && isBlockedForDemo(request.nextUrl.pathname)) {
    return NextResponse.json({ error: DEMO_BLOCKED_MESSAGE, demo: true }, { status: 403 });
  }

  // Si ya hay usuario e intenta ir a /login, lo mandamos al dashboard
  if (user && request.nextUrl.pathname.startsWith('/login')) {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
