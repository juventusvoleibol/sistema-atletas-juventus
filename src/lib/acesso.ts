import "server-only";
import type { criarClienteServidor } from "./supabase/server";

type Cliente = Awaited<ReturnType<typeof criarClienteServidor>>;

/** Para onde a pessoa vai depois de entrar: quem recebeu senha provisória precisa trocá-la; senão, a tela de atletas. */
export async function proximoPasso(supabase: Cliente): Promise<string> {
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims) return "/login";
  const { data: perfil } = await supabase.from("perfis").select("papel, ativo, trocar_senha").eq("id", claims.sub).maybeSingle();
  if (!perfil?.ativo) return "/atletas"; // a tela mostra "acesso desativado"
  if (perfil.trocar_senha) return "/seguranca/trocar-senha";
  return "/atletas";
}
