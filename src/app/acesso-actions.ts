"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";

export type EstadoForm = { erro?: string; ok?: string; email?: string };

export async function entrar(_: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const email = String(dados.get("email") ?? "").trim();
  const senha = String(dados.get("senha") ?? "");
  if (!email || !senha) return { erro: "Preencha o e-mail e a senha.", email };

  const supabase = await criarClienteServidor();
  const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
  if (error) {
    return { erro: "E-mail ou senha incorretos. Confira e tente de novo, ou use “Esqueci minha senha”.", email };
  }
  // Descarta páginas guardadas de antes do login (o menu muda conforme o perfil)
  revalidatePath("/", "layout");
  redirect("/atletas");
}

export async function sair() {
  const supabase = await criarClienteServidor();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/login");
}

export async function pedirNovaSenha(_: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const email = String(dados.get("email") ?? "").trim();
  if (!email) return { erro: "Informe o e-mail cadastrado." };

  const h = await headers();
  const origem = h.get("origin") ?? `http://${h.get("host")}`;
  const supabase = await criarClienteServidor();
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origem}/auth/callback?proximo=/redefinir-senha`,
  });
  // Mesma resposta exista ou não o e-mail, para não revelar quem tem cadastro.
  return { email, ok: "Se este e-mail tiver cadastro, enviamos um link para criar uma nova senha. Confira a caixa de entrada." };
}

export async function redefinirSenha(_: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const senha = String(dados.get("senha") ?? "");
  const confirmacao = String(dados.get("confirmacao") ?? "");
  if (senha.length < 8 || !/[a-zA-Z]/.test(senha) || !/\d/.test(senha)) {
    return { erro: "A senha precisa ter pelo menos 8 caracteres, com letras e números." };
  }
  if (senha !== confirmacao) return { erro: "As duas senhas estão diferentes. Digite a mesma senha nos dois campos." };

  const supabase = await criarClienteServidor();
  const { error } = await supabase.auth.updateUser({ password: senha });
  if (error) {
    return { erro: "Não foi possível salvar a senha. O link pode ter expirado: peça um novo em “Esqueci minha senha”." };
  }
  revalidatePath("/", "layout");
  redirect("/atletas");
}
