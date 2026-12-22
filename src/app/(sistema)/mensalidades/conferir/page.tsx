import Link from "next/link";
import { AcaoComMotivo } from "@/components/AcaoComMotivo";
import { FormAcao } from "@/components/FormAcao";
import { LinhaFila } from "@/components/LinhaFila";
import type { BoletoFila } from "@/components/ConferirBoleto";
import { carregarAtletasAbertas } from "@/lib/conciliacao";
import { competenciaCurta } from "@/lib/competencia";
import { formatarReal } from "@/lib/formato";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";
import { visualMensalidades } from "@/lib/visual";
import { conciliarAgora, desfazerConciliacao, salvarLimiares } from "../actions";
import { ConferirAntigo } from "./antigo";

type Sugestao = { atletas?: { id: string; nome: string }[]; alocacoes?: { cobranca_id: string; valor: number }[]; preselecionar?: boolean };
type Resolvido = {
  id: string; sacado: string; nosso_numero: string; valor: number; valor_cobrado: number | null;
  conciliacao: string; confianca: number | null; motivo: string | null;
  pagamentos: { desfeito_em: string | null; pagamento_cobrancas: { cobrancas: { competencia: string; atletas: { nome: string } | null } | null }[] }[];
};
const COMO: Record<string, string> = { automatica: "automática", confirmada: "confirmada", nao_mensalidade: "não é mensalidade" };

/** A conferir: fila de revisão dos boletos pagos (uma linha por boleto) e os já conciliados (recolhidos). */
export default async function AConferir() {
  const usuario = await exigirPapel(["admin", "financeiro"]);
  if ((await visualMensalidades()) === "antigo") return <ConferirAntigo papel={usuario.papel} />;

  const supabase = await criarClienteServidor();
  const [{ data: fila, count }, { data: resolvidos, count: totalResolvidos }, { data: limiares }] = await Promise.all([
    supabase.from("boletos")
      .select("id, sacado, nosso_numero, vencimento, data_liquidacao, valor, valor_cobrado, confianca, motivo, sugestao", { count: "exact" })
      .eq("conciliacao", "a_conferir").order("confianca", { ascending: false, nullsFirst: false }).order("sacado").limit(100),
    supabase.from("boletos")
      .select("id, sacado, nosso_numero, valor, valor_cobrado, conciliacao, confianca, motivo, pagamentos(desfeito_em, pagamento_cobrancas(cobrancas(competencia, atletas(nome))))", { count: "exact" })
      .in("conciliacao", ["automatica", "confirmada", "nao_mensalidade"]).order("atualizado_em", { ascending: false }).limit(100),
    supabase.from("configuracoes").select("chave, valor").in("chave", ["conciliacao_limiar_alto", "conciliacao_limiar_medio"]),
  ]);
  const limiar = (c: string, padrao: number) => Number(limiares?.find((l) => l.chave === c)?.valor ?? padrao);
  const ids = [...new Set((fila ?? []).flatMap((b) => ((b.sugestao as Sugestao | null)?.atletas ?? []).map((a) => a.id)))];
  const abertas = new Map((await carregarAtletasAbertas(supabase, ids)).map((a) => [a.id, a]));
  const lista = (resolvidos ?? []) as unknown as Resolvido[];

  return (
    <>
      <div className="bloco">
        <div className="cabecalho-bloco">
          <h2>{count ? `${count} ${count === 1 ? "boleto para conferir" : "boletos para conferir"}` : "Nada para conferir"}</h2>
          <FormAcao acao={conciliarAgora} rotulo="Conciliar de novo" rotuloEnviando="Conciliando…" classeBotao="botao discreto pequeno" />
        </div>
        {fila?.length ? (
          <>
            <p className="fraco fila-dica">Confira a sugestão e clique em <b>Confirmar</b>. Se algo estiver errado, use <b>Revisar</b>.</p>
            <ul className="fila">
              {fila.map((b) => {
                const s = (b.sugestao ?? {}) as Sugestao;
                const atletas = (s.atletas ?? []).map((a) => abertas.get(a.id)).filter((a) => !!a);
                const aindaAbertas = new Set(atletas.flatMap((a) => a.cobrancas.map((c) => c.id)));
                const marcadas = s.preselecionar ? (s.alocacoes ?? []).filter((x) => aindaAbertas.has(x.cobranca_id)) : [];
                const boleto: BoletoFila = {
                  id: b.id, sacado: b.sacado, nossoNumero: b.nosso_numero, vencimento: b.vencimento, dataPagamento: b.data_liquidacao,
                  valorPago: Number(b.valor_cobrado || b.valor), confianca: b.confianca === null ? null : Number(b.confianca), motivo: b.motivo,
                };
                return <LinhaFila key={`${b.id}:${marcadas.map((m) => m.cobranca_id).join()}:${atletas.map((a) => a.id).join()}`} boleto={boleto} atletas={atletas} marcadas={marcadas} />;
              })}
            </ul>
          </>
        ) : (
          <p className="fraco" style={{ margin: 0 }}>Todos os boletos pagos já foram ligados às mensalidades. <Link href="/mensalidades/importar" className="link">Importar relatório do Sicoob</Link></p>
        )}
      </div>

      <details className="bloco recolhivel">
        <summary><h2>Já conciliados ({totalResolvidos ?? 0})</h2><span className="fraco">mostrar</span></summary>
        <ul className="conciliados">
          {lista.length ? lista.map((b) => {
            const ativo = b.pagamentos.find((p) => !p.desfeito_em);
            const ligacoes = (ativo?.pagamento_cobrancas ?? []).map((pc) => `${pc.cobrancas?.atletas?.nome ?? "(excluída)"} · ${pc.cobrancas ? competenciaCurta(pc.cobrancas.competencia) : ""}`);
            return (
              <li key={b.id}>
                <div className="conc-quem">
                  <span className="conc-sacado">{b.sacado}</span>
                  <span className="fraco">→ {b.conciliacao === "nao_mensalidade" ? b.motivo : ligacoes.join(", ") || "—"}</span>
                </div>
                <span className="conc-valor">{formatarReal(Number(b.valor_cobrado || b.valor))}</span>
                <span className="fraco conc-como">{COMO[b.conciliacao]}</span>
                <AcaoComMotivo
                  acao={desfazerConciliacao} rotulo="Desfazer" titulo="Desfazer conciliação" perigo
                  explicacao={<>O boleto de <b>{b.sacado}</b> volta para a conferência e as mensalidades que ele pagou voltam a ficar em aberto.</>}
                  exemplo="Ex.: ligado à atleta errada" ocultos={{ boleto_id: b.id }}
                />
              </li>
            );
          }) : <li className="fraco">Nenhum boleto conciliado ainda.</li>}
        </ul>
      </details>

      {usuario.papel === "admin" && (
        <details className="bloco recolhivel">
          <summary><h2>Limiares da conciliação</h2><span className="fraco">administração</span></summary>
          <FormAcao acao={salvarLimiares} rotulo="Salvar limiares" classeBotao="botao pequeno">
            <div className="grade-2" style={{ maxWidth: 560, marginTop: 12 }}>
              <label className="campo"><span>Baixa automática a partir de (%)</span>
                <input name="alto" inputMode="numeric" defaultValue={Math.round(limiar("conciliacao_limiar_alto", 0.85) * 100)} /></label>
              <label className="campo"><span>Sugestão marcada a partir de (%)</span>
                <input name="medio" inputMode="numeric" defaultValue={Math.round(limiar("conciliacao_limiar_medio", 0.6) * 100)} /></label>
            </div>
          </FormAcao>
        </details>
      )}
    </>
  );
}
