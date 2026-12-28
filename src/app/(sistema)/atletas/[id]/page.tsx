import Link from "next/link";
import { formatarCodigo } from "@/lib/codigo";
import { notFound } from "next/navigation";
import { FormAcao } from "@/components/FormAcao";
import { FormAtleta, type ValoresAtleta } from "@/components/FormAtleta";
import { rotuloParentesco, SITUACOES } from "@/lib/campos";
import { carregarApoioFormulario, descreverHistorico, valorParaFormulario } from "@/lib/ficha";
import { formatarReal, valorParaCampo } from "@/lib/formato";
import { calcularMensalidade, descreverDesconto, type TipoDesconto } from "@/lib/mensalidade";
import { formatarCpf, formatarData } from "@/lib/normalizacao";
import { AcaoComMotivo } from "@/components/AcaoComMotivo";
import { RegistrarPagamento } from "@/components/RegistrarPagamento";
import { FORMAS_PAGAMENTO, hojeIso, nomeCompetencia, SITUACOES_COBRANCA } from "@/lib/competencia";
import { alterarSituacaoCobranca, desfazerPagamento } from "../../mensalidades/actions";
import { criarClienteServidor } from "@/lib/supabase/server";
import { usuarioAtual } from "@/lib/usuario";
import { excluirAtletaDefinitivo, salvarAtleta } from "../actions";

/** Ficha da atleta: todos veem; só o admin edita; admin e financeiro veem mensalidade e desconto. */
export default async function FichaAtleta(props: PageProps<"/atletas/[id]">) {
  const usuario = await usuarioAtual();
  const { id } = await props.params;
  const busca = await props.searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const admin = usuario.papel === "admin";
  const verFinanceiro = admin || usuario.papel === "financeiro";

  const supabase = await criarClienteServidor();
  type CobrancaFicha = {
    id: string; competencia: string; vencimento: string; valor_tabela: number; desconto: number; valor_esperado: number; situacao_atual: string;
    observacao: string | null; pagamento_id: string | null; pagamento_forma: string | null; pagamento_data: string | null;
  };
  // tudo o que só depende do id, ao mesmo tempo (desconto e mensalidades só para admin e financeiro)
  const [{ data: atleta }, { data: matriculas }, { data: ligacoes }, { data: resumo }, apoio, { data: fin }, { data: cobs }] = await Promise.all([
    supabase.from("atletas").select("*").eq("id", id).maybeSingle(),
    supabase.from("matriculas").select("id, temporada, turma_id, situacao, data_entrada").eq("atleta_id", id).order("temporada", { ascending: false }),
    supabase.from("atleta_responsaveis").select("parentesco, financeiro, responsaveis(id, nome, cpf, celular, email)").eq("atleta_id", id),
    supabase.from("vw_atletas").select("nucleo_id, nucleo_nome, turma_nome, categoria_nome, categoria_manual").eq("id", id).maybeSingle(),
    carregarApoioFormulario(supabase),
    verFinanceiro ? supabase.from("atleta_financeiro").select("desconto_tipo, desconto_valor, desconto_motivo").eq("atleta_id", id).maybeSingle() : Promise.resolve({ data: null }),
    verFinanceiro
      ? supabase.from("vw_cobrancas").select("id, competencia, vencimento, valor_tabela, desconto, valor_esperado, situacao_atual, observacao, pagamento_id, pagamento_forma, pagamento_data")
        .eq("atleta_id", id).order("competencia", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);
  if (!atleta) notFound();
  const matricula = matriculas?.[0] ?? null;

  // Dinheiro: só para admin e financeiro (o banco também bloqueia o treinador)
  type Financeiro = { desconto_tipo: TipoDesconto | null; desconto_valor: number | null; desconto_motivo: string | null };
  const financeiro = (fin ?? null) as Financeiro | null;
  let preco: number | null = null;
  if (verFinanceiro) {
    if (matricula && resumo?.nucleo_id) {
      const { data: precos } = await supabase.from("precos").select("turma_id, valor")
        .eq("nucleo_id", resumo.nucleo_id).eq("temporada", matricula.temporada);
      const p = precos?.find((x) => x.turma_id === matricula.turma_id) ?? precos?.find((x) => !x.turma_id);
      preco = p?.valor ?? null;
    }
  }
  const mensalidade = calcularMensalidade(preco, financeiro?.desconto_tipo, financeiro?.desconto_valor);
  const cobrancas = (cobs ?? []) as CobrancaFicha[];

  type Resp = { id: string; nome: string; cpf: string | null; celular: string | null; email: string | null };
  const responsaveis = (ligacoes ?? [])
    .map((l) => ({ ...(l.responsaveis as unknown as Resp), parentesco: l.parentesco as string, financeiro: l.financeiro as boolean }))
    .sort((a, b) => (a.parentesco === "mae" ? -1 : a.parentesco === "pai" && b.parentesco !== "mae" ? -1 : 1));

  // Valores do formulário
  const campos: Record<string, string> = {};
  for (const c of apoio.campos) {
    if (c.local === "atleta") campos[c.chave] = valorParaFormulario(c.chave, (atleta as Record<string, unknown>)[c.chave]);
    else if (c.local === "matricula" && matricula) campos[c.chave] = valorParaFormulario(c.chave, (matricula as Record<string, unknown>)[c.chave]);
    else if (c.local === "extra") campos[c.chave] = valorParaFormulario(c.chave, (atleta.dados_extras as Record<string, unknown>)?.[c.chave]);
  }
  const valores: ValoresAtleta = {
    id: atleta.id,
    campos,
    nucleoId: resumo?.nucleo_id ?? "",
    turmaId: matricula?.turma_id ?? "",
    temporada: matricula?.temporada ?? null,
    categoriaManualId: atleta.categoria_manual_id ?? "",
    responsaveis: responsaveis.map((r) => ({
      id: r.id, nome: r.nome, cpf: formatarCpf(r.cpf), celular: r.celular ?? "", email: r.email ?? "",
      parentesco: r.parentesco, financeiro: r.financeiro,
    })),
    desconto: {
      tipo: financeiro?.desconto_tipo ?? "",
      valor: financeiro?.desconto_valor !== null && financeiro?.desconto_valor !== undefined
        ? (financeiro.desconto_tipo === "percentual" ? String(financeiro.desconto_valor).replace(".", ",") : valorParaCampo(financeiro.desconto_valor))
        : "",
      motivo: financeiro?.desconto_motivo ?? "",
    },
  };
  const versao = `${atleta.atualizado_em}-${responsaveis.map((r) => r.id).join()}-${matricula?.turma_id}-${financeiro?.desconto_valor}`;

  // Histórico de alterações (só admin vê; o banco também restringe)
  let historico: ReturnType<typeof descreverHistorico> = [];
  if (admin) {
    const idsResp = responsaveis.map((r) => r.id);
    const filtro = idsResp.length
      ? `atleta_id.eq.${id},and(tabela.eq.responsaveis,registro_id.in.(${idsResp.join(",")}))`
      : `atleta_id.eq.${id}`;
    const [{ data: linhas }, { data: perfis }] = await Promise.all([
      supabase.from("auditoria").select("tabela, acao, antes, depois, usuario_id, criado_em").or(filtro).order("criado_em", { ascending: false }).limit(60),
      supabase.from("perfis").select("id, nome"),
    ]);
    historico = descreverHistorico(linhas ?? [], {
      campos: apoio.campos,
      turmas: apoio.turmas,
      categorias: apoio.categorias,
      perfis: Object.fromEntries((perfis ?? []).map((p) => [p.id, p.nome])),
      responsaveis: Object.fromEntries(responsaveis.map((r) => [r.id, r.nome])),
    });
  }

  const situacao = SITUACOES.find((s) => s.valor === matricula?.situacao)?.rotulo;
  const financeiroResp = responsaveis.find((r) => r.financeiro);

  return (
    <>
      <Link href="/atletas" className="link voltar">Voltar para atletas</Link>
      {busca.criada && <div className="aviso" role="status">Cadastro criado. Ele já aparece na lista de atletas.</div>}
      {busca.salvo && <div className="aviso" role="status">Cadastro atualizado. A alteração fica registrada no histórico com seu usuário.</div>}

      <div className="ficha-topo">
        <div className="faixa" aria-hidden="true" />
        <div className="ficha-dados">
          <h1>{atleta.nome}</h1>
          <dl className="atributos">
            <div><dt>Nº</dt><dd>{formatarCodigo(atleta.codigo)}</dd></div>
            <div><dt>Núcleo</dt><dd>{resumo?.nucleo_nome ?? "sem matrícula"}</dd></div>
            <div><dt>Turma</dt><dd>{resumo?.turma_nome ?? "—"}</dd></div>
            <div><dt>Categoria</dt><dd>{resumo?.categoria_nome ?? "—"}</dd></div>
            <div><dt>Matrícula</dt><dd>{matricula ? `${situacao} ${matricula.temporada}` : "sem matrícula"}</dd></div>
            {financeiroResp && <div><dt>Responsável financeiro</dt><dd>{financeiroResp.nome} <span className="fraco">({rotuloParentesco(financeiroResp.parentesco).toLowerCase()})</span></dd></div>}
            {verFinanceiro && (
              <div>
                <dt>Mensalidade {matricula?.temporada ?? ""}</dt>
                <dd>
                  {formatarReal(mensalidade)}
                  {financeiro?.desconto_tipo && <span className="fraco"> ({descreverDesconto(financeiro.desconto_tipo, financeiro.desconto_valor)})</span>}
                </dd>
              </div>
            )}
          </dl>
        </div>
      </div>

      <FormAtleta
        key={versao}
        acao={salvarAtleta}
        novo={false}
        podeEditar={admin}
        verFinanceiro={verFinanceiro}
        campos={apoio.campos}
        nucleos={apoio.nucleos.some((n) => n.id === valores.nucleoId) || !valores.nucleoId
          ? apoio.nucleos
          : [...apoio.nucleos, ...apoio.todosNucleos.filter((n) => n.id === valores.nucleoId)]}
        turmas={apoio.turmas}
        categorias={apoio.categorias}
        temporadas={apoio.temporadas}
        valores={valores}
      />

      {verFinanceiro && (
        <div className="bloco rolagem">
          <div className="cabecalho-bloco">
            <h2>Mensalidades</h2>
            <RegistrarPagamento
              atletaId={id} atletaNome={atleta.nome} volta={`/atletas/${id}`} hoje={hojeIso()} classeBotao="botao principal pequeno"
              cobrancas={cobrancas.filter((c) => c.situacao_atual === "em_aberto" || c.situacao_atual === "em_atraso")
                .map((c) => ({ id: c.id, competencia: c.competencia, valor: Number(c.valor_esperado), atraso: c.situacao_atual === "em_atraso" }))}
            />
          </div>
          {cobrancas.length ? (
            <table>
              <thead><tr><th>Mês</th><th className="n">Valor</th><th>Situação</th><th className="ocultar-movel">Vencimento</th><th className="ocultar-movel">Pagamento</th><th><span className="sr-only">Ações</span></th></tr></thead>
              <tbody>
                {cobrancas.map((c) => {
                  const s = SITUACOES_COBRANCA[c.situacao_atual] ?? { rotulo: c.situacao_atual, classe: "neutro" };
                  return (
                    <tr key={c.id}>
                      <td>{nomeCompetencia(c.competencia)}</td>
                      <td className="n">{formatarReal(c.valor_esperado)}{Number(c.desconto) > 0 && <div className="fraco" style={{ fontSize: 12 }}>tabela {formatarReal(c.valor_tabela)}</div>}</td>
                      <td>
                        <span className={`selo ${s.classe}`}>{s.rotulo}</span>
                        {c.observacao && <div className="fraco" style={{ fontSize: 12 }}>{c.observacao}</div>}
                      </td>
                      <td className="ocultar-movel fraco">{formatarData(c.vencimento)}</td>
                      <td className="ocultar-movel fraco">
                        {c.pagamento_forma ? `${FORMAS_PAGAMENTO[c.pagamento_forma] ?? c.pagamento_forma}, ${formatarData(c.pagamento_data!)}` : "—"}
                      </td>
                      <td>
                        <div className="acoes-linha">
                          {(c.situacao_atual === "em_aberto" || c.situacao_atual === "em_atraso") && (
                            <>
                              <AcaoComMotivo
                                acao={alterarSituacaoCobranca} rotulo="Isentar" titulo={`Isentar ${nomeCompetencia(c.competencia)}`}
                                explicacao="O mês deixa de ser cobrado desta atleta. Dá para reabrir depois." exemplo="Ex.: bolsa do mês, lesão"
                                ocultos={{ cobranca_id: c.id, situacao: "isenta", volta: `/atletas/${id}` }}
                              />
                              <AcaoComMotivo
                                acao={alterarSituacaoCobranca} rotulo="Cancelar" titulo={`Cancelar ${nomeCompetencia(c.competencia)}`} perigo
                                explicacao="A cobrança fica cancelada pelo clube (por exemplo, gerada por engano). Dá para reabrir depois."
                                exemplo="Ex.: atleta saiu antes do mês"
                                ocultos={{ cobranca_id: c.id, situacao: "cancelada", volta: `/atletas/${id}` }}
                              />
                            </>
                          )}
                          {c.situacao_atual === "paga" && c.pagamento_id && c.pagamento_forma !== "boleto" && (
                            <AcaoComMotivo
                              acao={desfazerPagamento} rotulo="Desfazer" titulo="Desfazer pagamento" perigo
                              explicacao="Os meses deste pagamento voltam a ficar em aberto. O registro continua guardado, com quem desfez e o motivo."
                              exemplo="Ex.: lançado na atleta errada"
                              ocultos={{ pagamento_id: c.pagamento_id, volta: `/atletas/${id}` }}
                            />
                          )}
                          {(c.situacao_atual === "isenta" || c.situacao_atual === "cancelada") && (
                            <FormAcao acao={alterarSituacaoCobranca} rotulo="Reabrir" rotuloEnviando="Reabrindo…" classeBotao="botao discreto pequeno"
                              confirmar={`${nomeCompetencia(c.competencia)} volta a ficar em aberto.`}>
                              <input type="hidden" name="cobranca_id" value={c.id} />
                              <input type="hidden" name="situacao" value="em_aberto" />
                              <input type="hidden" name="volta" value={`/atletas/${id}`} />
                            </FormAcao>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="fraco" style={{ margin: 0 }}>Nenhuma cobrança gerada ainda para esta atleta.</p>
          )}
        </div>
      )}

      {admin && (
        <div className="bloco">
          <details>
            <summary><h2 style={{ display: "inline" }}>Histórico de alterações</h2> <span className="fraco">({historico.length})</span></summary>
            {historico.length ? (
              <ul className="historico">
                {historico.map((h, i) => (
                  <li key={i}>
                    <span className="fraco">{h.quando} · {h.quem}</span> — <b>{h.oQue}</b>
                    {h.detalhes.map((d, j) => <div key={j} className="mudanca">{d}</div>)}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="fraco">Nenhuma alteração registrada desde a carga inicial.</p>
            )}
          </details>
        </div>
      )}

      {admin && (
        <div className="bloco">
          <details>
            <summary><h2 style={{ display: "inline" }}>Exclusão definitiva (LGPD)</h2></summary>
            <p>
              Use só quando a família pedir a exclusão dos dados. Apaga o cadastro, as matrículas, o desconto e as pessoas
              responsáveis que não estejam ligadas a outra atleta. Os dados pessoais também saem do histórico; fica só o registro
              de que houve exclusão, quando e por quem. Mensalidades e pagamentos continuam na contabilidade, sem o nome.
              <b> Não dá para desfazer.</b> Para quem só saiu da escolinha, use a situação “Desligada”.
            </p>
            <FormAcao acao={excluirAtletaDefinitivo} rotulo="Excluir definitivamente" classeBotao="botao perigo">
              <input type="hidden" name="id" value={atleta.id} />
              <input type="hidden" name="nome" value={atleta.nome} />
              <div className="campos">
                <div className="campo l2">
                  <label htmlFor="lgpd_motivo">Motivo</label>
                  <input id="lgpd_motivo" name="motivo" placeholder="Ex.: pedido da mãe por e-mail em 10/03/2027" />
                </div>
                <div className="campo l2">
                  <label htmlFor="lgpd_confirmacao">Para confirmar, digite o nome completo da atleta</label>
                  <input id="lgpd_confirmacao" name="confirmacao" autoComplete="off" />
                </div>
              </div>
            </FormAcao>
          </details>
        </div>
      )}
    </>
  );
}
