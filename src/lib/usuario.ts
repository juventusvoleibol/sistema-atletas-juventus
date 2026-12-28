import { redirect } from "next/navigation";
import { cache } from "react";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Papel } from "@/lib/perfis";

export type Usuario = {
  id: string;
  email: string;
  nome: string;
  papel: Papel | null; // vazio = sem perfil ou desativado
  /** recebeu senha provisória e ainda não trocou */
  trocarSenha: boolean;
};

/**
 * Usuário logado e seu perfil. Redireciona para o login se não houver sessão.
 * Guardado durante o carregamento da página: o menu e a página usam a mesma consulta.
 */
export const usuarioAtual = cache(async (): Promise<Usuario> => {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims) redirect("/login");

  const { data: perfil } = await supabase
    .from("perfis")
    .select("nome, papel, ativo, trocar_senha")
    .eq("id", claims.sub)
    .maybeSingle();

  return {
    id: claims.sub,
    email: (claims.email as string) ?? "",
    nome: perfil?.nome ?? (claims.email as string) ?? "",
    // senha provisória ainda não trocada: sem perfil até trocar (o banco faz o mesmo)
    papel: perfil?.ativo && !perfil.trocar_senha ? (perfil.papel as Papel) : null,
    trocarSenha: Boolean(perfil?.trocar_senha),
  };
});

/** Garante que o usuário tem um dos perfis; senão volta para a tela de atletas. */
export async function exigirPapel(papeis: Papel[]): Promise<Usuario> {
  const usuario = await usuarioAtual();
  if (usuario.trocarSenha) redirect("/seguranca/trocar-senha");
  if (!usuario.papel || !papeis.includes(usuario.papel)) redirect("/atletas");
  return usuario;
}
