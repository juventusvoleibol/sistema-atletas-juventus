import Link from "next/link";
import { FormAcao } from "@/components/FormAcao";
import { MarcarTodas } from "@/components/MarcarTodas";
import { competenciaPadrao, competenciasDisponiveis, FORMAS_PAGAMENTO, hojeIso, lerCompetencia, nomeCompetencia } from "@/lib/competencia";
import { anoAtual, formatarReal } from "@/lib/formato";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";
import { filtroPainelGuardado } from "@/lib/filtro-painel";
import { registrarBaixaLote } from "../../actions";

/**
 * Baixa em lote: marca como pagas, de uma vez, as mensalidades de um mês
 * (ex.: janeiro de 2027, pago antes de o sistema entrar em uso).
 */
export default async function BaixaLote(props: PageProps<"/mensalidades/baixa-manual/lote">) {
  await exigirPapel(["admin", "financeiro"]);
  const busca = await props.searchParams;
  const supabase = await criarClienteServidor();
  const [{ data: temporadas }, { data: nucleos }] = await Promise.all([
    supabase.from("temporadas").select("ano, meses_cobrados").gte("ano", anoAtual() - 1).order("ano"),
    supabase.from("nucleos").select("id, nome").eq("ativo", true).order("nome"),
  ]);
  const temps = (temporadas ?? []) as { ano: number; meses_cobrados: number[] }[];
  // sem mês no endereço: o mesmo mês que ficou escolhido no painel
  const competencia = lerCompetencia(String(busca.competencia ?? (await filtroPainelGuardado()).competencia ?? "")) ?? competenciaPadrao(temps);
  const nucleo = String(busca.nucleo ?? "");
  const opcoes = competenciasDisponiveis(temps);

  let consulta = supabase.from("vw_cobrancas").select("id, atleta_nome, nucleo_nome, turma_nome, valor_esperado, situacao_atual")
    .eq("competencia", competencia).eq("situacao", "em_aberto").gt("valor_esperado", 0).order("atleta_nome");
  if (nucleo) consulta = consulta.eq("nucleo_id", nucleo);
  const { data: abertas } = await consulta.limit(2000);
  const volta = `/mensalidades/baixa-manual/lote?${new URLSearchParams({ competencia: competencia.slice(0, 7), ...(nucleo ? { nucleo } : {}) })}`;
  const hoje = hojeIso();

  return (
    <>
      <p><Link href="/mensalidades/baixa-manual" prefetch={false} className="link">← Baixa manual</Link></p>
      <form className="filtros" role="search">
        <select name="competencia" defaultValue={competencia.slice(0, 7)} aria-label="Mês">
          {opcoes.map((c) => <option key={c} value={c.slice(0, 7)}>{nomeCompetencia(c)}</option>)}
        </select>
        <select name="nucleo" defaultValue={nucleo} aria-label="Núcleo">
          <option value="">Núcleo (todos)</option>
          {(nucleos ?? []).map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}
        </select>
        <button className="botao">Ver</button>
      </form>

      <div className="bloco rolagem">
        <h2>Baixa em lote: {nomeCompetencia(competencia)}</h2>
        <p className="fraco" style={{ marginTop: -4 }}>
          Marque quem já pagou. Cada atleta marcada recebe um pagamento com o valor da mensalidade. Se algo sair errado, cada pagamento pode ser desfeito na aba Baixa manual.
        </p>
        {abertas?.length ? (
          <FormAcao id="lote" acao={registrarBaixaLote} rotulo="Marcar como pagas" rotuloEnviando="Gravando…"
            confirmar={`As mensalidades marcadas de ${nomeCompetencia(competencia)} serão registradas como pagas.`}>
            <input type="hidden" name="volta" value={volta} />
            <table>
              <thead><tr><th style={{ width: 32 }}><MarcarTodas formulario="lote" campo="cobrancas" /></th><th>Atleta</th><th className="ocultar-movel">Núcleo</th><th className="ocultar-movel">Turma</th><th className="n">Valor</th></tr></thead>
              <tbody>
                {abertas.map((c) => (
                  <tr key={c.id}>
                    <td><input type="checkbox" name="cobrancas" value={c.id} aria-label={c.atleta_nome ?? ""} /></td>
                    <td>{c.atleta_nome}</td>
                    <td className="ocultar-movel fraco">{c.nucleo_nome}</td>
                    <td className="ocultar-movel fraco">{c.turma_nome}</td>
                    <td className="n">{formatarReal(c.valor_esperado)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="grade-2" style={{ marginTop: 16, maxWidth: 640 }}>
              <label className="campo">
                <span>Forma</span>
                <select name="forma" defaultValue="outro">
                  {["pix", "dinheiro", "transferencia", "outro"].map((f) => <option key={f} value={f}>{FORMAS_PAGAMENTO[f]}</option>)}
                </select>
              </label>
              <label className="campo">
                <span>Data do pagamento</span>
                <input type="date" name="data" defaultValue={hoje} max={hoje} />
              </label>
              <label className="campo" style={{ gridColumn: "1 / -1" }}>
                <span>Observação</span>
                <input name="observacao" defaultValue="Pago antes de o sistema entrar em uso" />
              </label>
            </div>
          </FormAcao>
        ) : (
          <p className="fraco" style={{ margin: 0 }}>Nenhuma mensalidade em aberto em {nomeCompetencia(competencia)}{nucleo ? " neste núcleo" : ""}. Se as cobranças do mês ainda não foram geradas, gere pelo Painel.</p>
        )}
      </div>
    </>
  );
}
