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
