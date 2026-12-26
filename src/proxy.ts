import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Rotas abertas a quem não está logado. */
const PUBLIC = [
  /^\/$/,
  /^\/login$/,
  /^\/pedir-acesso$/,
  /^\/convite\/[^/]+$/,
  /^\/ajuda$/,
  /^\/privacidade$/,
  /^\/novidades$/,
  /^\/esqueci-senha$/,
  /^\/auth\/confirm$/,
  /^\/confirmar-email$/,
];

/**
 * Renova a sessão do Supabase a cada requisição e manda quem não está logado
 * para /login. É só a checagem rápida: páginas e ações checam de novo
 * (requirePlayer), inclusive o papel.
 */
export async function proxy(request: NextRequest) {
  // Link do e-mail de troca de senha: se o Supabase mandar para outra página
  // (ex.: a inicial, quando a URL de retorno não está liberada), leva para a
  // rota que troca o código pela sessão.
  const { pathname, searchParams } = request.nextUrl;
  if (pathname !== "/auth/confirm" && (searchParams.has("code") || searchParams.has("token_hash"))) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/confirm";
    if (!url.searchParams.has("next")) url.searchParams.set("next", "/redefinir-senha");
    return NextResponse.redirect(url);
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet, headers) => {
          toSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          toSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
          Object.entries(headers ?? {}).forEach(([k, v]) =>
            response.headers.set(k, v),
          );
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  const path = request.nextUrl.pathname;
  if (!data?.claims && !PUBLIC.some((re) => re.test(path))) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!api/matchzy/|api/whatsapp/|api/backup$|maps/fundo/|novidades/midia/|_next/static|_next/image|favicon.ico|sw\\.js$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|webmanifest)$).*)",
  ],
};
