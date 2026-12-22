"use client";

import { useState } from "react";
import { confirmarBoleto } from "@/app/(sistema)/mensalidades/actions";
import type { AtletaComAbertas } from "@/lib/conciliacao";
import { competenciaCurta, nomeCompetencia } from "@/lib/competencia";
import { formatarReal } from "@/lib/formato";
import { motivoCurto } from "@/lib/motivo-fila";
import { formatarData } from "@/lib/normalizacao";
import { ConferirBoleto, type BoletoFila } from "./ConferirBoleto";
import { FormAcao } from "./FormAcao";

/**
 * Visual novo da fila: uma linha por boleto (sacado, valor, motivo curto e sugestão).
 * "Confirmar" aceita a sugestão como está; "Revisar" abre os detalhes para trocar atleta, meses ou valores.
 */
export function LinhaFila({ boleto, atletas, marcadas }: {
  boleto: BoletoFila; atletas: AtletaComAbertas[]; marcadas: { cobranca_id: string; valor: number }[];
}) {
  const [aberta, setAberta] = useState(false);
  const cobrancas = atletas.flatMap((a) => a.cobrancas.map((c) => ({ ...c, atleta: a.nome })));
  const sugeridas = marcadas.map((m) => ({ ...m, c: cobrancas.find((c) => c.id === m.cobranca_id) })).filter((m) => m.c);
  const soma = Math.round(sugeridas.reduce((t, m) => t + m.valor, 0) * 100);
  // a sugestão só pode ser confirmada direto se estiver completa e fechar o valor pago
  const pronta = sugeridas.length > 0 && soma === Math.round(boleto.valorPago * 100);
  const textoSugestao = sugeridas.length
    ? sugeridas.map((m) => `${m.c!.atleta} · ${competenciaCurta(m.c!.competencia)}`).join(", ")
    : atletas.length ? `${atletas.map((a) => a.nome).join(", ")} (escolha o mês)` : "Sem sugestão";

  return (
    <li className={`fila-linha ${aberta ? "aberta" : ""}`}>
      <div className="fila-resumo">
        <div className="fila-quem">
          <div className="fila-sacado">{boleto.sacado}</div>
          <div className="fila-sugestao"><span className="fraco">Sugestão:</span> {textoSugestao}</div>
        </div>
        <span className="selo conferir fila-motivo" title={boleto.motivo ?? ""}>{motivoCurto(boleto.motivo)}</span>
        <div className="fila-valor">{formatarReal(boleto.valorPago)}</div>
        <div className="fila-acoes">
          {pronta && !aberta && (
            <FormAcao acao={confirmarBoleto} rotulo="Confirmar" rotuloEnviando="Confirmando…" classeBotao="botao principal pequeno">
              <input type="hidden" name="boleto_id" value={boleto.id} />
              <input type="hidden" name="alocacoes" value={JSON.stringify(sugeridas.map((m) => ({ cobranca_id: m.cobranca_id, valor: m.valor })))} />
              <input type="hidden" name="lembrar" value="on" />
            </FormAcao>
          )}
          <button type="button" className="botao pequeno" aria-expanded={aberta} onClick={() => setAberta(!aberta)}>
            {aberta ? "Fechar" : "Revisar"}
          </button>
        </div>
      </div>
      {aberta && (
        <div className="fila-detalhe">
          <p className="fila-explica">
            <b>{boleto.motivo}</b>
            <span className="fraco"> · pago em {formatarData(boleto.dataPagamento)}
              {boleto.vencimento && <> · vencimento {formatarData(boleto.vencimento)} ({nomeCompetencia(`${boleto.vencimento.slice(0, 7)}-01`)})</>}
              {" "}· nosso número {boleto.nossoNumero}</span>
          </p>
          <ConferirBoleto boleto={boleto} atletas={atletas} marcadas={marcadas} compacto />
        </div>
      )}
    </li>
  );
}
