"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { nomeCompetencia, lerCompetencia } from "@/lib/competencia";
import { erro, ok, type EstadoAcao } from "@/lib/estado-acao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { formatarReal, lerValor } from "@/lib/formato";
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
export async function verificarRelatorio(hash: string, chaves: string[]): Promise<{ erro?: string; jaImportado?: { em: string; por: string | null }; existentes: string[] }> {
  const supabase = await clienteFinanceiro();
  if (!supabase) return { erro: "Só a administração e o financeiro podem importar o relatório do banco.", existentes: [] };
  const { data: anterior } = await supabase.from("relatorios_banco").select("criado_em, perfis(nome)").eq("arquivo_hash", hash).order("criado_em").limit(1).maybeSingle();
  const numeros = [...new Set(chaves.map((c) => c.split("|")[0]))].slice(0, 5000);
  const existentes = new Set<string>();
  for (let i = 0; i < numeros.length; i += 300) {
    const { data } = await supabase.from("boletos").select("nosso_numero, data_liquidacao").in("nosso_numero", numeros.slice(i, i + 300));
    (data ?? []).forEach((b) => existentes.add(`${b.nosso_numero}|${b.data_liquidacao}`));
  }
  return {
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
  voltarCom("/mensalidades/importar",
    `Relatório importado: ${r.novos} ${r.novos === 1 ? "boleto novo" : "boletos novos"}${r.repetidos ? ` (${r.repetidos} já estavam no sistema e foram ignorados)` : ""}. ` +
    `${pagos} ${pagos === 1 ? "pago ficou" : "pagos ficaram"} na aba A conferir até a conciliação.`);
}
