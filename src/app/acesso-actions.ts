"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { proximoPasso } from "@/lib/acesso";
import { emailDoLogin } from "@/lib/login";
import { clienteAdmin } from "@/lib/supabase/admin";
import { criarClienteServidor } from "@/lib/supabase/server";

export type EstadoForm = { erro?: string; ok?: string; email?: string };

const LIMITE_TENTATIVAS = 10; // decisão do dono (etapa 9)
const MINUTOS_BLOQUEIO = 15;

export async function entrar(_: EstadoForm, dados: FormData): Promise<EstadoForm> {
  // "email" guarda o que a pessoa digitou (usuário ou e-mail), para voltar ao campo em caso de erro
  const email = String(dados.get("login") ?? "").trim();
  const senha = String(dados.get("senha") ?? "");
  if (!email || !senha) return { erro: "Preencha o usuário e a senha.", email };
  // usuário → e-mail guardado por trás; as tentativas contam pelo e-mail (ou pelo que foi digitado, se não existir)
  const emailReal = await emailDoLogin(email);
  const chave = emailReal ?? email.toLowerCase();

  // Bloqueio por tentativas (controlado no servidor, com a chave secreta)
  const admin = clienteAdmin();
  if (admin) {
    const { data: t, error: erroT } = await admin.from("tentativas_login").select("falhas, bloqueado_ate").eq("email", chave).maybeSingle();
    if (erroT) console.error("Bloqueio por tentativas: não foi possível consultar:", erroT.message);
    if (t?.bloqueado_ate && new Date(t.bloqueado_ate) > new Date()) {
      const min = Math.max(1, Math.ceil((new Date(t.bloqueado_ate).getTime() - Date.now()) / 60000));
      return { erro: `Muitas tentativas com senha errada. Por segurança, este acesso está bloqueado por mais ${min} ${min === 1 ? "minuto" : "minutos"}. Se esqueceu a senha, use “Esqueci minha senha”.`, email };
    }
  }

  const supabase = await criarClienteServidor();
  const { error } = emailReal
    ? await supabase.auth.signInWithPassword({ email: emailReal, password: senha })
    : { error: new Error("usuário não encontrado") };
  if (error) {
    if (admin) {
      const { data: t } = await admin.from("tentativas_login").select("falhas").eq("email", chave).maybeSingle();
      const falhas = (t?.falhas ?? 0) + 1;
      const bloquear = falhas >= LIMITE_TENTATIVAS;
      await admin.from("tentativas_login").upsert({
        email: chave, falhas: bloquear ? 0 : falhas, atualizado_em: new Date().toISOString(),
        bloqueado_ate: bloquear ? new Date(Date.now() + MINUTOS_BLOQUEIO * 60000).toISOString() : null,
      });
      if (bloquear) return { erro: `Senha errada ${LIMITE_TENTATIVAS} vezes. Por segurança, este acesso ficou bloqueado por ${MINUTOS_BLOQUEIO} minutos.`, email };
      const restam = LIMITE_TENTATIVAS - falhas;
      if (restam <= 3) return { erro: `Usuário ou senha incorretos. Mais ${restam} ${restam === 1 ? "tentativa" : "tentativas"} e o acesso fica bloqueado por ${MINUTOS_BLOQUEIO} minutos.`, email };
    }
    return { erro: "Usuário ou senha incorretos. Confira e tente de novo, ou use “Esqueci minha senha”.", email };
  }
  if (admin) await admin.from("tentativas_login").delete().eq("email", chave);

  // Descarta páginas guardadas de antes do login (o menu muda conforme o perfil)
  revalidatePath("/", "layout");
  redirect(await proximoPasso(supabase));
}

export async function sair() {
  const supabase = await criarClienteServidor();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/login");
}

/** Saída automática depois de 8 horas sem usar o sistema (decisão da etapa 9). */
export async function sairPorInatividade() {
  const supabase = await criarClienteServidor();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/login?motivo=inatividade");
}

export async function pedirNovaSenha(_: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const digitado = String(dados.get("email") ?? "").trim();
  if (!digitado) return { erro: "Informe o seu usuário ou o e-mail cadastrado." };
  const email = await emailDoLogin(digitado);

  const h = await headers();
  const origem = h.get("origin") ?? `http://${h.get("host")}`;
  const supabase = await criarClienteServidor();
  if (email) {
    await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${origem}/auth/callback?proximo=/redefinir-senha`,
    });
  }
  // Mesma resposta exista ou não o cadastro, para não revelar quem tem acesso.
  return { email: digitado, ok: "Se houver cadastro, enviamos um link para criar uma nova senha ao e-mail da pessoa. Confira a caixa de entrada." };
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
