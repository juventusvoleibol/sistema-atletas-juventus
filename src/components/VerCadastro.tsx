"use client";

import { useRef, useState, useTransition } from "react";
import { resumoAtleta, type ResumoAtleta } from "@/app/(sistema)/mensalidades/actions";
import { rotuloParentesco } from "@/lib/campos";
import { FORMAS_PAGAMENTO, nomeCompetencia, SITUACOES_COBRANCA } from "@/lib/competencia";
import { formatarReal } from "@/lib/formato";
import { descreverDesconto, type TipoDesconto } from "@/lib/mensalidade";
import { formatarCpf, formatarData } from "@/lib/normalizacao";

const SITUACAO_MATRICULA: Record<string, string> = { ativa: "Ativa", afastada: "Afastada", desligada: "Desligada" };

/** Botão "Ver cadastro": abre, numa janela por cima da tela, o resumo da atleta para conferir. */
export function VerCadastro({ atletaId, rotulo = "Ver cadastro" }: { atletaId: string; rotulo?: string }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [dados, setDados] = useState<ResumoAtleta | null | undefined>(undefined);
  const [carregando, iniciar] = useTransition();

  function abrir() {
    dialogo.current?.showModal();
    iniciar(async () => setDados(await resumoAtleta(atletaId)));
  }
  const fechar = () => dialogo.current?.close();

  return (
    <>
      <button type="button" className="link ver-cadastro" onClick={abrir}>{rotulo}</button>
      <dialog ref={dialogo} className="confirmacao largo cadastro-janela" aria-label="Cadastro da atleta"
        onClick={(e) => { if (e.target === dialogo.current) fechar(); }}>
        <div className="confirmacao-corpo">
          <div className="confirmacao-conteudo">
            <div className="janela-topo">
              <h2>{dados?.nome ?? "Cadastro da atleta"}</h2>
              <button type="button" className="botao discreto pequeno" onClick={fechar}>Fechar</button>
            </div>
            {carregando || dados === undefined ? <p className="fraco">Carregando…</p> : !dados ? (
              <p className="fraco">Não foi possível abrir o cadastro.</p>
            ) : (
              <>
                <dl className="resumo-dados">
                  <div><dt>Núcleo e turma</dt><dd>{dados.nucleo ?? "—"}{dados.turma && ` · ${dados.turma}`}</dd></div>
                  <div><dt>Categoria</dt><dd>{dados.categoria ?? "—"}</dd></div>
                  <div><dt>Matrícula</dt><dd>{dados.matricula ? `${SITUACAO_MATRICULA[dados.matricula.situacao] ?? dados.matricula.situacao} ${dados.matricula.temporada}${dados.matricula.entrada ? ` · entrada ${formatarData(dados.matricula.entrada)}` : ""}` : "sem matrícula"}</dd></div>
                  <div><dt>Nascimento</dt><dd>{dados.nascimento ? formatarData(dados.nascimento) : "—"}</dd></div>
                  <div><dt>CPF</dt><dd>{dados.cpf ? formatarCpf(dados.cpf) : "—"}</dd></div>
                  <div><dt>Desconto</dt><dd>{dados.desconto?.tipo ? `${descreverDesconto(dados.desconto.tipo as TipoDesconto, dados.desconto.valor)}${dados.desconto.motivo ? ` (${dados.desconto.motivo})` : ""}` : "sem desconto"}</dd></div>
                </dl>

                <h3 className="subtitulo">Responsáveis</h3>
                {dados.responsaveis.length ? (
                  <ul className="resumo-lista">
                    {dados.responsaveis.map((r, i) => (
                      <li key={i}>
                        <b>{r.nome}</b> <span className="fraco">({rotuloParentesco(r.parentesco)})</span>
                        {r.financeiro && <span className="selo pago" style={{ marginLeft: 6 }}>financeiro</span>}
                        <div className="fraco" style={{ fontSize: 13 }}>
                          {[r.celular, r.cpf && `CPF ${formatarCpf(r.cpf)}`, r.email].filter(Boolean).join(" · ") || "sem contato"}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : <p className="fraco">Nenhuma pessoa responsável cadastrada.</p>}

                <h3 className="subtitulo">Mensalidades</h3>
                {dados.mensalidades.length ? (
                  <table className="resumo-tabela">
                    <tbody>
                      {dados.mensalidades.map((m) => {
                        const s = SITUACOES_COBRANCA[m.situacao] ?? { rotulo: m.situacao, classe: "neutro" };
                        return (
                          <tr key={m.competencia}>
                            <td>{nomeCompetencia(m.competencia)}</td>
                            <td className="n">{formatarReal(m.valor)}</td>
                            <td><span className={`selo ${s.classe}`}>{s.rotulo}</span></td>
                            <td className="fraco">{m.forma ? `${FORMAS_PAGAMENTO[m.forma] ?? m.forma}, ${formatarData(m.data)}` : ""}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : <p className="fraco">Nenhuma cobrança gerada.</p>}

                {dados.sacados.length > 0 && (
                  <>
                    <h3 className="subtitulo">Sacados já reconhecidos</h3>
                    <p className="fraco" style={{ marginTop: 0 }}>{dados.sacados.join(" · ")}</p>
                  </>
                )}
                <p style={{ margin: "14px 0 0" }}>
                  <a href={`/atletas/${dados.id}`} target="_blank" rel="noopener" className="link">Abrir a ficha completa em outra aba</a>
                </p>
              </>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
