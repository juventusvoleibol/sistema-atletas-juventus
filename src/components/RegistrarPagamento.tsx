"use client";

import { useState } from "react";
import { registrarPagamento } from "@/app/(sistema)/mensalidades/actions";
import { nomeCompetencia, FORMAS_PAGAMENTO } from "@/lib/competencia";
import { formatarReal } from "@/lib/formato";
import { FormAcao } from "./FormAcao";
import { JanelaAcao } from "./JanelaAcao";

export type CobrancaAberta = { id: string; competencia: string; valor: number; atraso: boolean };

const comoTexto = (n: number) => n.toFixed(2).replace(".", ",");

type Props = {
  atletaId: string; atletaNome: string; cobrancas: CobrancaAberta[]; volta: string; hoje: string; rotulo?: string; classeBotao?: string;
};

/** Botão "Registrar pagamento": escolhe os meses em aberto, o valor (já somado), a forma e a data. */
export function RegistrarPagamento(props: Props) {
  // recomeça do zero quando a lista de meses muda (ex.: depois de gerar um mês novo)
  return <Janela key={props.cobrancas.map((c) => c.id).join()} {...props} />;
}

function Janela({
  atletaId, atletaNome, cobrancas, volta, hoje, rotulo = "Registrar pagamento", classeBotao = "botao pequeno",
}: Props) {
  const [marcadas, setMarcadas] = useState<string[]>(cobrancas.map((c) => c.id));
  const soma = cobrancas.filter((c) => marcadas.includes(c.id)).reduce((t, c) => t + c.valor, 0);
  const [valor, setValor] = useState<string | null>(null); // null = acompanha a soma

  function alternar(id: string) {
    setMarcadas((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  }

  if (!cobrancas.length) return null;
  return (
    <JanelaAcao rotulo={rotulo} titulo={`Registrar pagamento: ${atletaNome}`} classeBotao={classeBotao} largo>
      <FormAcao acao={registrarPagamento} rotulo="Registrar pagamento" rotuloEnviando="Registrando…">
        <input type="hidden" name="atleta_id" value={atletaId} />
        <input type="hidden" name="atleta_nome" value={atletaNome} />
        <input type="hidden" name="volta" value={volta} />
        <fieldset className="meses-pagamento">
          <legend>Meses pagos</legend>
          {[...cobrancas].sort((a, b) => a.competencia.localeCompare(b.competencia)).map((c) => (
            <label key={c.id} className="caixa">
              <input type="checkbox" name="cobrancas" value={c.id} checked={marcadas.includes(c.id)} onChange={() => alternar(c.id)} />
              <span>{nomeCompetencia(c.competencia)}</span>
              <span className="fraco">{formatarReal(c.valor)}</span>
              {c.atraso && <span className="selo atraso">em atraso</span>}
            </label>
          ))}
        </fieldset>
        <div className="grade-2">
          <label className="campo">
            <span>Valor recebido (R$)</span>
            <input name="valor" inputMode="decimal" value={valor ?? comoTexto(soma)} onChange={(e) => setValor(e.target.value)} required />
            {valor !== null && valor !== comoTexto(soma) && (
              <small className="fraco">Soma dos meses: {formatarReal(soma)}. <button type="button" className="link" onClick={() => setValor(null)}>Usar a soma</button></small>
            )}
          </label>
          <label className="campo">
            <span>Forma</span>
            <select name="forma" defaultValue="pix">
              {["pix", "dinheiro", "transferencia", "outro"].map((f) => <option key={f} value={f}>{FORMAS_PAGAMENTO[f]}</option>)}
            </select>
          </label>
          <label className="campo">
            <span>Data do pagamento</span>
            <input type="date" name="data" defaultValue={hoje} max={hoje} required />
          </label>
          <label className="campo">
            <span>Observação (opcional)</span>
            <input name="observacao" placeholder="Ex.: Pix da mãe, comprovante no WhatsApp" />
          </label>
        </div>
      </FormAcao>
    </JanelaAcao>
  );
}
