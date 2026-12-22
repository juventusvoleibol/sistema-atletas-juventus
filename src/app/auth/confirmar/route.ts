import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { criarClienteServidor } from "@/lib/supabase/server";

/**
 * Destino do link do e-mail "criar nova senha" (modelo em supabase/templates/recuperar-senha.html).
 * Confere o código do link direto no Supabase: funciona mesmo que a pessoa abra o e-mail em outro
 * aparelho ou navegador (o link antigo, por /auth/callback, só funcionava no mesmo navegador).
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host;
  const protocolo = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const origem = `${protocolo}://${host}`;
  const tokenHash = url.searchParams.get("token_hash");
  const tipo = url.searchParams.get("type") as EmailOtpType | null;
  const proximo = url.searchParams.get("proximo") ?? "/redefinir-senha";
  // Só aceita caminhos internos, para o link não poder mandar a pessoa para outro site
  const destino = proximo.startsWith("/") && !proximo.startsWith("//") ? proximo : "/atletas";

  if (tokenHash && tipo) {
    const supabase = await criarClienteServidor();
    const { error } = await supabase.auth.verifyOtp({ type: tipo, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL(destino, origem));
  }
  return NextResponse.redirect(new URL("/login?erro=link", origem));
}
