"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { erro, ok, type EstadoAcao } from "@/lib/estado-acao";
import type { Papel } from "@/lib/perfis";
import { clienteAdmin, SEM_CHAVE_SECRETA } from "@/lib/supabase/admin";
import { criarClienteServidor } from "@/lib/supabase/server";
import { normalizarUsuario, sugerirUsuario, USUARIO_VALIDO } from "@/lib/nome-usuario";
import { usuarioAtual } from "@/lib/usuario";

const PAPEIS: Papel[] = ["admin", "financeiro", "treinador"];

/** Só admin; e a chave secreta precisa estar configurada. */
async function preparar() {
  const eu = await usuarioAtual();
  if (eu.papel !== "admin") return { falha: erro("Só a administração pode gerenciar usuários.") as EstadoAcao };
  const admin = clienteAdmin();
  if (!admin) return { falha: erro(SEM_CHAVE_SECRETA) as EstadoAcao };
  return { eu, admin, supabase: await criarClienteServidor() };
}

/** Senha provisória fácil de ditar: sem letras e números que se confundem (0/O, 1/l/I). */
function senhaProvisoria() {
  const letras = "abcdefghjkmnpqrstuvwxyz", numeros = "23456789";
  const todos = letras + letras.toUpperCase() + numeros;
  let s = letras[randomInt(letras.length)] + numeros[randomInt(numeros.length)];
  while (s.length < 10) s += todos[randomInt(todos.length)];
  return s.split("").sort(() => randomInt(3) - 1).join("");
}

function texto(dados: FormData, campo: string) {
  return String(dados.get(campo) ?? "").trim().replace(/\s+/g, " ");
}

/** Usuário livre: o pedido (ou a sugestão pelo nome) e, se já existir, com um número no fim (ana.silva2). */
async function usuarioLivre(supabase: Awaited<ReturnType<typeof criarClienteServidor>>, base: string, semId?: string) {
  for (let n = 1; n < 100; n++) {
    const candidato = n === 1 ? base : `${base}${n}`;
    let q = supabase.from("perfis").select("id", { count: "exact", head: true }).eq("usuario", candidato);
    if (semId) q = q.neq("id", semId);
    const { count } = await q;
    if (!count) return candidato;
  }
  return null;
}

async function restariaAdmin(supabase: Awaited<ReturnType<typeof criarClienteServidor>>, semId: string) {
  const { count } = await supabase.from("perfis").select("id", { count: "exact", head: true }).eq("papel", "admin").eq("ativo", true).neq("id", semId);
  return (count ?? 0) > 0;
}

export async function criarUsuario(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const p = await preparar();
  if ("falha" in p) return p.falha as EstadoAcao;
  const nome = texto(dados, "nome");
  const email = texto(dados, "email").toLowerCase();
  const papel = texto(dados, "papel") as Papel;
  if (!nome) return { erro: "Informe o nome.", campos: ["nome"] };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { erro: "E-mail inválido. Confira o endereço.", campos: ["email"] };
  if (!PAPEIS.includes(papel)) return erro("Escolha o perfil.");
  const pedido = normalizarUsuario(texto(dados, "usuario")) || sugerirUsuario(nome);
  if (!USUARIO_VALIDO.test(pedido) || pedido.length < 2) return { erro: "Usuário inválido. Use nome.sobrenome, só letras, números e pontos.", campos: ["usuario"] };
  // se a pessoa digitou um usuário que já existe, avisa; se veio da sugestão, acrescenta um número
  const usuario = texto(dados, "usuario") ? ((await usuarioLivre(p.supabase, pedido)) === pedido ? pedido : null) : await usuarioLivre(p.supabase, pedido);
  if (!usuario) return { erro: `O usuário “${pedido}” já existe. Escolha outro (ex.: ${pedido}2).`, campos: ["usuario"] };

  const senha = senhaProvisoria();
  const { data, error } = await p.admin.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (error || !data.user) {
    return erro(/already|registered|exists/i.test(error?.message ?? "") ? "Já existe um login com este e-mail." : "Não foi possível criar o login. Tente de novo.");
  }
  const { error: e2 } = await p.supabase.from("perfis").insert({ id: data.user.id, nome, papel, usuario, trocar_senha: true });
  if (e2) {
    await p.admin.auth.admin.deleteUser(data.user.id); // desfaz o login criado
    return erro("Não foi possível salvar o perfil. Nada foi criado; tente de novo.");
  }
  // treinador: liga à comissão técnica, se escolhido
  const membro = texto(dados, "membro_id");
  if (membro) await p.supabase.from("comissao_tecnica").update({ perfil_id: data.user.id }).eq("id", membro);
  revalidatePath("/admin", "layout");
  return ok(`Login criado. Usuário: ${usuario} · senha provisória: ${senha} — anote e passe para a pessoa; ela vai criar a própria senha no primeiro acesso.`);
}

export async function alterarUsuario(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const p = await preparar();
  if ("falha" in p) return p.falha as EstadoAcao;
  const id = texto(dados, "id");
  const nome = texto(dados, "nome");
  const papel = texto(dados, "papel") as Papel;
  const usuario = normalizarUsuario(texto(dados, "usuario"));
  if (!nome) return erro("Informe o nome.");
  if (!PAPEIS.includes(papel)) return erro("Escolha o perfil.");
  if (!USUARIO_VALIDO.test(usuario) || usuario.length < 2) return { erro: "Usuário inválido. Use nome.sobrenome, só letras, números e pontos.", campos: ["usuario"] };
  if ((await usuarioLivre(p.supabase, usuario, id)) !== usuario) return { erro: `O usuário “${usuario}” já é de outra pessoa.`, campos: ["usuario"] };
  if (id === p.eu.id && papel !== "admin") return erro("Você não pode tirar o seu próprio perfil de administração. Peça a outra pessoa da administração.");
  const { error } = await p.supabase.from("perfis").update({ nome, papel, usuario }).eq("id", id);
  if (error) return erro("Não foi possível salvar. Tente de novo.");
  revalidatePath("/admin", "layout");
  return ok("Usuário atualizado.");
}

export async function ativarOuDesativar(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const p = await preparar();
  if ("falha" in p) return p.falha as EstadoAcao;
  const id = texto(dados, "id");
  const ativar = dados.get("ativar") === "sim";
  if (!ativar && id === p.eu.id) return erro("Você não pode desativar o seu próprio acesso.");
  if (!ativar && !(await restariaAdmin(p.supabase, id))) return erro("Precisa sobrar pelo menos uma pessoa ativa na administração.");
  const { error } = await p.supabase.from("perfis").update({ ativo: ativar }).eq("id", id);
  if (error) return erro("Não foi possível salvar. Tente de novo.");
  // além do perfil, bloqueia (ou libera) o próprio login e encerra as sessões abertas
  await p.admin.auth.admin.updateUserById(id, { ban_duration: ativar ? "none" : "876000h" });
  revalidatePath("/admin", "layout");
  // a janela fecha ao atualizar a lista: o aviso aparece no topo da página
  const aviso = ativar ? "Acesso reativado." : "Acesso desativado. A pessoa não consegue mais entrar; o histórico dela fica guardado.";
  redirect(`/admin/usuarios?aviso=${encodeURIComponent(aviso)}`);
}

export async function novaSenhaProvisoria(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const p = await preparar();
  if ("falha" in p) return p.falha as EstadoAcao;
  const id = texto(dados, "id");
  const senha = senhaProvisoria();
  const { error } = await p.admin.auth.admin.updateUserById(id, { password: senha });
  if (error) return erro("Não foi possível trocar a senha. Tente de novo.");
  await p.supabase.from("perfis").update({ trocar_senha: true }).eq("id", id);
  await p.admin.from("tentativas_login").delete().eq("email", texto(dados, "email").toLowerCase()); // tira um bloqueio por tentativas
  revalidatePath("/admin", "layout");
  return ok(`Nova senha provisória: ${senha} — passe para a pessoa; ela cria a própria senha ao entrar.`);
}
