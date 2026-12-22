"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { importarRelatorio, verificarRelatorio, type BoletoEnviado, type SituacaoMes } from "@/app/(sistema)/mensalidades/actions";
import { competenciaCurta, nomeCompetencia } from "@/lib/competencia";
import { formatarReal } from "@/lib/formato";
import { formatarData } from "@/lib/normalizacao";
import {
  boletosDoRelatorio, chaveBoleto, conferirGrupo, ROTULOS_CLASSIFICACAO,
  type BoletoLido, type Classificacao, type RelatorioLido,
} from "@/lib/sicoob";
import { useConfirmacao } from "./Confirmacao";

type Lido = {
  nome: string; hash: string; rel: RelatorioLido; boletos: BoletoLido[];
  existentes: Set<string>; jaImportado?: { em: string; por: string | null }; meses: SituacaoMes[];
};

const ORDEM: Classificacao[] = ["pago", "baixa_prazo", "cancelado", "nao_classificado"];
const CLASSE: Record<Classificacao, string> = { pago: "pago", baixa_prazo: "neutro", cancelado: "neutro", nao_classificado: "atraso" };

async function sha256(bytes: ArrayBuffer) {
  const h = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Importação do relatório do banco em 2 passos: escolher o arquivo → prévia → confirmar.
 * O arquivo é lido aqui no navegador; nada vai para o servidor antes de "Importar".
 */
export function ImportarRelatorio() {
  const [lido, setLido] = useState<Lido | null>(null);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, iniciar] = useTransition();
  const [janela, perguntar] = useConfirmacao();
  // o campo só funciona depois que a página carregou por inteiro (no servidor: false; no navegador: true)
  const pronto = useSyncExternalStore(() => () => {}, () => true, () => false);

  async function ler(arquivo: File | undefined) {
    setErro(null); setLido(null);
    if (!arquivo) return;
    if (arquivo.size > 15 * 1024 * 1024) { setErro("Arquivo grande demais (mais de 15 MB). Exporte um período menor."); return; }
    setLendo(true);
    try {
      const bytes = await arquivo.arrayBuffer();
      const [hash, rel] = await Promise.all([sha256(bytes), import("@/lib/sicoob-arquivo").then((m) => m.lerArquivoSicoob(arquivo.name, bytes))]);
      const boletos = boletosDoRelatorio(rel);
      const mesesPagos = boletos.filter((b) => b.classificacao === "pago" && b.vencimento).map((b) => b.vencimento!);
      const v = boletos.length ? await verificarRelatorio(hash, boletos.map(chaveBoleto), mesesPagos) : { existentes: [] as string[], meses: [] as SituacaoMes[] };
      if (v.erro) { setErro(v.erro); return; }
      setLido({ nome: arquivo.name, hash, rel, boletos, existentes: new Set(v.existentes), jaImportado: v.jaImportado, meses: v.meses ?? [] });
    } catch (e) {
      setErro(e instanceof Error && /Formato/.test(e.message) ? e.message : "Não consegui ler este arquivo. Confira se é o relatório “Títulos por Período – Liquidação e baixa” exportado do internet banking.");
    } finally {
      setLendo(false);
    }
  }

  const novos = lido ? lido.boletos.filter((b) => !lido.existentes.has(chaveBoleto(b))) : [];
  const conferencias = lido ? lido.rel.grupos.map((g) => ({ g, c: conferirGrupo(g) })) : [];
  const naoConfere = conferencias.filter((x) => x.c.confere === false);

  async function gravar() {
    if (!lido) return;
    if (naoConfere.length && !(await perguntar({
      titulo: "Importar mesmo assim?", perigo: true, confirmar: "Importar mesmo assim",
      mensagem: "A leitura não bate com os totais impressos no relatório em algum grupo. Confira a tabela de conferência antes de importar.",
    }))) return;
    iniciar(async () => {
      const r = await importarRelatorio({
        arquivo_nome: lido.nome, arquivo_hash: lido.hash, formato: lido.rel.formato,
        periodo_ini: lido.rel.periodoIni, periodo_fim: lido.rel.periodoFim,
        conferencia: conferencias.map(({ g, c }) => ({ grupo: `${g.codigo ?? ""} ${g.titulo}`.trim(), lidos: c.lidos, total_relatorio: g.totalRegistros, confere: c.confere })),
        boletos: novos.map((b): BoletoEnviado => ({
          grupo_codigo: b.grupoCodigo, grupo_titulo: b.grupoTitulo, classificacao: b.classificacao, sacado: b.sacado,
          nosso_numero: b.nossoNumero, seu_numero: b.seuNumero, valor: b.valor, valor_cobrado: b.valorCobrado,
          valor_mora: b.valorMora, valor_desconto: b.valorDesconto, valor_acrescimos: b.valorAcrescimos,
          vencimento: b.vencimento, data_liquidacao: b.dataLiquidacao!, data_credito: b.dataCredito, data_limite: b.dataLimite,
        })),
      });
      if (r?.erro) setErro(r.erro);
    });
  }

  return (
    <div className="bloco">
      {janela}
      <h2>Importar relatório do banco</h2>
      <p className="fraco" style={{ marginTop: -4 }}>
        No internet banking: <b>Relatório – Títulos por Período</b>, consulta <b>Liquidação e baixa</b>. Envie a planilha (.xlsx ou .csv) ou o PDF.
        O arquivo é lido aqui no seu computador e só é enviado quando você clicar em Importar.
      </p>
      <label className="campo" style={{ maxWidth: 520 }}>
        <span>Arquivo do relatório</span>
        <input type="file" accept=".xlsx,.csv,.pdf" onChange={(e) => ler(e.target.files?.[0])} disabled={!pronto || lendo || gravando} />
      </label>
      {lendo && <p className="fraco">Lendo o arquivo…</p>}
      {erro && <div className="aviso erro" role="alert">{erro}</div>}

      {lido && (
        <>
          <p style={{ margin: "4px 0 14px" }}>
            <b>{lido.nome}</b> · {lido.rel.formato === "pdf" ? "PDF" : "planilha"}
            {lido.rel.periodoIni && <> · período de {formatarData(lido.rel.periodoIni)} a {formatarData(lido.rel.periodoFim!)}</>}
            {Object.entries(lido.rel.cabecalho).filter(([k]) => k !== "Tipo de consulta").map(([k, v]) => <span key={k} className="fraco"> · {v}</span>)}
          </p>
          {lido.jaImportado && (
            <div className="aviso" role="status">
              Este mesmo arquivo já foi importado em {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(lido.jaImportado.em))}
              {lido.jaImportado.por && <> por {lido.jaImportado.por}</>}. Os boletos que já estão no sistema são ignorados.
            </div>
          )}

          <div className="situacao resumo-relatorio">
            {ORDEM.map((c) => {
              const bs = lido.boletos.filter((b) => b.classificacao === c);
              return (
                <div key={c}>
                  <div className={`num ${c === "pago" ? "pago" : c === "nao_classificado" && bs.length ? "atraso" : ""}`}>{bs.length}</div>
                  <div className="rotulo">{ROTULOS_CLASSIFICACAO[c].toLowerCase()}</div>
                  <div className="fraco" style={{ fontSize: 13 }}>{formatarReal(bs.reduce((t, b) => t + (b.valorCobrado || b.valor || 0), 0))}</div>
                </div>
              );
            })}
          </div>
          <p className="fraco" style={{ marginTop: 0 }}>
            {lido.boletos.length} boletos lidos: <b>{novos.length} novos</b>
            {lido.existentes.size > 0 && <>, {lido.existentes.size} já estavam no sistema (serão ignorados)</>}.
            Nenhuma mensalidade muda agora: os pagos ficam na aba <b>A conferir</b> até a conciliação.
          </p>

          {lido.meses.some((m) => m.situacao !== "gerado") && (
            <div className="aviso" role="status">
              {lido.meses.filter((m) => m.situacao === "sera_gerado").length > 0 && (
                <p style={{ margin: 0 }}>
                  Os boletos pagos incluem meses cujas cobranças ainda não foram geradas:{" "}
                  <b>{lido.meses.filter((m) => m.situacao === "sera_gerado").map((m) => nomeCompetencia(m.competencia)).join(", ")}</b>.
                  Ao importar, essas cobranças são <b>geradas automaticamente</b>, para cada boleto dar baixa no mês certo.
                </p>
              )}
              {lido.meses.filter((m) => m.situacao === "fora").length > 0 && (
                <p style={{ margin: "6px 0 0" }} className="erro-texto">
                  Há boletos de <b>{lido.meses.filter((m) => m.situacao === "fora").map((m) => nomeCompetencia(m.competencia)).join(", ")}</b>,
                  mês que não é cobrado ou de temporada não cadastrada: eles ficarão na aba A conferir.
                </p>
              )}
            </div>
          )}

          <h3 className="subtitulo">Conferência com os totais do relatório</h3>
          <table>
            <thead><tr><th>Grupo</th><th>Entende como</th><th className="n">Lidos</th><th className="n">Valor lido</th><th className="n">No relatório</th><th>Confere?</th></tr></thead>
            <tbody>
              {conferencias.map(({ g, c }) => (
                <tr key={`${g.codigo}-${g.titulo}`}>
                  <td>{g.codigo !== null ? `${g.codigo} – ` : ""}{g.titulo}</td>
                  <td><span className={`selo ${CLASSE[g.classificacao]}`}>{ROTULOS_CLASSIFICACAO[g.classificacao]}</span></td>
                  <td className="n">{c.lidos}</td>
                  <td className="n">{formatarReal(c.valorLido)}</td>
                  <td className="n fraco">{g.totalRegistros ?? "—"}{g.totalValor !== null && <> · {formatarReal(g.totalValor)}</>}</td>
                  <td>
                    {c.confere === null ? <span className="fraco">sem total no relatório</span>
                      : c.confere ? <span className="selo pago">confere</span>
                      : <span className="selo atraso" title={c.motivo ?? ""}>não confere: {c.motivo}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {lido.rel.problemas.filter((p) => !p.linha).map((p, i) => <div key={i} className="aviso erro" role="alert">{p.motivo}</div>)}
          {lido.rel.problemas.some((p) => p.linha) && (
            <div className="aviso erro" style={{ marginTop: 14 }}>
              <b>{lido.rel.problemas.filter((p) => p.linha).length} {lido.rel.problemas.filter((p) => p.linha).length === 1 ? "linha não foi lida" : "linhas não foram lidas"}</b> (não serão importadas):
              <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                {lido.rel.problemas.filter((p) => p.linha).slice(0, 20).map((p, i) => <li key={i}>{`Linha ${p.linha}: `}{p.motivo}{p.texto && <span className="fraco"> — {p.texto}</span>}</li>)}
              </ul>
            </div>
          )}

          {ORDEM.map((c) => {
            const bs = lido.boletos.filter((b) => b.classificacao === c);
            if (!bs.length) return null;
            return (
              <details key={c} className="lista-boletos" open={c === "nao_classificado"}>
                <summary>{ROTULOS_CLASSIFICACAO[c]} ({bs.length})</summary>
                <div className="rolagem">
                  <table>
                    <thead><tr><th>Sacado</th><th>Nosso número</th><th className="ocultar-movel">Seu número</th><th>Mês (vencimento)</th><th>{c === "pago" ? "Pago em" : "Baixa em"}</th><th className="n">Valor</th><th className="n">{c === "pago" ? "Cobrado" : "Baixado"}</th></tr></thead>
                    <tbody>
                      {bs.map((b) => (
                        <tr key={chaveBoleto(b)} className={lido.existentes.has(chaveBoleto(b)) ? "desfeito" : ""}>
                          <td>{b.sacado}{lido.existentes.has(chaveBoleto(b)) && <span className="selo neutro" style={{ marginLeft: 6 }}>já importado</span>}</td>
                          <td>{b.nossoNumero}</td>
                          <td className="ocultar-movel fraco">{b.seuNumero ?? "—"}</td>
                          <td>{b.vencimento ? `${competenciaCurta(b.vencimento)} (${formatarData(b.vencimento)})` : "—"}</td>
                          <td>{b.dataLiquidacao ? formatarData(b.dataLiquidacao) : "—"}</td>
                          <td className="n">{b.valor !== null ? formatarReal(b.valor) : "—"}</td>
                          <td className="n">{b.valorCobrado !== null ? formatarReal(b.valorCobrado) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            );
          })}

          <div className="acoes-form" style={{ marginTop: 18 }}>
            <button className="botao principal" onClick={gravar} disabled={gravando || !novos.length}>
              {gravando ? "Importando…" : novos.length ? `Importar ${novos.length} ${novos.length === 1 ? "boleto" : "boletos"}` : "Nada novo para importar"}
            </button>
            <button className="botao discreto" onClick={() => { setLido(null); setErro(null); }} disabled={gravando}>Cancelar</button>
          </div>
        </>
      )}
    </div>
  );
}
