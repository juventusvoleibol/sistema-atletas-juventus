import Link from "next/link";
import { AcaoComMotivo } from "@/components/AcaoComMotivo";
import { ConferirBoleto, type BoletoFila } from "@/components/ConferirBoleto";
import { FormAcao } from "@/components/FormAcao";
import { carregarAtletasAbertas } from "@/lib/conciliacao";
import { competenciaCurta } from "@/lib/competencia";
import { formatarReal } from "@/lib/formato";
import { formatarData } from "@/lib/normalizacao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";
import { conciliarAgora, desfazerConciliacao, salvarLimiares } from "../actions";

type Sugestao = { atletas?: { id: string; nome: string }[]; alocacoes?: { cobranca_id: string; valor: number }[]; preselecionar?: boolean; origem?: string };
type Resolvido = {
  id: string; sacado: string; nosso_numero: string; vencimento: string | null; valor: number; valor_cobrado: number | null;
  conciliacao: string; confianca: number | null; motivo: string | null; atualizado_em: string;
  pagamentos: { desfeito_em: string | null; pagamento_cobrancas: { valor_alocado: number; cobrancas: { competencia: string; atletas: { nome: string } | null } | null }[] }[];
};

const COMO: Record<string, string> = { automatica: "Automática", confirmada: "Confirmada", nao_mensalidade: "Não é mensalidade" };

/** A conferir: fila de revisão dos boletos pagos e os conciliados recentemente (com desfazer). */
export default async function AConferir() {
  const usuario = await exigirPapel(["admin", "financeiro"]);
  const supabase = await criarClienteServidor();
  const [{ data: fila, count }, { data: resolvidos }, { data: limiares }] = await Promise.all([
    supabase.from("boletos")
      .select("id, sacado, nosso_numero, vencimento, data_liquidacao, valor, valor_cobrado, confianca, motivo, sugestao", { count: "exact" })
      .eq("conciliacao", "a_conferir").order("confianca", { ascending: false, nullsFirst: false }).order("sacado").limit(100),
    supabase.from("boletos")
      .select("id, sacado, nosso_numero, vencimento, valor, valor_cobrado, conciliacao, confianca, motivo, atualizado_em, pagamentos(desfeito_em, pagamento_cobrancas(valor_alocado, cobrancas(competencia, atletas(nome))))")
      .in("conciliacao", ["automatica", "confirmada", "nao_mensalidade"]).order("atualizado_em", { ascending: false }).limit(60),
    supabase.from("configuracoes").select("chave, valor").in("chave", ["conciliacao_limiar_alto", "conciliacao_limiar_medio"]),
  ]);
  const limiar = (c: string, padrao: number) => Number(limiares?.find((l) => l.chave === c)?.valor ?? padrao);

  // atletas sugeridas e as mensalidades em aberto delas, para cada boleto da fila
  const idsSugeridos = [...new Set((fila ?? []).flatMap((b) => ((b.sugestao as Sugestao | null)?.atletas ?? []).map((a) => a.id)))];
  const abertas = new Map((await carregarAtletasAbertas(supabase, idsSugeridos)).map((a) => [a.id, a]));

  return (
    <>
      <div className="bloco">
        <div className="cabecalho-bloco">
          <h2>Boletos a conferir {count ? `(${count})` : ""}</h2>
          <FormAcao acao={conciliarAgora} rotulo="Conciliar de novo" rotuloEnviando="Conciliando…" classeBotao="botao pequeno" />
        </div>
        <p className="fraco" style={{ marginTop: -4 }}>
          Boletos pagos que o sistema não conseguiu ligar com segurança a uma atleta e a um mês. A sugestão já vem marcada: confira,
          troque a atleta, acrescente irmãos ou divida o valor entre meses. Use “Conciliar de novo” depois de gerar cobranças que faltavam.
        </p>
        {fila?.length ? fila.map((b) => {
          const s = (b.sugestao ?? {}) as Sugestao;
          const atletas = (s.atletas ?? []).map((a) => abertas.get(a.id)).filter((a) => !!a);
          const boleto: BoletoFila = {
            id: b.id, sacado: b.sacado, nossoNumero: b.nosso_numero, vencimento: b.vencimento, dataPagamento: b.data_liquidacao,
            valorPago: Number(b.valor_cobrado || b.valor), confianca: b.confianca === null ? null : Number(b.confianca), motivo: b.motivo,
          };
          const aindaAbertas = new Set(atletas.flatMap((a) => a.cobrancas.map((c) => c.id)));
          const marcadas = s.preselecionar ? (s.alocacoes ?? []).filter((x) => aindaAbertas.has(x.cobranca_id)) : [];
          // a chave muda quando a sugestão muda (ex.: depois de "Conciliar de novo"), para a marcação acompanhar
          return <ConferirBoleto key={`${b.id}:${JSON.stringify(s.atletas?.map((a) => a.id))}:${marcadas.map((m) => m.cobranca_id).join()}`} boleto={boleto} atletas={atletas} marcadas={marcadas} />;
        }) : (
          <p className="vazio" style={{ margin: 0 }}>Nada a conferir. <Link href="/mensalidades/importar" className="link">Importar relatório do Sicoob</Link></p>
        )}
      </div>

      <div className="bloco rolagem">
        <h2>Conciliados recentemente</h2>
        <table>
          <thead><tr><th>Sacado</th><th>Atleta e mês</th><th className="n">Valor</th><th>Como</th><th><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>
            {(resolvidos as unknown as Resolvido[] | null)?.length ? (resolvidos as unknown as Resolvido[]).map((b) => {
              const ativo = b.pagamentos.find((p) => !p.desfeito_em);
              const ligacoes = (ativo?.pagamento_cobrancas ?? []).map((pc) => `${pc.cobrancas?.atletas?.nome ?? "(excluída)"} ${pc.cobrancas ? competenciaCurta(pc.cobrancas.competencia) : ""}`);
              return (
                <tr key={b.id}>
                  <td>{b.sacado}<div className="fraco" style={{ fontSize: 12 }}>{b.nosso_numero}{b.vencimento && ` · venc. ${formatarData(b.vencimento)}`}</div></td>
                  <td>{b.conciliacao === "nao_mensalidade" ? <span className="fraco">{b.motivo}</span> : ligacoes.join(", ") || "—"}</td>
                  <td className="n">{formatarReal(Number(b.valor_cobrado || b.valor))}</td>
                  <td>
                    <span className={`selo ${b.conciliacao === "nao_mensalidade" ? "neutro" : "pago"}`}>{COMO[b.conciliacao]}</span>
                    {b.conciliacao === "automatica" && b.confianca !== null && <div className="fraco" style={{ fontSize: 12 }}>confiança {Math.round(Number(b.confianca) * 100)}%</div>}
                  </td>
                  <td className="n">
                    <AcaoComMotivo
                      acao={desfazerConciliacao} rotulo="Desfazer" titulo="Desfazer conciliação" perigo
                      explicacao={<>O boleto de <b>{b.sacado}</b> volta para a fila e as mensalidades que ele pagou voltam a ficar em aberto. Ele não volta a dar baixa sozinho.</>}
                      exemplo="Ex.: ligado à atleta errada" ocultos={{ boleto_id: b.id }}
                    />
                  </td>
                </tr>
              );
            }) : <tr><td colSpan={5} className="vazio">Nenhum boleto conciliado ainda.</td></tr>}
          </tbody>
        </table>
      </div>

      {usuario.papel === "admin" && (
        <div className="bloco">
          <details>
            <summary className="fraco">Limiares da conciliação (administração)</summary>
            <FormAcao acao={salvarLimiares} rotulo="Salvar limiares" classeBotao="botao pequeno">
              <div className="grade-2" style={{ maxWidth: 560, marginTop: 12 }}>
                <label className="campo">
                  <span>Baixa automática a partir de (%)</span>
                  <input name="alto" inputMode="numeric" defaultValue={Math.round(limiar("conciliacao_limiar_alto", 0.85) * 100)} />
                </label>
                <label className="campo">
                  <span>Sugestão marcada a partir de (%)</span>
                  <input name="medio" inputMode="numeric" defaultValue={Math.round(limiar("conciliacao_limiar_medio", 0.6) * 100)} />
                </label>
              </div>
            </FormAcao>
          </details>
        </div>
      )}
    </>
  );
}
