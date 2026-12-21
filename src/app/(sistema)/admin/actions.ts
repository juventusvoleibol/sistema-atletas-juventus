"use server";

import { revalidatePath } from "next/cache";
import { criarClienteServidor } from "@/lib/supabase/server";
import { usuarioAtual } from "@/lib/usuario";
import { erro, ok, type EstadoAcao } from "@/lib/estado-acao";
import { lerValor } from "@/lib/formato";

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

  // Treinadores da turma: substitui a lista pela que foi marcada
  const treinadores = dados.getAll("treinadores").map(String);
  const { data: atuais } = await supabase.from("turma_treinadores").select("perfil_id").eq("turma_id", id);
  const atuaisIds = (atuais ?? []).map((t) => t.perfil_id as string);
  const remover = atuaisIds.filter((p) => !treinadores.includes(p));
  const incluir = treinadores.filter((p) => !atuaisIds.includes(p));
  if (remover.length) {
    const r = await supabase.from("turma_treinadores").delete().eq("turma_id", id).in("perfil_id", remover);
    if (r.error) return mensagemBanco(r.error, "");
  }
  if (incluir.length) {
    const r = await supabase.from("turma_treinadores").insert(incluir.map((perfil_id) => ({ turma_id: id, perfil_id })));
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

/** Sobe ou desce uma turma (ou núcleo) na ordem de exibição. */
export async function moverTurma(dados: FormData) {
  const supabase = await clienteAdmin();
  if (!supabase) return;
  const id = texto(dados, "turma_id");
  const nucleoId = texto(dados, "nucleo_id");
  const direcao = texto(dados, "direcao") === "subir" ? -1 : 1;
  const { data: turmas } = await supabase.from("turmas").select("id").eq("nucleo_id", nucleoId).order("ordem").order("nome");
  if (!turmas) return;
  const ids = turmas.map((t) => t.id as string);
  const i = ids.indexOf(id);
  const j = i + direcao;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  for (const [ordem, turmaId] of ids.entries()) {
    await supabase.from("turmas").update({ ordem: ordem + 1 }).eq("id", turmaId);
  }
  revalidarAdmin();
}

export async function moverNucleo(dados: FormData) {
  const supabase = await clienteAdmin();
  if (!supabase) return;
  const id = texto(dados, "nucleo_id");
  const direcao = texto(dados, "direcao") === "subir" ? -1 : 1;
  const { data: nucleos } = await supabase.from("nucleos").select("id").order("ordem").order("nome");
  if (!nucleos) return;
  const ids = nucleos.map((n) => n.id as string);
  const i = ids.indexOf(id);
  const j = i + direcao;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  for (const [ordem, nucleoId] of ids.entries()) {
    await supabase.from("nucleos").update({ ordem: ordem + 1 }).eq("id", nucleoId);
  }
  revalidarAdmin();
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
