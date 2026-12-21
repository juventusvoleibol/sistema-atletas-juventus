import { NextResponse, type NextRequest } from "next/server";
import { criarClienteServidor } from "@/lib/supabase/server";

/** Destino do link enviado por e-mail (recuperação de senha). Troca o código por uma sessão. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  // Volta para o mesmo endereço que a pessoa usou (127.0.0.1, localhost ou o domínio do site),
  // senão o navegador não manda o cookie da sessão.
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host;
  const protocolo = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const origem = `${protocolo}://${host}`;
  const codigo = url.searchParams.get("code");
  const proximo = url.searchParams.get("proximo") ?? "/atletas";
  // Só aceita caminhos internos, para o link não poder mandar a pessoa para outro site
  const destino = proximo.startsWith("/") && !proximo.startsWith("//") ? proximo : "/atletas";

  if (codigo) {
    const supabase = await criarClienteServidor();
    const { error } = await supabase.auth.exchangeCodeForSession(codigo);
    if (!error) return NextResponse.redirect(new URL(destino, origem));
  }
  return NextResponse.redirect(new URL("/login?erro=link", origem));
}
