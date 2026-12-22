"use client";

import { useState, useTransition } from "react";
import { buscarAtletasAbertas, confirmarBoleto, naoMensalidade } from "@/app/(sistema)/mensalidades/actions";
import type { AtletaComAbertas } from "@/lib/conciliacao";
import { competenciaCurta, nomeCompetencia } from "@/lib/competencia";
import { formatarReal } from "@/lib/formato";
import { formatarData } from "@/lib/normalizacao";
import { AcaoComMotivo } from "./AcaoComMotivo";
import { FormAcao } from "./FormAcao";
import { VerCadastro } from "./VerCadastro";

export type BoletoFila = {
  id: string; sacado: string; nossoNumero: string; vencimento: string | null; dataPagamento: string;
  valorPago: number; confianca: number | null; motivo: string | null;
};

const centavos = (n: number) => Math.round(n * 100);
const texto = (n: number) => (n / 100).toFixed(2).replace(".", ",");
/** "95", "95,5", "1.234,56" ou "95.50" → centavos; vazio ou inválido → null */
function lerCentavos(t: string): number | null {
  if (!t.trim()) return null;
  const normal = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  const v = Number(normal);
  return Number.isFinite(v) ? Math.round(v * 100) : null;
}

/**
 * Um boleto da fila "A conferir": a sugestão vem marcada; a pessoa confere, troca ou acrescenta
 * atletas (irmãos), escolhe os meses e, se precisar, divide o valor. Confirmar ensina o sacado.
 */
export function ConferirBoleto({ boleto, atletas: iniciais, marcadas: marcadasIniciais, compacto }: {
  boleto: BoletoFila; atletas: AtletaComAbertas[]; marcadas: { cobranca_id: string; valor: number }[];
  /** visual novo: sem o cabeçalho e o motivo (já aparecem na linha da fila) */
  compacto?: boolean;
}) {
  const pago = centavos(boleto.valorPago);
  const [atletas, setAtletas] = useState(iniciais);
  // valores em centavos; null = automático (cada mês com a mensalidade; a diferença fica no último)
  const [marcadas, setMarcadas] = useState<Map<string, number | null>>(new Map(marcadasIniciais.map((m) => [m.cobranca_id, null])));
  const [digitando, setDigitando] = useState<Map<string, string>>(new Map());
  const [busca, setBusca] = useState("");
  const [achadas, setAchadas] = useState<AtletaComAbertas[] | null>(null);
  const [buscando, iniciar] = useTransition();

  const todas = atletas.flatMap((a) => a.cobrancas.map((c) => ({ ...c, atleta: a.nome })));
  const escolhidas = todas.filter((c) => marcadas.has(c.id));
  // distribuição: o que foi digitado vale; o resto acompanha a mensalidade e o último ajusta a diferença
  const valores = new Map<string, number>();
  escolhidas.forEach((c) => valores.set(c.id, marcadas.get(c.id) ?? centavos(c.valor)));
  const soma = [...valores.values()].reduce((t, v) => t + v, 0);
  const ultimaAuto = [...escolhidas].reverse().find((c) => marcadas.get(c.id) === null);
  if (ultimaAuto && soma !== pago) valores.set(ultimaAuto.id, Math.max(0, valores.get(ultimaAuto.id)! + pago - soma));
  const total = [...valores.values()].reduce((t, v) => t + v, 0);

  function alternar(id: string) {
    setMarcadas((m) => { const n = new Map(m); if (n.has(id)) n.delete(id); else n.set(id, null); return n; });
  }
  function procurar() {
    iniciar(async () => setAchadas(await buscarAtletasAbertas(busca)));
  }
  function acrescentar(a: AtletaComAbertas) {
    if (!atletas.some((x) => x.id === a.id)) setAtletas((xs) => [...xs, a]);
    // marca o mês do vencimento, se estiver em aberto
    const doMes = a.cobrancas.find((c) => boleto.vencimento && c.competencia.slice(0, 7) === boleto.vencimento.slice(0, 7));
    if (doMes) setMarcadas((m) => new Map(m).set(doMes.id, null));
    setAchadas(null); setBusca("");
  }

  const confiancaTexto = boleto.confianca === null ? null : `${Math.round(boleto.confianca * 100)}%`;

  return (
    <div className={compacto ? "boleto-detalhe" : "boleto-fila"}>
      {!compacto && <div className="boleto-topo">
        <div>
          <div className="boleto-sacado">{boleto.sacado}</div>
          <div className="fraco" style={{ fontSize: 13 }}>
            Nosso número {boleto.nossoNumero} · pago em {formatarData(boleto.dataPagamento)}
            {boleto.vencimento && <> · vencimento {formatarData(boleto.vencimento)} ({nomeCompetencia(`${boleto.vencimento.slice(0, 7)}-01`)})</>}
          </div>
        </div>
        <div className="boleto-valor">{formatarReal(boleto.valorPago)}</div>
      </div>}
      {!compacto && boleto.motivo && (
        <p className="boleto-motivo">
          <b>Por que está aqui:</b> {boleto.motivo}{confiancaTexto && <span className="fraco"> (confiança {confiancaTexto})</span>}
        </p>
      )}

      {atletas.length ? atletas.map((a) => (
        <fieldset key={a.id} className="meses-pagamento">
          <legend>{a.nome}{a.nucleo && <span className="fraco"> · {a.nucleo}</span>} · <VerCadastro atletaId={a.id} /></legend>
          {a.cobrancas.length ? a.cobrancas.map((c) => (
            <label key={c.id} className="caixa">
              <input type="checkbox" checked={marcadas.has(c.id)} onChange={() => alternar(c.id)} />
              <span>{nomeCompetencia(c.competencia)}</span>
              <span className="fraco">mensalidade {formatarReal(c.valor)}</span>
              {marcadas.has(c.id) && (
                <input
                  className="valor-alocado" inputMode="decimal" aria-label={`Valor para ${competenciaCurta(c.competencia)}`}
                  // enquanto digita, o campo mostra exatamente o que foi digitado; ao sair, volta ao formato 0,00
                  value={digitando.get(c.id) ?? texto(valores.get(c.id) ?? 0)}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => {
                    const t = e.target.value.replace(/[^\d.,]/g, "");
                    setDigitando((d) => new Map(d).set(c.id, t));
                    const v = lerCentavos(t);
                    if (v !== null) setMarcadas((m) => new Map(m).set(c.id, v));
                  }}
                  onBlur={() => setDigitando((d) => { const n = new Map(d); n.delete(c.id); return n; })}
                />
              )}
            </label>
          )) : <p className="fraco" style={{ margin: "4px 0" }}>Nenhuma mensalidade em aberto. Se for de um mês ainda não gerado, gere as cobranças no Painel e clique em “Conciliar de novo”.</p>}
        </fieldset>
      )) : <p className="fraco">Nenhuma atleta sugerida. Procure abaixo.</p>}

      <div className="filtros" style={{ marginBottom: 8 }}>
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Trocar ou acrescentar atleta (nome da atleta ou responsável)"
          aria-label="Procurar atleta" style={{ flex: "1 1 260px" }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); procurar(); } }} />
        <button type="button" className="botao pequeno" onClick={procurar} disabled={buscando || busca.trim().length < 2}>{buscando ? "Procurando…" : "Procurar"}</button>
      </div>
      {achadas && (
        <ul className="achadas">
          {achadas.length ? achadas.map((a) => (
            <li key={a.id}>
              <button type="button" className="link" onClick={() => acrescentar(a)}>{a.nome}</button>
              <span className="fraco"> · {a.nucleo ?? "sem núcleo"} · {a.cobrancas.length ? a.cobrancas.map((c) => competenciaCurta(c.competencia)).join(", ") : "nada em aberto"} · </span>
              <VerCadastro atletaId={a.id} />
            </li>
          )) : <li className="fraco">Ninguém encontrado.</li>}
        </ul>
      )}

      <div className="boleto-acoes">
        <FormAcao acao={confirmarBoleto} rotulo="Confirmar" rotuloEnviando="Confirmando…">
          <input type="hidden" name="boleto_id" value={boleto.id} />
          <input type="hidden" name="alocacoes" value={JSON.stringify(escolhidas.map((c) => ({ cobranca_id: c.id, valor: (valores.get(c.id) ?? 0) / 100 })))} />
          <p className={`fraco distribuicao ${escolhidas.length && total !== pago ? "diferente" : ""}`}>
            {escolhidas.length ? <>Distribuído {formatarReal(total / 100)} de {formatarReal(boleto.valorPago)}</> : "Marque pelo menos um mês."}
          </p>
          <label className="caixa" style={{ marginBottom: 8 }}>
            <input type="checkbox" name="lembrar" defaultChecked /> Lembrar: este sacado paga por {escolhidas.length ? [...new Set(escolhidas.map((c) => c.atleta))].join(" e ") : "estas atletas"}
          </label>
        </FormAcao>
        <AcaoComMotivo
          acao={naoMensalidade} rotulo="Não é mensalidade" titulo="Não é mensalidade"
          explicacao={<>O boleto de <b>{boleto.sacado}</b> ({formatarReal(boleto.valorPago)}) fica registrado, mas não dá baixa em nenhuma mensalidade.</>}
          exemplo="Ex.: inscrição em torneio, uniforme" ocultos={{ boleto_id: boleto.id }}
        />
      </div>
    </div>
  );
}
