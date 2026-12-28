"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { proximoPasso } from "@/lib/acesso";
import { clienteAdmin, SEM_CHAVE_SECRETA } from "@/lib/supabase/admin";
import { criarClienteServidor } from "@/lib/supabase/server";

export type EstadoSeg = { erro?: string };

/** Troca da senha provisória no primeiro acesso. */
export async function trocarSenhaProvisoria(_: EstadoSeg, dados: FormData): Promise<EstadoSeg> {
  const senha = String(dados.get("senha") ?? "");
  const confirmacao = String(dados.get("confirmacao") ?? "");
  if (senha.length < 8 || !/[a-zA-Z]/.test(senha) || !/\d/.test(senha)) return { erro: "A senha precisa ter pelo menos 8 caracteres, com letras e números." };
  if (senha !== confirmacao) return { erro: "As duas senhas estão diferentes. Digite a mesma senha nos dois campos." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.auth.updateUser({ password: senha });
  if (error) return { erro: /same|different/i.test(error.message) ? "A senha nova precisa ser diferente da provisória." : "Não foi possível salvar a senha. Tente de novo." };
  // a troca é marcada só pelo servidor, depois de a senha mudar de fato (o site não consegue marcar sozinho)
  const { data } = await supabase.auth.getClaims();
  const admin = clienteAdmin();
  const { error: erroMarca } = data?.claims && admin
    ? await admin.from("perfis").update({ trocar_senha: false }).eq("id", data.claims.sub)
    : { error: { message: SEM_CHAVE_SECRETA } };
  if (erroMarca) {
    console.error("Troca da senha provisória: não foi possível marcar como trocada:", erroMarca.message);
    return { erro: "A senha foi trocada, mas o sistema não conseguiu liberar o acesso. Avise a administração." };
  }
  revalidatePath("/", "layout");
  redirect(await proximoPasso(supabase));
}
