import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Rotas que não exigem login
const ROTAS_PUBLICAS = ["/login", "/recuperar-senha", "/auth"];

/**
 * Roda antes de cada página: renova a sessão do Supabase e manda para o login
 * quem não estiver logado.
 */
export async function proxy(request: NextRequest) {
  // Erro de link de e-mail devolvido pelo Supabase (ex.: link vencido ou já usado):
  // mostra a mensagem certa no login em vez de uma página sem explicação
  if (request.nextUrl.searchParams.has("error_code") && !request.nextUrl.pathname.startsWith("/login")) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "?erro=link";
    url.hash = "";
    return NextResponse.redirect(url);
  }

  // Link de "criar nova senha" do e-mail padrão do Supabase: se o endereço de retorno não estiver
  // liberado no painel, o Supabase devolve a pessoa para a página inicial com "?code=...".
  // Leva esse código para a rota que troca o código pela sessão e abre a tela de senha nova.
  const codigo = request.nextUrl.searchParams.get("code");
  if (codigo && !request.nextUrl.pathname.startsWith("/auth")) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/callback";
    url.search = "";
    url.searchParams.set("code", codigo);
    url.searchParams.set("proximo", "/redefinir-senha");
    return NextResponse.redirect(url);
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(headers ?? {}).forEach(([chave, valor]) => response.headers.set(chave, valor));
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  const logado = Boolean(data?.claims);
  const caminho = request.nextUrl.pathname;
  const publica = ROTAS_PUBLICAS.some((r) => caminho === r || caminho.startsWith(r + "/"));

  if (!logado && !publica) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
