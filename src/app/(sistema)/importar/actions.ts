"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import Papa from "papaparse";
import { readSheet } from "read-excel-file/universal-single-thread";
import { campoValeParaNucleo, chaveDoRotulo, type CampoDefinicao } from "@/lib/campos";
import { celulaParaTexto, colunasComProblema, normalizarPergunta, perguntaProibida, processarLinhas, sugerirDestino } from "@/lib/importacao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { usuarioAtual } from "@/lib/usuario";

const LIMITE_ARQUIVO = 5 * 1024 * 1024;

type Falha = { erro: string };

async function clienteAdmin() {
  const usuario = await usuarioAtual();
  return usuario.papel === "admin" ? criarClienteServidor() : null;
}

// ---------------------------------------------------------------------------
// Passo 1: ler a planilha
// ---------------------------------------------------------------------------

export type PlanilhaLida = {
  arquivoNome: string;
  arquivoHash: string;
  cabecalho: string[];
  linhas: string[][];
  sugestoes: string[];
  proibidas: boolean[];
  exemplos: string[];
  jaImportadoEm: string | null;
};

export async function lerPlanilha(dados: FormData): Promise<PlanilhaLida | Falha> {
  const supabase = await clienteAdmin();
  if (!supabase) return { erro: "Só a administração pode importar formulários." };
  const nucleoId = String(dados.get("nucleo_id") ?? "");
  const arquivo = dados.get("arquivo");
  if (!nucleoId) return { erro: "Escolha o núcleo do formulário." };
  if (!(arquivo instanceof File) || arquivo.size === 0) return { erro: "Escolha a planilha de respostas (.xlsx ou .csv)." };
  if (arquivo.size > LIMITE_ARQUIVO) return { erro: "A planilha passa de 5 MB. Confira se é mesmo a planilha de respostas do formulário." };

  const nome = arquivo.name;
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  let tabela: string[][];
  try {
    if (/\.csv$/i.test(nome)) {
      const texto = new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "");
      const r = Papa.parse<string[]>(texto, { skipEmptyLines: "greedy" });
      tabela = r.data.map((l) => l.map((c) => celulaParaTexto(c)));
    } else if (/\.xlsx$/i.test(nome)) {
      const linhas = await readSheet(bytes.buffer);
      tabela = linhas.map((l) => l.map((c) => celulaParaTexto(c as string | number | boolean | Date | null)));
    } else {
      return { erro: "Formato não aceito. Use a planilha baixada do Google Forms em .xlsx ou .csv." };
    }
  } catch {
    return { erro: "Não foi possível ler a planilha. Baixe de novo do Google Forms (.xlsx ou .csv) e tente outra vez." };
  }

  const inicio = tabela.findIndex((l) => l.some((c) => c));
  if (inicio < 0) return { erro: "A planilha está vazia." };
  const cabecalho = tabela[inicio].map((c, i) => c || `Coluna ${i + 1}`);
  const linhas = tabela.slice(inicio + 1).filter((l) => l.some((c) => c)).map((l) => cabecalho.map((_, i) => l[i] ?? ""));
  if (!linhas.length) return { erro: "A planilha só tem o cabeçalho, sem respostas." };
  if (linhas.length > 3000) return { erro: "A planilha tem mais de 3.000 respostas. Divida em arquivos menores." };

  const [{ data: campos }, { data: salvos }] = await Promise.all([
    supabase.from("campos_definicao").select("*").eq("ativo", true),
    supabase.from("mapeamentos_forms").select("pergunta_normalizada, destino").eq("nucleo_id", nucleoId),
  ]);
  const doNucleo = ((campos ?? []) as CampoDefinicao[]).filter((c) => campoValeParaNucleo(c, nucleoId));
  const mapaSalvo = Object.fromEntries((salvos ?? []).map((m) => [m.pergunta_normalizada, m.destino]));

  const arquivoHash = createHash("sha256").update(bytes).digest("hex");
  const { data: anterior } = await supabase.from("importacoes_forms").select("criado_em")
    .eq("arquivo_hash", arquivoHash).order("criado_em", { ascending: false }).limit(1).maybeSingle();

  // A planilha precisa parecer a de respostas do formulário: se nenhuma coluna corresponde aos
  // campos principais (ex.: enviaram o relatório do banco), para aqui, antes da ligação e da prévia.
  const sugestoes = cabecalho.map((p) => sugerirDestino(p, doNucleo, mapaSalvo));
  const ESSENCIAIS = ["campo:nome", "campo:cpf", "campo:data_nascimento", "campo:turma"];
  const reconhecidos = ESSENCIAIS.filter((d) => sugestoes.includes(d));
  if (reconhecidos.length === 0) {
    return {
      erro: `Esta planilha não parece ser a de respostas do formulário de matrícula: nenhuma coluna corresponde a nome, CPF, data de nascimento ou turma (colunas encontradas: ${cabecalho.slice(0, 6).map((c) => `"${c}"`).join(", ")}${cabecalho.length > 6 ? "…" : ""}). Confira se escolheu o arquivo certo. O relatório do banco é importado em Mensalidades.`,
    };
  }

  return {
    arquivoNome: nome,
    arquivoHash,
    cabecalho,
    linhas,
    sugestoes,
    proibidas: cabecalho.map(perguntaProibida),
    exemplos: cabecalho.map((_, i) => linhas.find((l) => l[i])?.[i] ?? ""),
    jaImportadoEm: anterior?.criado_em ?? null,
  };
}

// ---------------------------------------------------------------------------
// Passos 2 e 3: prévia e confirmação (o servidor sempre refaz as contas)
// ---------------------------------------------------------------------------

export type EntradaImportacao = {
  nucleoId: string;
  temporada: number;
  arquivoNome: string;
  arquivoHash: string;
  cabecalho: string[];
  linhas: string[][];
  mapeamento: string[];
};

export type Previa = {
  criar: number;
  atualizar: number;
  problemas: { linha: number; nome: string; motivos: string[] }[];
  avisos: { linha: number; nome: string; aviso: string }[];
};

async function processar(supabase: NonNullable<Awaited<ReturnType<typeof clienteAdmin>>>, e: EntradaImportacao) {
  // a ligação precisa cobrir os campos essenciais, sem repetir destino
  const usados = e.mapeamento.filter((d, i) => d !== "ignorar" && !perguntaProibida(e.cabecalho[i]));
  const repetido = usados.find((d, i) => usados.indexOf(d) !== i);
  if (repetido) {
    const colunas = e.cabecalho.filter((_, i) => e.mapeamento[i] === repetido).map((c) => `"${c}"`).join(" e ");
    return { erro: `As colunas ${colunas} estão ligadas ao mesmo campo. Ligue cada campo a uma coluna só.` };
  }
  const faltando = [["campo:nome", "Nome completo"], ["campo:cpf", "CPF"], ["campo:data_nascimento", "Data de nascimento"], ["campo:turma", "Turma"]]
    .filter(([d]) => !usados.includes(d)).map(([, r]) => r);
  if (faltando.length) return { erro: `Ligue uma coluna a: ${faltando.join(", ")}.` };

  const [{ data: nucleo }, { data: campos }, { data: turmas }] = await Promise.all([
    supabase.from("nucleos").select("id, nome").eq("id", e.nucleoId).maybeSingle(),
    supabase.from("campos_definicao").select("*").eq("ativo", true),
    supabase.from("turmas").select("id, nome").eq("nucleo_id", e.nucleoId).eq("ativo", true),
  ]);
  if (!nucleo) return { erro: "Núcleo não encontrado. Recarregue a página." };

  // quais CPFs da planilha já estão cadastrados
  const cpfs = [...new Set(e.linhas.flatMap((l) => l.map((c) => c.replace(/\D/g, ""))).filter((c) => c.length === 11))];
  const existentes = new Set<string>();
  for (let i = 0; i < cpfs.length; i += 300) {
    const { data } = await supabase.from("atletas").select("cpf").in("cpf", cpfs.slice(i, i + 300));
    (data ?? []).forEach((a) => existentes.add(a.cpf as string));
  }

  const resultado = processarLinhas(e.linhas, {
    cabecalho: e.cabecalho,
    mapeamento: e.mapeamento,
    campos: ((campos ?? []) as CampoDefinicao[]).filter((c) => campoValeParaNucleo(c, e.nucleoId)),
    turmas: turmas ?? [],
    nucleoNome: nucleo.nome,
    temporada: e.temporada,
    cpfsExistentes: existentes,
  });
  return { resultado };
}

export async function previaImportacao(json: string): Promise<Previa | Falha> {
  const supabase = await clienteAdmin();
  if (!supabase) return { erro: "Só a administração pode importar formulários." };
  const r = await processar(supabase, JSON.parse(json) as EntradaImportacao);
  if ("erro" in r) return { erro: r.erro! };
  const { itens, problemas } = r.resultado!;
  return {
    criar: itens.filter((i) => i.acao === "criar").length,
    atualizar: itens.filter((i) => i.acao === "atualizar").length,
    problemas: problemas.map(({ linha, nome, motivos }) => ({ linha, nome, motivos })),
    avisos: itens.flatMap((i) => i.avisos.map((aviso) => ({ linha: i.linha, nome: i.nome, aviso }))),
  };
}

export type ResultadoImportacao = { criadas: number; atualizadas: number; problemas: number; avisos: number };

export async function confirmarImportacao(json: string): Promise<ResultadoImportacao | Falha> {
  const supabase = await clienteAdmin();
  if (!supabase) return { erro: "Só a administração pode importar formulários." };
  const e = JSON.parse(json) as EntradaImportacao;
  const r = await processar(supabase, e);
  if ("erro" in r) return { erro: r.erro! };
  const { itens, problemas } = r.resultado!;

  const { data, error } = await supabase.rpc("importar_formularios", {
    dados: {
      nucleo_id: e.nucleoId,
      temporada: e.temporada,
      arquivo_nome: e.arquivoNome,
      arquivo_hash: e.arquivoHash,
      mapeamento: e.cabecalho
        .map((p, i) => ({ pergunta_normalizada: normalizarPergunta(p), destino: perguntaProibida(p) ? "ignorar" : e.mapeamento[i] }))
        .filter((m, i, todos) => todos.findIndex((x) => x.pergunta_normalizada === m.pergunta_normalizada) === i),
      linhas: itens.map((i) => ({ linha: i.linha, ...i.payload })),
      pendencias: problemas.map((p) => ({ linha: p.linha, dados: { ...p.dados, __nome: p.nome }, problema: p.motivos.join(" "), bloqueante: true })),
      avisos: itens.reduce((n, i) => n + i.avisos.length, 0),
    },
  });
  if (error) {
    return { erro: `A importação não foi gravada (nada mudou). ${error.message}. Corrija a planilha e tente de novo; se continuar, avise quem cuida do sistema.` };
  }
  revalidatePath("/atletas", "layout");
  revalidatePath("/importar", "layout");
  const res = data as { criadas: number; atualizadas: number; problemas: number; avisos: number };
  return { criadas: res.criadas, atualizadas: res.atualizadas, problemas: res.problemas, avisos: res.avisos };
}

/** "Criar campo novo" na ligação: cria um campo de texto com o nome da pergunta. */
export async function criarCampoDaColuna(pergunta: string): Promise<{ destino: string; rotulo: string } | Falha> {
  const supabase = await clienteAdmin();
  if (!supabase) return { erro: "Só a administração pode criar campos." };
  if (perguntaProibida(pergunta)) return { erro: "Esta pergunta não é guardada pelo sistema (decisão do clube)." };
  const rotulo = pergunta.replace(/[:?]+\s*$/, "").replace(/\s+/g, " ").trim().slice(0, 80) || "Campo novo";
  const { data: existentes } = await supabase.from("campos_definicao").select("chave, ordem");
  const chave = chaveDoRotulo(rotulo, (existentes ?? []).map((c) => c.chave as string));
  const ordem = Math.max(0, ...(existentes ?? []).map((c) => c.ordem as number)) + 1;
  const { error } = await supabase.from("campos_definicao").insert({ chave, rotulo, tipo: "texto", ordem, local: "extra" });
  if (error) return { erro: error.code === "23505" ? "Já existe um campo com esse nome. Escolha-o na lista." : "Não foi possível criar o campo." };
  revalidatePath("/admin/campos");
  return { destino: `campo:${chave}`, rotulo };
}

// ---------------------------------------------------------------------------
// Pendências
// ---------------------------------------------------------------------------

export async function resolverPendencia(_: unknown, dados: FormData) {
  const supabase = await clienteAdmin();
  if (!supabase) return { erro: "Só a administração pode alterar pendências." };
  const usuario = await usuarioAtual();
  const { error } = await supabase.from("importacao_pendencias")
    .update({ resolvido: true, resolvido_por: usuario.id, resolvido_em: new Date().toISOString() })
    .eq("id", String(dados.get("id")));
  if (error) return { erro: "Não foi possível marcar como resolvida. Tente de novo." };
  revalidatePath("/importar", "layout");
  return { ok: "Pendência marcada como resolvida.", vez: Date.now() };
}

/**
 * Corrige uma linha com problema e importa na hora. Usa a ligação das colunas salva do núcleo.
 * Se ainda houver problema, a linha continua na lista com o motivo atualizado.
 */
export async function corrigirPendencia(_: unknown, form: FormData): Promise<{ erro?: string; campos?: string[]; vez?: number }> {
  const supabase = await clienteAdmin();
  if (!supabase) return { erro: "Só a administração pode corrigir pendências." };
  const id = String(form.get("id") ?? "");
  const { data: p } = await supabase.from("importacao_pendencias")
    .select("id, linha, dados, importacoes_forms(nucleo_id, temporada)").eq("id", id).maybeSingle();
  if (!p) return { erro: "Esta linha não existe mais. Recarregue a página." };
  const imp = p.importacoes_forms as unknown as { nucleo_id: string; temporada: number };

  const antigos = (p.dados ?? {}) as Record<string, string>;
  const cabecalho = Object.keys(antigos).filter((k) => k !== "__nome");
  const valores = cabecalho.map((_, i) => String(form.get(`v_${i}`) ?? "").trim());

  const [{ data: campos }, { data: salvos }, { data: turmas }, { data: nucleo }] = await Promise.all([
    supabase.from("campos_definicao").select("*").eq("ativo", true),
    supabase.from("mapeamentos_forms").select("pergunta_normalizada, destino").eq("nucleo_id", imp.nucleo_id),
    supabase.from("turmas").select("id, nome").eq("nucleo_id", imp.nucleo_id).eq("ativo", true),
    supabase.from("nucleos").select("nome").eq("id", imp.nucleo_id).maybeSingle(),
  ]);
  const doNucleo = ((campos ?? []) as CampoDefinicao[]).filter((c) => campoValeParaNucleo(c, imp.nucleo_id));
  const mapaSalvo = Object.fromEntries((salvos ?? []).map((m) => [m.pergunta_normalizada, m.destino]));
  const mapeamento = cabecalho.map((t) => sugerirDestino(t, doNucleo, mapaSalvo));

  const cpfs = valores.map((v) => v.replace(/\D/g, "")).filter((c) => c.length === 11);
  const { data: existentes } = cpfs.length ? await supabase.from("atletas").select("id, cpf").in("cpf", cpfs) : { data: [] };
  const { itens, problemas } = processarLinhas([valores], {
    cabecalho, mapeamento, campos: doNucleo, turmas: turmas ?? [], nucleoNome: nucleo?.nome ?? "",
    temporada: imp.temporada, cpfsExistentes: new Set((existentes ?? []).map((a) => a.cpf as string)),
  });

  const novosDados = { ...Object.fromEntries(cabecalho.map((t, i) => [t, valores[i]])), __nome: antigos.__nome };
  if (problemas.length) {
    const motivos = problemas[0].motivos;
    await supabase.from("importacao_pendencias").update({ dados: { ...novosDados, __nome: problemas[0].nome }, problema: motivos.join(" ") }).eq("id", id);
    revalidatePath("/importar/pendencias");
    return { erro: `Ainda há problema: ${motivos.join(" ")}`, campos: colunasComProblema(motivos, mapeamento).map((i) => `v_${i}`), vez: Date.now() };
  }

  const item = itens[0];
  const atletaId = (existentes ?? []).find((a) => a.cpf === item.cpf)?.id ?? null;
  const { error } = await supabase.rpc("salvar_atleta", { dados: { ...item.payload, id: atletaId } });
  if (error) return { erro: `Não foi possível importar: ${error.message}`, vez: Date.now() };

  const usuario = await usuarioAtual();
  await supabase.from("importacao_pendencias")
    .update({ dados: { ...novosDados, __nome: item.nome }, resolvido: true, resolvido_por: usuario.id, resolvido_em: new Date().toISOString() })
    .eq("id", id);
  revalidatePath("/importar", "layout");
  revalidatePath("/atletas", "layout");
  redirect(`/importar/pendencias?corrigida=${encodeURIComponent(item.nome)}&acao=${item.acao}`);
}
