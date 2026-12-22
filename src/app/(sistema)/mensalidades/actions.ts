"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { nomeCompetencia, lerCompetencia } from "@/lib/competencia";
import { erro, ok, type EstadoAcao } from "@/lib/estado-acao";
import { criarClienteServidor } from "@/lib/supabase/server";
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
