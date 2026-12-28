"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { proximoPasso } from "@/lib/acesso";
import { emailDoLogin } from "@/lib/login";
import { clienteAdmin } from "@/lib/supabase/admin";
import { criarClienteServidor } from "@/lib/supabase/server";

export type EstadoForm = { erro?: string; ok?: string; email?: string };

const MINUTOS_BLOQUEIO = 15; // decisão do dono (etapa 9): 10 senhas erradas seguidas bloqueiam por 15 minutos

/** Endereço de internet de quem tenta entrar (na Vercel, informado pela própria plataforma). */
async function ipDaPessoa(): Promise<string> {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "desconhecido";
}

function minutosAte(ate: string): number {
  return Math.max(1, Math.ceil((new Date(ate).getTime() - Date.now()) / 60000));
}

export async function entrar(_: EstadoForm, dados: FormData): Promise<EstadoForm> {
  // "email" guarda o que a pessoa digitou (usuário ou e-mail), para voltar ao campo em caso de erro
  const email = String(dados.get("login") ?? "").trim();
  const senha = String(dados.get("senha") ?? "");
  if (!email || !senha) return { erro: "Preencha o usuário e a senha.", email };
  // usuário → e-mail guardado por trás; as tentativas contam pelo e-mail (ou pelo que foi digitado, se não existir)
  const emailReal = await emailDoLogin(email);
  const conta = emailReal ?? email.toLowerCase();
  const ip = await ipDaPessoa();

  // Bloqueio por tentativas: a tentativa é contada no banco ANTES de conferir a senha, num passo só
  // (assim, muitas tentativas ao mesmo tempo não passam do limite). Controlado com a chave secreta.
  const admin = clienteAdmin();
  if (admin) {
    const { data: t, error: erroT } = await admin.rpc("login_tentativa", { p_conta: conta, p_ip: ip });
    if (erroT) console.error("Bloqueio por tentativas: não foi possível registrar:", erroT.message);
    const ate = (t as { bloqueado_ate?: string } | null)?.bloqueado_ate;
    if (ate) {
      const min = minutosAte(ate);
      return { erro: `Muitas tentativas com senha errada. Por segurança, este acesso está bloqueado por mais ${min} ${min === 1 ? "minuto" : "minutos"}. Se esqueceu a senha, use “Esqueci minha senha”.`, email };
    }
  }

  const supabase = await criarClienteServidor();
  const { error } = emailReal
    ? await supabase.auth.signInWithPassword({ email: emailReal, password: senha })
    : { error: new Error("usuário não encontrado") };

  if (admin) {
    const { data: r } = await admin.rpc("login_resultado", { p_conta: conta, p_ip: ip, p_certo: !error });
    if (error && (r as { bloqueado_ate?: string } | null)?.bloqueado_ate) {
      return { erro: `Senha errada muitas vezes. Por segurança, este acesso ficou bloqueado por ${MINUTOS_BLOQUEIO} minutos.`, email };
    }
  }
  if (error) {
    if (admin) {
      const { data: t } = await admin.from("tentativas_login").select("falhas").eq("chave", `par:${conta}|${ip}`).maybeSingle();
      const restam = 10 - (t?.falhas ?? 0);
      if (restam <= 3 && restam > 0) return { erro: `Usuário ou senha incorretos. Mais ${restam} ${restam === 1 ? "tentativa" : "tentativas"} e o acesso fica bloqueado por ${MINUTOS_BLOQUEIO} minutos.`, email };
    }
    return { erro: "Usuário ou senha incorretos. Confira e tente de novo, ou use “Esqueci minha senha”.", email };
  }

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
  // Só quem chegou pelo link do e-mail (na última hora) cria senha nova por aqui.
  // Assim, quem pegar um computador com o sistema aberto não troca a senha da pessoa.
  const { data } = await supabase.auth.getClaims();
  const metodos = (data?.claims?.amr ?? []) as { method?: string; timestamp?: number }[];
  const agora = Date.now() / 1000;
  const veioDoLink = metodos.some((m) => (m.method === "otp" || m.method === "recovery") && agora - (m.timestamp ?? 0) < 3600);
  if (!data?.claims || !veioDoLink) {
    return { erro: "Para criar uma senha nova, use o link enviado por e-mail em “Esqueci minha senha”. O link vale por 1 hora." };
  }

  const { error } = await supabase.auth.updateUser({ password: senha });
  if (error) {
    return { erro: /same|different/i.test(error.message)
      ? "A senha nova precisa ser diferente da atual."
      : "Não foi possível salvar a senha. O link pode ter expirado: peça um novo em “Esqueci minha senha”." };
  }
  // quem tinha senha provisória e criou a própria pelo link já está com a troca feita
  const admin = clienteAdmin();
  if (admin) await admin.from("perfis").update({ trocar_senha: false }).eq("id", data.claims.sub).eq("trocar_senha", true);
  revalidatePath("/", "layout");
  redirect("/atletas");
}
