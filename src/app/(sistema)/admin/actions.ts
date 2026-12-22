"use server";

import { revalidatePath } from "next/cache";
import { criarClienteServidor } from "@/lib/supabase/server";
import { usuarioAtual } from "@/lib/usuario";
import { erro, ok, type EstadoAcao } from "@/lib/estado-acao";
import { lerValor } from "@/lib/formato";
import { lerCpf, lerData, normalizarCelular } from "@/lib/normalizacao";

// Toda ação confere de novo se quem chama é admin (o banco também confere, pelo RLS).
async function clienteAdmin() {
  const usuario = await usuarioAtual();
  if (usuario.papel !== "admin") return null;
  return criarClienteServidor();
}

const SEM_PERMISSAO = erro("Só a administração pode fazer esta alteração.");

function texto(dados: FormData, campo: string) {
  return String(dados.get(campo) ?? "").trim().replace(/\s+/g, " ");
}

function revalidarAdmin() {
  revalidatePath("/admin", "layout");
  revalidatePath("/atletas");
}

/** Traduz erros do banco para mensagens que dizem o que fazer. */
function mensagemBanco(e: { code?: string; message?: string }, duplicado: string): EstadoAcao {
  if (e.code === "23505") return erro(duplicado);
  if (e.code === "23503") return erro("Este item está em uso por outros cadastros e não pode ser removido. Arquive em vez de excluir.");
  if (e.code === "42501") return SEM_PERMISSAO;
  return erro("Não foi possível salvar. Confira os dados e tente de novo; se continuar, avise quem cuida do sistema.");
}

// ---------------------------------------------------------------------------
// Núcleos
// ---------------------------------------------------------------------------

export async function criarNucleo(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const supabase = await clienteAdmin();
  if (!supabase) return SEM_PERMISSAO;
  const sigla = texto(dados, "sigla").toUpperCase();
  const nome = texto(dados, "nome");
  if (!sigla || !nome) return erro("Preencha a sigla e o nome do núcleo.");
  if (sigla.length > 10) return erro("A sigla pode ter no máximo 10 letras.");

  const { data: ultimo } = await supabase.from("nucleos").select("ordem").order("ordem", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("nucleos").insert({ sigla, nome, ordem: (ultimo?.ordem ?? 0) + 1 });
  if (error) return mensagemBanco(error, "Já existe um núcleo com essa sigla ou esse nome.");
  revalidarAdmin();
  return ok(`Núcleo "${nome}" criado. Clique em "Editar" para cadastrar as turmas e os preços.`);
}

export async function salvarNucleo(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const supabase = await clienteAdmin();
  if (!supabase) return SEM_PERMISSAO;
  const id = texto(dados, "id");
  const sigla = texto(dados, "sigla").toUpperCase();
  const nome = texto(dados, "nome");
  const ativo = dados.get("ativo") === "sim";
  if (!sigla || !nome) return erro("Preencha a sigla e o nome do núcleo.");
  if (sigla.length > 10) return erro("A sigla pode ter no máximo 10 letras.");

  const { error } = await supabase.from("nucleos").update({ sigla, nome, ativo }).eq("id", id);
  if (error) return mensagemBanco(error, "Já existe outro núcleo com essa sigla ou esse nome.");
  revalidarAdmin();
  return ok(ativo ? "Dados do núcleo salvos." : "Núcleo arquivado. Ele some das listas de escolha, mas os dados antigos continuam guardados.");
}

/** Preço do núcleo (ou exceção de uma turma) para cada temporada. Campo vazio = "a definir". */
export async function salvarPrecos(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const supabase = await clienteAdmin();
  if (!supabase) return SEM_PERMISSAO;
  const nucleoId = texto(dados, "nucleo_id");
  const turmaId = texto(dados, "turma_id") || null;

  const temporadas = [...dados.keys()].filter((k) => k.startsWith("preco_")).map((k) => Number(k.slice(6)));
  for (const temporada of temporadas) {
    const valor = lerValor(String(dados.get(`preco_${temporada}`)));
    if (Number.isNaN(valor)) return erro(`O valor de ${temporada} não é válido. Use só números, por exemplo 185,00.`);

    let consulta = supabase.from("precos").select("id").eq("nucleo_id", nucleoId).eq("temporada", temporada);
    consulta = turmaId ? consulta.eq("turma_id", turmaId) : consulta.is("turma_id", null);
    const { data: existente } = await consulta.maybeSingle();

    let resultado;
    if (turmaId && valor === null) {
      // exceção vazia = a turma volta a usar o preço do núcleo
      resultado = existente ? await supabase.from("precos").delete().eq("id", existente.id) : { error: null };
    } else if (existente) {
      resultado = await supabase.from("precos").update({ valor }).eq("id", existente.id);
    } else {
      resultado = await supabase.from("precos").insert({ nucleo_id: nucleoId, turma_id: turmaId, temporada, valor });
    }
    if (resultado.error) return mensagemBanco(resultado.error, "Já existe um preço para esta temporada.");
  }
  revalidarAdmin();
  return ok("Preços salvos. As cobranças já geradas não mudam; os novos valores valem para as próximas.");
}

// ---------------------------------------------------------------------------
// Turmas
// ---------------------------------------------------------------------------

const NAIPES = ["feminino", "masculino", "misto"];

export async function criarTurma(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const supabase = await clienteAdmin();
  if (!supabase) return SEM_PERMISSAO;
  const nucleoId = texto(dados, "nucleo_id");
  const nome = texto(dados, "nome");
  const naipe = texto(dados, "naipe");
  if (!nome) return erro("Dê um nome à turma.");
  if (!NAIPES.includes(naipe)) return erro("Escolha se a turma é feminina, masculina ou mista.");

  const { data: ultimo } = await supabase
    .from("turmas").select("ordem").eq("nucleo_id", nucleoId).order("ordem", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("turmas").insert({ nucleo_id: nucleoId, nome, naipe, ordem: (ultimo?.ordem ?? 0) + 1 });
  if (error) return mensagemBanco(error, `Já existe uma turma "${nome}" neste núcleo.`);
  revalidarAdmin();
  return ok(`Turma "${nome}" criada.`);
}

export async function salvarTurma(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const supabase = await clienteAdmin();
  if (!supabase) return SEM_PERMISSAO;
  const id = texto(dados, "turma_id");
  const nucleoId = texto(dados, "nucleo_id");
  const nome = texto(dados, "nome");
  const naipe = texto(dados, "naipe");
  const ativo = dados.get("ativo") === "sim";
  if (!nome) return erro("Dê um nome à turma.");
  if (!NAIPES.includes(naipe)) return erro("Escolha se a turma é feminina, masculina ou mista.");

  const { error } = await supabase.from("turmas").update({ nome, naipe, ativo }).eq("id", id);
  if (error) return mensagemBanco(error, `Já existe outra turma "${nome}" neste núcleo.`);

  // Comissão técnica da turma: substitui a lista pela que foi marcada
  const treinadores = dados.getAll("treinadores").map(String);
  const { data: atuais } = await supabase.from("turma_comissao").select("membro_id").eq("turma_id", id);
  const atuaisIds = (atuais ?? []).map((t) => t.membro_id as string);
  const remover = atuaisIds.filter((p) => !treinadores.includes(p));
  const incluir = treinadores.filter((p) => !atuaisIds.includes(p));
  if (remover.length) {
    const r = await supabase.from("turma_comissao").delete().eq("turma_id", id).in("membro_id", remover);
    if (r.error) return mensagemBanco(r.error, "");
  }
  if (incluir.length) {
    const r = await supabase.from("turma_comissao").insert(incluir.map((membro_id) => ({ turma_id: id, membro_id })));
    if (r.error) return mensagemBanco(r.error, "");
  }

  // Exceções de preço desta turma
  const precos = new FormData();
  precos.set("nucleo_id", nucleoId);
  precos.set("turma_id", id);
  for (const [k, v] of dados.entries()) if (k.startsWith("preco_")) precos.set(k, v);
  const r = await salvarPrecos({}, precos);
  if (r.erro) return r;

  revalidarAdmin();
  return ok(ativo ? "Turma salva." : "Turma arquivada. Os dados antigos continuam guardados.");
}

// ---------------------------------------------------------------------------
// Temporadas
// ---------------------------------------------------------------------------

function lerMesesEDia(dados: FormData): { meses: number[]; dia: number } | EstadoAcao {
  const meses = dados.getAll("meses").map(Number).filter((m) => m >= 1 && m <= 12);
  const dia = Number(texto(dados, "dia_vencimento"));
  if (!meses.length) return erro("Marque pelo menos um mês cobrado.");
  if (!Number.isInteger(dia) || dia < 1 || dia > 28) return erro("O dia de vencimento deve ser um número de 1 a 28.");
  return { meses: [...new Set(meses)].sort((a, b) => a - b), dia };
}

export async function salvarTemporada(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const supabase = await clienteAdmin();
  if (!supabase) return SEM_PERMISSAO;
  const ano = Number(texto(dados, "ano"));
  const lido = lerMesesEDia(dados);
  if (!("meses" in lido)) return lido;
  const { error } = await supabase.from("temporadas").update({ meses_cobrados: lido.meses, dia_vencimento: lido.dia }).eq("ano", ano);
  if (error) return mensagemBanco(error, "");
  revalidarAdmin();
  return ok(`Temporada ${ano} salva.`);
}

export async function criarTemporada(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const supabase = await clienteAdmin();
  if (!supabase) return SEM_PERMISSAO;
  const ano = Number(texto(dados, "ano"));
  if (!Number.isInteger(ano) || ano < 2020 || ano > 2100) return erro("Informe o ano da temporada com 4 dígitos, por exemplo 2028.");
  const copiarDe = Number(texto(dados, "copiar_de")) || null;

  const { data: anterior } = await supabase.from("temporadas").select("*").lt("ano", ano).order("ano", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("temporadas").insert({
    ano,
    meses_cobrados: anterior?.meses_cobrados ?? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    dia_vencimento: anterior?.dia_vencimento ?? 10,
  });
  if (error) return mensagemBanco(error, `A temporada ${ano} já existe.`);

  if (copiarDe) {
    const { data: precos } = await supabase.from("precos").select("nucleo_id, turma_id, valor").eq("temporada", copiarDe);
    if (precos?.length) {
      const r = await supabase.from("precos").insert(precos.map((p) => ({ ...p, temporada: ano })));
      if (r.error) return mensagemBanco(r.error, "");
    }
  }
  revalidarAdmin();
  return ok(
    copiarDe
      ? `Temporada ${ano} criada com os preços de ${copiarDe}. Ajuste os valores em "Núcleos e preços".`
      : `Temporada ${ano} criada. Cadastre os preços em "Núcleos e preços".`,
  );
}

// ---------------------------------------------------------------------------
// Categorias por idade
// ---------------------------------------------------------------------------

function lerCategoria(dados: FormData): { nome: string; idade_max: number } | EstadoAcao {
  const nome = texto(dados, "nome");
  const idade = Number(texto(dados, "idade_max"));
  if (!nome) return erro("Dê um nome à categoria.");
  if (!Number.isInteger(idade) || idade < 1 || idade > 99) return erro("A idade máxima deve ser um número inteiro, por exemplo 14.");
  return { nome, idade_max: idade };
}

export async function salvarCategoria(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const supabase = await clienteAdmin();
  if (!supabase) return SEM_PERMISSAO;
  const lido = lerCategoria(dados);
  if (!("idade_max" in lido)) return lido;
  const { error } = await supabase.from("regras_categoria").update({ ...lido, ordem: lido.idade_max }).eq("id", texto(dados, "id"));
  if (error) return mensagemBanco(error, "Já existe outra categoria com esse nome ou com essa idade máxima.");
  revalidarAdmin();
  return ok("Categoria salva.");
}

export async function criarCategoria(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const supabase = await clienteAdmin();
  if (!supabase) return SEM_PERMISSAO;
  const lido = lerCategoria(dados);
  if (!("idade_max" in lido)) return lido;
  const { error } = await supabase.from("regras_categoria").insert({ ...lido, ordem: lido.idade_max });
  if (error) return mensagemBanco(error, "Já existe uma categoria com esse nome ou com essa idade máxima.");
  revalidarAdmin();
  return ok(`Categoria "${lido.nome}" criada.`);
}

export async function excluirCategoria(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const supabase = await clienteAdmin();
  if (!supabase) return SEM_PERMISSAO;
  const { error } = await supabase.from("regras_categoria").delete().eq("id", texto(dados, "id"));
  if (error) return mensagemBanco(error, "");
  revalidarAdmin();
  return ok("Categoria excluída.");
}

// ---------------------------------------------------------------------------
// Campos do cadastro
// ---------------------------------------------------------------------------

function lerOpcoes(dados: FormData): string[] {
  return [...new Set(texto(dados, "opcoes").split(/[,;\n]/).map((o) => o.trim()).filter(Boolean))];
}

/** Reposiciona um campo na ordem (1 = primeiro) e renumera os demais. */
async function reposicionarCampo(supabase: Awaited<ReturnType<typeof criarClienteServidor>>, id: string, posicao: number) {
  const { data: todos } = await supabase.from("campos_definicao").select("id").order("ordem").order("rotulo");
  if (!todos) return;
  const ids = todos.map((c) => c.id as string).filter((x) => x !== id);
  const alvo = Math.min(Math.max(1, posicao), ids.length + 1) - 1;
  ids.splice(alvo, 0, id);
  for (const [i, campoId] of ids.entries()) {
    await supabase.from("campos_definicao").update({ ordem: i + 1 }).eq("id", campoId);
  }
}

export async function salvarCampo(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const supabase = await clienteAdmin();
  if (!supabase) return SEM_PERMISSAO;
  const id = texto(dados, "id");
  const { data: atual } = await supabase.from("campos_definicao").select("*").eq("id", id).maybeSingle();
  if (!atual) return erro("Campo não encontrado. Recarregue a página.");

  const posicao = Number(texto(dados, "posicao"));
  if (!Number.isInteger(posicao) || posicao < 1) return erro("A posição deve ser um número inteiro, a partir de 1.");

  const mudancas: Record<string, unknown> = {};
  if (!atual.essencial) {
    const rotulo = texto(dados, "rotulo");
    if (!rotulo) return erro("Dê um nome ao campo.");
    mudancas.rotulo = rotulo;
    mudancas.obrigatorio = dados.get("obrigatorio") === "sim";
    mudancas.ativo = dados.get("ativo") === "sim";
    const nucleos = dados.getAll("nucleos").map(String).filter(Boolean);
    mudancas.nucleos_ids = nucleos.length ? nucleos : null;
    if (atual.tipo === "escolha") {
      const opcoes = lerOpcoes(dados);
      if (!opcoes.length) return erro("Informe as opções, separadas por vírgula.");
      mudancas.opcoes = opcoes;
    }
  }
  if (Object.keys(mudancas).length) {
    const { error } = await supabase.from("campos_definicao").update(mudancas).eq("id", id);
    if (error) return mensagemBanco(error, "Já existe um campo com esse nome.");
  }
  if (posicao !== atual.ordem) await reposicionarCampo(supabase, id, posicao);
  revalidarAdmin();
  if (mudancas.ativo === false && atual.ativo) {
    return ok(`"${mudancas.rotulo}" arquivado. Ele some do cadastro, da importação e das listas, mas os dados antigos continuam guardados.`);
  }
  return ok("Campo salvo.");
}

export async function criarCampo(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const supabase = await clienteAdmin();
  if (!supabase) return SEM_PERMISSAO;
  const { chaveDoRotulo } = await import("@/lib/campos");
  const rotulo = texto(dados, "rotulo");
  const tipo = texto(dados, "tipo");
  if (!rotulo) return erro("Dê um nome ao campo.");
  if (!["texto", "numero", "data", "escolha", "simnao"].includes(tipo)) return erro("Escolha o tipo do campo.");
  const opcoes = tipo === "escolha" ? lerOpcoes(dados) : null;
  if (tipo === "escolha" && !opcoes?.length) return erro("Informe as opções, separadas por vírgula. Ex.: PP, P, M, G, GG");

  const { data: existentes } = await supabase.from("campos_definicao").select("chave, ordem");
  const chave = chaveDoRotulo(rotulo, (existentes ?? []).map((c) => c.chave as string));
  const ordem = Math.max(0, ...(existentes ?? []).map((c) => c.ordem as number)) + 1;
  const nucleos = dados.getAll("nucleos").map(String).filter(Boolean);

  const { error } = await supabase.from("campos_definicao").insert({
    chave, rotulo, tipo, opcoes, ordem, local: "extra",
    obrigatorio: dados.get("obrigatorio") === "sim",
    nucleos_ids: nucleos.length ? nucleos : null,
  });
  if (error) return mensagemBanco(error, "Já existe um campo com esse nome.");
  revalidarAdmin();
  return ok(`Campo "${rotulo}" criado. Ele já aparece no cadastro das atletas, na importação e nas listas.`);
}

// ---------------------------------------------------------------------------
// Comissão técnica (treinadores, auxiliares, preparador físico)
// ---------------------------------------------------------------------------

const FUNCOES = ["treinador", "auxiliar", "preparador_fisico", "outro"];

/** Cria ou altera uma pessoa da comissão técnica e as turmas dela. */
export async function salvarMembroComissao(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const supabase = await clienteAdmin();
  if (!supabase) return SEM_PERMISSAO;
  const id = texto(dados, "id");
  const nome = texto(dados, "nome");
  const funcao = texto(dados, "funcao");
  if (!nome) return { erro: "Informe o nome.", campos: ["nome"] };
  if (!FUNCOES.includes(funcao)) return erro("Escolha a função.");
  const cpf = lerCpf(texto(dados, "cpf"));
  if (cpf.erro) return { erro: cpf.erro, campos: ["cpf"] };
  const nasc = lerData(texto(dados, "data_nascimento"));
  if (nasc.erro) return { erro: `Data de nascimento: ${nasc.erro}`, campos: ["data_nascimento"] };
  const email = texto(dados, "email").toLowerCase();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { erro: "E-mail inválido. Confira o endereço.", campos: ["email"] };
  const registro = {
    nome, funcao,
    celular: normalizarCelular(texto(dados, "celular")),
    cpf: cpf.valor, data_nascimento: nasc.valor, email: email || null,
    perfil_id: texto(dados, "perfil_id") || null,
    ativo: dados.get("ativo") !== "nao",
  };

  let membroId = id;
  if (id) {
    const { error } = await supabase.from("comissao_tecnica").update(registro).eq("id", id);
    if (error) return mensagemBanco(error, "Já existe outra pessoa com este CPF ou ligada a este login.");
  } else {
    const { data, error } = await supabase.from("comissao_tecnica").insert(registro).select("id").single();
    if (error) return mensagemBanco(error, "Já existe uma pessoa com este CPF ou ligada a este login.");
    membroId = data.id as string;
  }

  // turmas: substitui pelas marcadas
  const turmas = dados.getAll("turmas").map(String);
  const { data: atuais } = await supabase.from("turma_comissao").select("turma_id").eq("membro_id", membroId);
  const atuaisIds = (atuais ?? []).map((t) => t.turma_id as string);
  const remover = atuaisIds.filter((t) => !turmas.includes(t));
  const incluir = turmas.filter((t) => !atuaisIds.includes(t));
  if (remover.length) {
    const r = await supabase.from("turma_comissao").delete().eq("membro_id", membroId).in("turma_id", remover);
    if (r.error) return mensagemBanco(r.error, "");
  }
  if (incluir.length) {
    const r = await supabase.from("turma_comissao").insert(incluir.map((turma_id) => ({ turma_id, membro_id: membroId })));
    if (r.error) return mensagemBanco(r.error, "");
  }
  revalidarAdmin();
  revalidatePath("/listas");
  return ok(id ? "Cadastro atualizado." : `Cadastro de ${nome} criado na comissão técnica.`);
}
