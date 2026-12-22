"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { nomeCompetencia, lerCompetencia } from "@/lib/competencia";
import { erro, ok, type EstadoAcao } from "@/lib/estado-acao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { formatarReal, lerValor } from "@/lib/formato";
import { carregarAtletasAbertas, type AtletaComAbertas } from "@/lib/conciliacao";
import { normalizar } from "@/lib/normalizacao";
import { usuarioAtual } from "@/lib/usuario";

/** Gera as cobranças do mês (não duplica as que já existem). */
export async function gerarCobrancas(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const usuario = await usuarioAtual();
  if (usuario.papel !== "admin" && usuario.papel !== "financeiro") return erro("Só a administração e o financeiro podem gerar cobranças.");
  const competencia = lerCompetencia(String(dados.get("competencia")));
  if (!competencia) return erro("Mês inválido. Recarregue a página.");

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("gerar_cobrancas", { p_competencia: competencia });
  if (error) return erro(error.code === "P0001" || error.code === "42501" ? error.message : "Não foi possível gerar as cobranças. Tente de novo.");
  const r = data as { criadas: number; ja_existiam: number; sem_preco: number; mes_sem_cobranca: boolean };
  revalidatePath("/mensalidades", "layout");
  revalidatePath("/atletas", "layout");
  if (r.mes_sem_cobranca) return ok(`${nomeCompetencia(competencia)} não é um mês cobrado nesta temporada.`);
  // volta ao painel com o resultado no topo (o botão some quando as cobranças existem)
  const volta = String(dados.get("volta") ?? "");
  const p = new URLSearchParams(volta.startsWith("?") ? volta.slice(1) : "");
  p.set("competencia", competencia.slice(0, 7));
  p.set("geradas", String(r.criadas));
  p.set("existentes", String(r.ja_existiam));
  p.set("sem_preco", String(r.sem_preco));
  redirect(`/mensalidades?${p}`);
}

// ---------------------------------------------------------------------------
// Etapa 7b: baixa manual, desfazer, isentar/cancelar, baixa em lote
// ---------------------------------------------------------------------------

const FORMAS = ["pix", "dinheiro", "transferencia", "outro"];

async function clienteFinanceiro() {
  const usuario = await usuarioAtual();
  if (usuario.papel !== "admin" && usuario.papel !== "financeiro") return null;
  return criarClienteServidor();
}

/** Volta para a página de onde veio, com a mensagem de sucesso no topo. */
function voltarCom(volta: FormDataEntryValue | null, mensagem: string): never {
  const destino = String(volta ?? "/mensalidades/baixa-manual");
  const url = new URL(destino.startsWith("/") ? destino : "/mensalidades/baixa-manual", "http://x");
  url.searchParams.delete("aviso");
  ["geradas", "existentes", "sem_preco", "salvo", "criada"].forEach((p) => url.searchParams.delete(p));
  url.searchParams.set("aviso", mensagem);
  revalidatePath("/mensalidades", "layout");
  revalidatePath("/atletas", "layout");
  redirect(`${url.pathname}${url.search}`);
}

function mensagemDoBanco(e: { code?: string; message: string }): EstadoAcao {
  return erro(e.code === "P0001" || e.code === "42501" ? e.message : "Não foi possível gravar. Tente de novo; se continuar, avise quem cuida do sistema.");
}

export async function registrarPagamento(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const supabase = await clienteFinanceiro();
  if (!supabase) return erro("Só a administração e o financeiro podem registrar pagamentos.");
  const cobrancas = dados.getAll("cobrancas").map(String);
  const valor = lerValor(String(dados.get("valor") ?? ""));
  const forma = String(dados.get("forma") ?? "");
  const data = String(dados.get("data") ?? "");
  if (!cobrancas.length) return erro("Marque pelo menos um mês.");
  if (valor === null || Number.isNaN(valor) || valor <= 0) return erro("Informe o valor recebido, por exemplo 135,00.");
  if (!FORMAS.includes(forma)) return erro("Escolha a forma de pagamento.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return erro("Informe a data do pagamento.");

  const { error } = await supabase.rpc("registrar_pagamento_manual", {
    p_atleta: String(dados.get("atleta_id")), p_cobrancas: cobrancas, p_valor: valor, p_forma: forma, p_data: data,
    p_observacao: String(dados.get("observacao") ?? ""),
  });
  if (error) return mensagemDoBanco(error);
  const nome = String(dados.get("atleta_nome") ?? "a atleta");
  voltarCom(dados.get("volta"), `Pagamento de ${nome} registrado: ${cobrancas.length} ${cobrancas.length === 1 ? "mês" : "meses"}, ${formatarReal(valor)}.`);
}

export async function desfazerPagamento(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const supabase = await clienteFinanceiro();
  if (!supabase) return erro("Só a administração e o financeiro podem desfazer pagamentos.");
  const { error } = await supabase.rpc("desfazer_pagamento", { p_pagamento: String(dados.get("pagamento_id")), p_motivo: String(dados.get("motivo") ?? "") });
  if (error) return mensagemDoBanco(error);
  voltarCom(dados.get("volta"), "Pagamento desfeito. Os meses voltaram a ficar em aberto, e o registro continua no histórico.");
}

export async function alterarSituacaoCobranca(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const supabase = await clienteFinanceiro();
  if (!supabase) return erro("Só a administração e o financeiro podem alterar cobranças.");
  const situacao = String(dados.get("situacao"));
  if (!["isenta", "cancelada", "em_aberto"].includes(situacao)) return erro("Ação inválida.");
  const { error } = await supabase.rpc("alterar_situacao_cobranca", {
    p_cobranca: String(dados.get("cobranca_id")), p_situacao: situacao, p_motivo: String(dados.get("motivo") ?? ""),
  });
  if (error) return mensagemDoBanco(error);
  const texto = { isenta: "Mês isento.", cancelada: "Cobrança cancelada.", em_aberto: "Mês reaberto." }[situacao]!;
  voltarCom(dados.get("volta"), texto);
}

export async function registrarBaixaLote(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const supabase = await clienteFinanceiro();
  if (!supabase) return erro("Só a administração e o financeiro podem dar baixa.");
  const cobrancas = dados.getAll("cobrancas").map(String);
  const forma = String(dados.get("forma") ?? "");
  const data = String(dados.get("data") ?? "");
  if (!cobrancas.length) return erro("Marque pelo menos uma atleta.");
  if (!FORMAS.includes(forma)) return erro("Escolha a forma de pagamento.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return erro("Informe a data do pagamento.");
  const { data: n, error } = await supabase.rpc("registrar_baixa_lote", {
    p_cobrancas: cobrancas, p_forma: forma, p_data: data, p_observacao: String(dados.get("observacao") ?? ""),
  });
  if (error) return mensagemDoBanco(error);
  voltarCom(dados.get("volta"), `Baixa em lote registrada: ${n} ${n === 1 ? "mensalidade marcada" : "mensalidades marcadas"} como pagas.`);
}

// ---------------------------------------------------------------------------
// Etapa 7c: relatório do Sicoob (lido no navegador; aqui só confere e grava)
// ---------------------------------------------------------------------------

export type BoletoEnviado = {
  grupo_codigo: number | null; grupo_titulo: string; classificacao: string; sacado: string; nosso_numero: string; seu_numero: string | null;
  valor: number | null; valor_cobrado: number | null; valor_mora: number | null; valor_desconto: number | null; valor_acrescimos: number | null;
  vencimento: string | null; data_liquidacao: string; data_credito: string | null; data_limite: string | null;
};

/** Antes de gravar: este arquivo já foi importado? Quais boletos já estão no sistema? */
export type SituacaoMes = { competencia: string; situacao: "gerado" | "sera_gerado" | "fora" };

export async function verificarRelatorio(hash: string, chaves: string[], mesesPagos: string[] = []): Promise<{ erro?: string; jaImportado?: { em: string; por: string | null }; existentes: string[]; meses: SituacaoMes[] }> {
  const supabase = await clienteFinanceiro();
  if (!supabase) return { erro: "Só a administração e o financeiro podem importar o relatório do banco.", existentes: [], meses: [] };
  const { data: anterior } = await supabase.from("relatorios_banco").select("criado_em, perfis(nome)").eq("arquivo_hash", hash).order("criado_em").limit(1).maybeSingle();
  const numeros = [...new Set(chaves.map((c) => c.split("|")[0]))].slice(0, 5000);
  const existentes = new Set<string>();
  for (let i = 0; i < numeros.length; i += 300) {
    const { data } = await supabase.from("boletos").select("nosso_numero, data_liquidacao").in("nosso_numero", numeros.slice(i, i + 300));
    (data ?? []).forEach((b) => existentes.add(`${b.nosso_numero}|${b.data_liquidacao}`));
  }
  // meses pagos pelos boletos (pelo vencimento): já gerados, serão gerados ao importar, ou fora da temporada
  const meses: SituacaoMes[] = [];
  const { data: temps } = await supabase.from("temporadas").select("ano, meses_cobrados");
  for (const m of [...new Set(mesesPagos.map((x) => lerCompetencia(x)).filter((x): x is string => !!x))].sort().slice(0, 24)) {
    const { count } = await supabase.from("cobrancas").select("id", { count: "exact", head: true }).eq("competencia", m);
    const t = (temps ?? []).find((x) => x.ano === Number(m.slice(0, 4)));
    const cobrado = !!t && (t.meses_cobrados as number[]).includes(Number(m.slice(5, 7)));
    meses.push({ competencia: m, situacao: count ? "gerado" : cobrado ? "sera_gerado" : "fora" });
  }
  return {
    meses,
    jaImportado: anterior ? { em: anterior.criado_em as string, por: (anterior.perfis as unknown as { nome: string } | null)?.nome ?? null } : undefined,
    existentes: chaves.filter((c) => existentes.has(c)),
  };
}

const CLASSIFICACOES = ["pago", "baixa_prazo", "cancelado", "nao_classificado"];
const dataOuNulo = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const numeroOuNulo = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e7 ? Math.round(v * 100) / 100 : null);
const textoCurto = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Grava o relatório: todas as linhas lidas, sem duplicar. Não dá baixa em nada (isso é a conciliação). */
export async function importarRelatorio(dados: {
  arquivo_nome: string; arquivo_hash: string; formato: string; periodo_ini: string | null; periodo_fim: string | null;
  boletos: BoletoEnviado[]; conferencia: unknown[];
}): Promise<{ erro?: string }> {
  const supabase = await clienteFinanceiro();
  if (!supabase) return { erro: "Só a administração e o financeiro podem importar o relatório do banco." };
  if (!Array.isArray(dados.boletos) || dados.boletos.length > 5000) return { erro: "Relatório grande demais. Importe períodos menores." };

  // o arquivo foi lido no navegador: confere cada campo antes de gravar
  const boletos = dados.boletos.map((b) => ({
    grupo_codigo: Number.isInteger(b.grupo_codigo) ? b.grupo_codigo : null,
    grupo_titulo: textoCurto(b.grupo_titulo, 120),
    classificacao: CLASSIFICACOES.includes(b.classificacao) ? b.classificacao : "nao_classificado",
    sacado: textoCurto(b.sacado, 200),
    nosso_numero: textoCurto(b.nosso_numero, 30),
    seu_numero: textoCurto(b.seu_numero, 40) || null,
    valor: numeroOuNulo(b.valor), valor_cobrado: numeroOuNulo(b.valor_cobrado), valor_mora: numeroOuNulo(b.valor_mora),
    valor_desconto: numeroOuNulo(b.valor_desconto), valor_acrescimos: numeroOuNulo(b.valor_acrescimos),
    vencimento: dataOuNulo(b.vencimento), data_liquidacao: dataOuNulo(b.data_liquidacao),
    data_credito: dataOuNulo(b.data_credito), data_limite: dataOuNulo(b.data_limite),
  }));
  const ruim = boletos.findIndex((b) => !b.sacado || !b.nosso_numero || !b.data_liquidacao || (b.valor === null && b.valor_cobrado === null));
  if (ruim >= 0) return { erro: `O boleto ${boletos[ruim].nosso_numero || ruim + 1} está incompleto. Leia o arquivo de novo.` };

  const { data, error } = await supabase.rpc("importar_relatorio_banco", {
    p: {
      arquivo_nome: textoCurto(dados.arquivo_nome, 200), arquivo_hash: textoCurto(dados.arquivo_hash, 64),
      formato: dados.formato === "pdf" ? "pdf" : "planilha",
      periodo_ini: dataOuNulo(dados.periodo_ini), periodo_fim: dataOuNulo(dados.periodo_fim),
      boletos, conferencia: Array.isArray(dados.conferencia) ? dados.conferencia.slice(0, 50) : [],
    },
  });
  if (error) {
    return { erro: error.code === "P0001" || error.code === "42501" ? error.message : `O relatório não foi gravado (nada mudou). ${error.message}` };
  }
  const r = data as { novos: number; repetidos: number; por_classificacao: Record<string, { quantidade: number }> };
  const pagos = r.por_classificacao.pago?.quantidade ?? 0;
  const base = `Relatório importado: ${r.novos} ${r.novos === 1 ? "boleto novo" : "boletos novos"}${r.repetidos ? ` (${r.repetidos} já estavam no sistema e foram ignorados)` : ""}.`;
  if (!pagos) voltarCom("/mensalidades/importar", `${base} Nenhum boleto pago para conciliar.`);
  const meses = await gerarMesesDosBoletos(supabase);
  const { data: c, error: erroConc } = await supabase.rpc("conciliar_boletos");
  if (erroConc) voltarCom("/mensalidades/conferir", `${base}${meses} A conciliação não rodou; use “Conciliar de novo” na aba A conferir.`);
  voltarCom("/mensalidades/conferir", `${base}${meses} ${textoConciliacao(c as ResultadoConciliacao)}`);
}

// ---------------------------------------------------------------------------
// Etapa 7d: conciliação e fila de revisão
// ---------------------------------------------------------------------------

type ResultadoConciliacao = { automaticos: number; a_conferir: number; sem_sugestao: number };
const textoConciliacao = (r: ResultadoConciliacao) =>
  `${r.automaticos} ${r.automaticos === 1 ? "boleto deu baixa sozinho" : "boletos deram baixa sozinhos"}; ` +
  `${r.a_conferir + r.sem_sugestao} ${r.a_conferir + r.sem_sugestao === 1 ? "ficou" : "ficaram"} para conferir.`;

/** Gera as cobranças dos meses que os boletos pagos estão pagando e ainda não existem; devolve o texto do que fez. */
async function gerarMesesDosBoletos(supabase: Awaited<ReturnType<typeof criarClienteServidor>>): Promise<string> {
  const { data } = await supabase.rpc("gerar_meses_dos_boletos");
  const r = data as { gerados: { competencia: string; criadas: number }[]; fora_da_temporada: string[] } | null;
  if (!r) return "";
  const partes: string[] = [];
  if (r.gerados.length) partes.push(`Cobranças geradas automaticamente: ${r.gerados.map((g) => nomeCompetencia(g.competencia)).join(", ")}.`);
  if (r.fora_da_temporada.length) partes.push(`Boletos de ${r.fora_da_temporada.map(nomeCompetencia).join(", ")} ficaram para conferir: o mês não é cobrado ou a temporada não está cadastrada.`);
  return partes.length ? ` ${partes.join(" ")}` : "";
}

export async function conciliarAgora(): Promise<EstadoAcao> {
  const supabase = await clienteFinanceiro();
  if (!supabase) return erro("Só a administração e o financeiro podem conciliar boletos.");
  const meses = await gerarMesesDosBoletos(supabase);
  const { data, error } = await supabase.rpc("conciliar_boletos");
  if (error) return mensagemDoBanco(error);
  voltarCom("/mensalidades/conferir", `Conciliação feita: ${textoConciliacao(data as ResultadoConciliacao)}${meses}`);
}

export async function confirmarBoleto(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const supabase = await clienteFinanceiro();
  if (!supabase) return erro("Só a administração e o financeiro podem conciliar boletos.");
  let alocacoes: { cobranca_id: string; valor: number }[];
  try {
    alocacoes = (JSON.parse(String(dados.get("alocacoes") ?? "[]")) as { cobranca_id: string; valor: number }[])
      .map((a) => ({ cobranca_id: String(a.cobranca_id), valor: Math.round(Number(a.valor) * 100) / 100 }));
  } catch {
    return erro("Não foi possível ler a distribuição. Recarregue a página.");
  }
  if (!alocacoes.length) return erro("Marque pelo menos uma mensalidade.");
  if (alocacoes.some((a) => !Number.isFinite(a.valor) || a.valor < 0)) return erro("Confira os valores distribuídos.");
  const { error } = await supabase.rpc("confirmar_boleto", {
    p_boleto: String(dados.get("boleto_id")), p_alocacoes: alocacoes, p_lembrar: dados.get("lembrar") === "on",
  });
  if (error) return mensagemDoBanco(error);
  // o que foi aprendido pode resolver outros boletos do mesmo sacado
  const { data } = await supabase.rpc("conciliar_boletos");
  const r = data as ResultadoConciliacao | null;
  voltarCom("/mensalidades/conferir", `Boleto conciliado.${r?.automaticos ? ` Com o que foi aprendido, mais ${r.automaticos} ${r.automaticos === 1 ? "boleto deu baixa" : "boletos deram baixa"}.` : ""}`);
}

export async function naoMensalidade(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const supabase = await clienteFinanceiro();
  if (!supabase) return erro("Só a administração e o financeiro podem conciliar boletos.");
  const { error } = await supabase.rpc("marcar_nao_mensalidade", { p_boleto: String(dados.get("boleto_id")), p_motivo: String(dados.get("motivo") ?? "") });
  if (error) return mensagemDoBanco(error);
  voltarCom("/mensalidades/conferir", "Boleto marcado como “não é mensalidade”.");
}

export async function desfazerConciliacao(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const supabase = await clienteFinanceiro();
  if (!supabase) return erro("Só a administração e o financeiro podem desfazer conciliações.");
  const { error } = await supabase.rpc("desfazer_conciliacao", { p_boleto: String(dados.get("boleto_id")), p_motivo: String(dados.get("motivo") ?? "") });
  if (error) return mensagemDoBanco(error);
  voltarCom("/mensalidades/conferir", "Conciliação desfeita. O boleto voltou para a fila e as mensalidades voltaram a ficar em aberto.");
}

/** Procura atletas pelo nome (ou pelo nome de quem é responsável) com as mensalidades em aberto. */
export async function buscarAtletasAbertas(q: string): Promise<AtletaComAbertas[]> {
  const supabase = await clienteFinanceiro();
  const termo = normalizar(q).replace(/[%_,()]/g, " ").trim();
  if (!supabase || termo.length < 2) return [];
  const [{ data: porNome }, { data: resps }] = await Promise.all([
    supabase.from("atletas").select("id").ilike("nome_normalizado", `%${termo}%`).limit(15),
    supabase.from("responsaveis").select("id").ilike("nome_normalizado", `%${termo}%`).limit(15),
  ]);
  let ids = (porNome ?? []).map((a) => a.id as string);
  if (resps?.length) {
    const { data: lig } = await supabase.from("atleta_responsaveis").select("atleta_id").in("responsavel_id", resps.map((r) => r.id));
    ids = [...new Set([...ids, ...(lig ?? []).map((l) => l.atleta_id as string)])];
  }
  return carregarAtletasAbertas(supabase, ids.slice(0, 15));
}

export async function salvarLimiares(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const usuario = await usuarioAtual();
  if (usuario.papel !== "admin") return erro("Só a administração muda os limiares.");
  const alto = Number(String(dados.get("alto")).replace(",", ".")) / 100;
  const medio = Number(String(dados.get("medio")).replace(",", ".")) / 100;
  if (!(alto > 0 && alto <= 1 && medio > 0 && medio < alto)) return erro("Use números de 1 a 100, com o limiar da baixa automática maior que o da sugestão.");
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("configuracoes").upsert([
    { chave: "conciliacao_limiar_alto", valor: alto, descricao: "A partir desta confiança, a baixa é automática" },
    { chave: "conciliacao_limiar_medio", valor: medio, descricao: "A partir desta confiança, vai para a fila com sugestão" },
  ]);
  if (error) return erro("Não foi possível salvar. Tente de novo.");
  revalidatePath("/mensalidades/conferir");
  return ok("Limiares salvos. Valem para as próximas conciliações.");
}

export type ResumoAtleta = {
  id: string; nome: string; cpf: string | null; nascimento: string | null; nucleo: string | null; turma: string | null; categoria: string | null;
  matricula: { temporada: number; situacao: string; entrada: string | null } | null;
  responsaveis: { nome: string; parentesco: string; cpf: string | null; celular: string | null; email: string | null; financeiro: boolean }[];
  desconto: { tipo: string | null; valor: number | null; motivo: string | null } | null;
  mensalidades: { competencia: string; valor: number; situacao: string; forma: string | null; data: string | null }[];
  sacados: string[];
};

/** Resumo do cadastro para conferir na fila (janela por cima da tela). */
export async function resumoAtleta(id: string): Promise<ResumoAtleta | null> {
  const supabase = await clienteFinanceiro();
  if (!supabase || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [{ data: a }, { data: mat }, { data: lig }, { data: fin }, { data: cobs }, { data: vinc }] = await Promise.all([
    supabase.from("vw_atletas").select("id, nome, cpf, data_nascimento, nucleo_nome, turma_nome, categoria_nome").eq("id", id).maybeSingle(),
    supabase.from("matriculas").select("temporada, situacao, data_entrada").eq("atleta_id", id).order("temporada", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("atleta_responsaveis").select("parentesco, financeiro, responsaveis(nome, cpf, celular, email)").eq("atleta_id", id),
    supabase.from("atleta_financeiro").select("desconto_tipo, desconto_valor, desconto_motivo").eq("atleta_id", id).maybeSingle(),
    supabase.from("vw_cobrancas").select("competencia, valor_esperado, situacao_atual, pagamento_forma, pagamento_data").eq("atleta_id", id).order("competencia", { ascending: false }).limit(12),
    supabase.from("vinculo_sacado_atletas").select("vinculos_sacado(sacado_normalizado)").eq("atleta_id", id),
  ]);
  if (!a) return null;
  type R = { nome: string; cpf: string | null; celular: string | null; email: string | null };
  return {
    id, nome: a.nome as string, cpf: a.cpf as string | null, nascimento: a.data_nascimento as string | null,
    nucleo: a.nucleo_nome as string | null, turma: a.turma_nome as string | null, categoria: a.categoria_nome as string | null,
    matricula: mat ? { temporada: mat.temporada as number, situacao: mat.situacao as string, entrada: mat.data_entrada as string | null } : null,
    responsaveis: (lig ?? []).map((l) => ({ ...(l.responsaveis as unknown as R), parentesco: l.parentesco as string, financeiro: l.financeiro as boolean }))
      .sort((x, y) => Number(y.financeiro) - Number(x.financeiro)),
    desconto: fin ? { tipo: fin.desconto_tipo as string | null, valor: fin.desconto_valor as number | null, motivo: fin.desconto_motivo as string | null } : null,
    mensalidades: (cobs ?? []).map((c) => ({ competencia: c.competencia as string, valor: Number(c.valor_esperado), situacao: c.situacao_atual as string,
      forma: c.pagamento_forma as string | null, data: c.pagamento_data as string | null })),
    sacados: (vinc ?? []).map((v) => (v.vinculos_sacado as unknown as { sacado_normalizado: string } | null)?.sacado_normalizado).filter((s): s is string => !!s),
  };
}

/** Troca o visual das telas de Mensalidades (novo ou o anterior). Fica guardado neste navegador. */
export async function trocarVisual(dados: FormData) {
  const { cookies } = await import("next/headers");
  const v = dados.get("visual") === "antigo" ? "antigo" : "novo";
  (await cookies()).set("visual_mensalidades", v, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true });
  revalidatePath("/mensalidades", "layout");
}
