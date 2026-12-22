/** Apoio da tela de conciliação (servidor): atletas com as mensalidades em aberto. */
import type { criarClienteServidor } from "./supabase/server";

export type AtletaComAbertas = { id: string; nome: string; nucleo: string | null; cobrancas: { id: string; competencia: string; valor: number }[] };

export async function carregarAtletasAbertas(
  supabase: Awaited<ReturnType<typeof criarClienteServidor>>, ids: string[],
): Promise<AtletaComAbertas[]> {
  if (!ids.length) return [];
  const [{ data: atletas }, { data: cobs }] = await Promise.all([
    supabase.from("vw_atletas").select("id, nome, nucleo_nome").in("id", ids),
    supabase.from("cobrancas").select("id, atleta_id, competencia, valor_esperado").in("atleta_id", ids).eq("situacao", "em_aberto").order("competencia"),
  ]);
  return (atletas ?? []).map((a) => ({
    id: a.id as string, nome: a.nome as string, nucleo: a.nucleo_nome as string | null,
    cobrancas: (cobs ?? []).filter((c) => c.atleta_id === a.id).map((c) => ({ id: c.id as string, competencia: c.competencia as string, valor: Number(c.valor_esperado) })),
  })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

