import Link from "next/link";
import { FormAcao } from "@/components/FormAcao";
import { RegistrarPagamento, type CobrancaAberta } from "@/components/RegistrarPagamento";
import { competenciaCurta, competenciaPadrao, competenciasDisponiveis, FORMAS_PAGAMENTO, hojeIso, lerCompetencia, nomeCompetencia } from "@/lib/competencia";
import { formatarData } from "@/lib/normalizacao";
import { anoAtual, formatarReal } from "@/lib/formato";
import { ordenarTurmas } from "@/lib/ordem";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";
import { gerarCobrancas } from "./actions";

type Cobranca = {
  id: string; atleta_id: string | null; atleta_nome: string | null; nucleo_id: string; nucleo_nome: string | null; turma_id: string | null;
  competencia: string; valor_esperado: number; situacao: string; situacao_atual: string;
  pagamento_forma?: string | null; pagamento_data?: string | null;
};

/** Painel: situação do mês escolhido e lista de quem está em aberto. */
export default async function PainelMensalidades(props: PageProps<"/mensalidades">) {
  await exigirPapel(["admin", "financeiro"]);
  const busca = await props.searchParams;
  const supabase = await criarClienteServidor();

  const [{ data: temporadas }, { data: nucleos }, { data: turmas }] = await Promise.all([
    supabase.from("temporadas").select("ano, meses_cobrados").gte("ano", anoAtual() - 1).order("ano"),
    supabase.from("nucleos").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("turmas").select("id, nome, nucleo_id").eq("ativo", true),
  ]);
  const temps = (temporadas ?? []) as { ano: number; meses_cobrados: number[] }[];
  const competencia = lerCompetencia(String(busca.competencia ?? "")) ?? competenciaPadrao(temps);
  const nucleo = String(busca.nucleo ?? "");
  const verPagas = busca.lista === "pagas";
  const turma = String(busca.turma ?? "");
  const opcoes = competenciasDisponiveis(temps);
  if (!opcoes.includes(competencia)) opcoes.push(competencia);

  // Cobranças do mês (para os números) e todas as em aberto até o mês (para a lista)
  let doMes = supabase.from("vw_cobrancas").select("id, atleta_id, atleta_nome, nucleo_id, nucleo_nome, turma_id, competencia, valor_esperado, situacao, situacao_atual, pagamento_forma, pagamento_data").eq("competencia", competencia);
  let abertas = supabase.from("vw_cobrancas").select("id, atleta_id, atleta_nome, nucleo_id, nucleo_nome, turma_id, competencia, valor_esperado, situacao, situacao_atual")
    .eq("situacao", "em_aberto").lte("competencia", competencia).order("competencia");
  if (nucleo) { doMes = doMes.eq("nucleo_id", nucleo); abertas = abertas.eq("nucleo_id", nucleo); }
  if (turma) { doMes = doMes.eq("turma_id", turma); abertas = abertas.eq("turma_id", turma); }
  const [{ data: cobrancasMes, error: erroMes }, { data: emAberto, error: erroAberto }, { count: totalMes }] = await Promise.all([
    doMes.limit(5000),
    abertas.limit(10000),
    supabase.from("cobrancas").select("id", { count: "exact", head: true }).eq("competencia", competencia),
  ]);
  const mes = (cobrancasMes ?? []) as Cobranca[];
  // boletos pagos deste mês (pelo vencimento) ainda não ligados a uma atleta; sem filtro de núcleo/turma
  const fimMes = new Date(Date.UTC(Number(competencia.slice(0, 4)), Number(competencia.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const { count: aConferir } = nucleo || turma ? { count: 0 } : await supabase.from("boletos").select("id", { count: "exact", head: true })
    .eq("conciliacao", "a_conferir").gte("vencimento", competencia).lte("vencimento", fimMes);

  const conta = (s: string) => mes.filter((c) => c.situacao_atual === s).length;
  const soma = (s: string[]) => mes.filter((c) => s.includes(c.situacao_atual)).reduce((t, c) => t + Number(c.valor_esperado), 0);
  const numeros = { pagas: conta("paga"), aberto: conta("em_aberto"), atraso: conta("em_atraso"), conferir: aConferir ?? 0, isentas: conta("isenta") + conta("cancelada") };
  const base = numeros.pagas + numeros.aberto + numeros.atraso + numeros.conferir || 1;
  const pct = (n: number) => `${(n / base) * 100}%`;

  // Lista de quem está em aberto: uma linha por atleta, com os meses e o total
  const porAtleta = new Map<string, { nome: string; nucleo: string; meses: string[]; total: number; atraso: boolean; cobrancas: CobrancaAberta[] }>();
  for (const c of (emAberto ?? []) as Cobranca[]) {
    if (!c.atleta_id) continue;
    const item = porAtleta.get(c.atleta_id) ?? { nome: c.atleta_nome ?? "", nucleo: c.nucleo_nome ?? "", meses: [], total: 0, atraso: false, cobrancas: [] };
    item.cobrancas.push({ id: c.id, competencia: c.competencia, valor: Number(c.valor_esperado), atraso: c.situacao_atual === "em_atraso" });
    item.meses.push(competenciaCurta(c.competencia));
    item.total += Number(c.valor_esperado);
    item.atraso ||= c.situacao_atual === "em_atraso";
    porAtleta.set(c.atleta_id, item);
  }
  const ids = [...porAtleta.keys()];
  const responsaveis = new Map<string, { nome: string | null; celular: string | null; parentesco: string | null }>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await supabase.from("vw_atletas").select("id, resp_financeiro_nome, resp_financeiro_celular, resp_financeiro_parentesco").in("id", ids.slice(i, i + 200));
    (data ?? []).forEach((r) => responsaveis.set(r.id as string, { nome: r.resp_financeiro_nome, celular: r.resp_financeiro_celular, parentesco: r.resp_financeiro_parentesco }));
  }
  const lista = [...porAtleta.entries()].sort((a, b) => b[1].meses.length - a[1].meses.length || a[1].nome.localeCompare(b[1].nome, "pt-BR"));
  const totalAberto = lista.reduce((t, [, v]) => t + v.total, 0);
  const volta = `/mensalidades?${new URLSearchParams({ competencia: competencia.slice(0, 7), ...(nucleo ? { nucleo } : {}), ...(turma ? { turma } : {}) })}`;
  const hoje = hojeIso();
  const pagas = mes.filter((c) => c.situacao_atual === "paga").sort((a, b) => (a.atleta_nome ?? "").localeCompare(b.atleta_nome ?? "", "pt-BR"));
  const linkLista = (l: string) => `/mensalidades?${new URLSearchParams({ competencia: competencia.slice(0, 7), ...(nucleo ? { nucleo } : {}), ...(turma ? { turma } : {}), ...(l ? { lista: l } : {}) })}`;

  return (
    <>
      <form className="filtros" role="search">
        <select name="competencia" defaultValue={competencia.slice(0, 7)} aria-label="Mês">
          {opcoes.sort().map((c) => <option key={c} value={c.slice(0, 7)}>{nomeCompetencia(c)}</option>)}
        </select>
        <select name="nucleo" defaultValue={nucleo} aria-label="Núcleo">
          <option value="">Núcleo (todos)</option>
          {(nucleos ?? []).map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}
        </select>
        <select name="turma" defaultValue={turma} aria-label="Turma">
          <option value="">Turma (todas)</option>
          {(nucleos ?? []).map((n) => (
            <optgroup key={n.id} label={n.nome}>
              {ordenarTurmas((turmas ?? []).filter((t) => t.nucleo_id === n.id)).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </optgroup>
          ))}
        </select>
        {verPagas && <input type="hidden" name="lista" value="pagas" />}
        <button className="botao">Ver</button>
        {(nucleo || turma) && <Link href={`/mensalidades?competencia=${competencia.slice(0, 7)}`} className="link" style={{ alignSelf: "center" }}>Limpar</Link>}
      </form>

      {(erroMes || erroAberto) && (
        <div className="aviso erro" role="alert">
          Não foi possível ler as cobranças. Avise quem cuida do sistema e mande esta mensagem: {(erroMes ?? erroAberto)?.message}
        </div>
      )}

      {busca.geradas !== undefined && (
        <div className="aviso" role="status">
          {Number(busca.geradas)} {Number(busca.geradas) === 1 ? "cobrança criada" : "cobranças criadas"} para {nomeCompetencia(competencia)}
          {Number(busca.existentes) > 0 && <>; {String(busca.existentes)} já existiam e não mudaram</>}
          {Number(busca.sem_preco) > 0 && <>; {String(busca.sem_preco)} {Number(busca.sem_preco) === 1 ? "matrícula ficou" : "matrículas ficaram"} sem cobrança porque o núcleo está com preço “a definir”</>}.
        </div>
      )}

      {!totalMes && (
        <div className="aviso">
          <p style={{ margin: "0 0 10px" }}>As cobranças de <b>{nomeCompetencia(competencia)}</b> ainda não foram geradas.</p>
          <FormAcao acao={gerarCobrancas} rotulo={`Gerar cobranças de ${nomeCompetencia(competencia)}`} rotuloEnviando="Gerando…">
            <input type="hidden" name="competencia" value={competencia} />
            <input type="hidden" name="volta" value={`?${new URLSearchParams({ ...(nucleo ? { nucleo } : {}), ...(turma ? { turma } : {}) })}`} />
          </FormAcao>
        </div>
      )}

      <div className="bloco">
        <h2 style={{ textTransform: "none" }}>{nomeCompetencia(competencia)[0].toUpperCase() + nomeCompetencia(competencia).slice(1)}</h2>
        <div className="situacao">
          <div><div className="num pago">{numeros.pagas}</div><div className="rotulo">pagas</div></div>
          <div><div className="num">{numeros.aberto}</div><div className="rotulo">em aberto (no prazo)</div></div>
          <div><div className="num atraso">{numeros.atraso}</div><div className="rotulo">em atraso</div></div>
          <div><div className="num conferir">{numeros.conferir}</div><div className="rotulo">a conferir</div></div>
        </div>
        <div className="barra" aria-hidden="true">
          <i style={{ width: pct(numeros.pagas), background: "var(--verde)" }} />
          <i style={{ width: pct(numeros.conferir), background: "var(--aco)" }} />
          <i style={{ width: pct(numeros.aberto), background: "#c9cbce" }} />
          <i style={{ width: pct(numeros.atraso), background: "var(--bordo)" }} />
        </div>
        <div className="legenda">
          <span style={{ "--c": "var(--verde)" } as React.CSSProperties}>Pagas</span>
          <span style={{ "--c": "var(--aco)" } as React.CSSProperties}>A conferir</span>
          <span style={{ "--c": "#c9cbce" } as React.CSSProperties}>Em aberto</span>
          <span style={{ "--c": "var(--bordo)" } as React.CSSProperties}>Em atraso</span>
          <em>
            {mes.length} cobranças · esperado {formatarReal(soma(["paga", "em_aberto", "em_atraso"]))} · recebido {formatarReal(soma(["paga"]))}
            {numeros.isentas ? ` · ${numeros.isentas} ${numeros.isentas === 1 ? "isenta ou cancelada" : "isentas ou canceladas"}` : ""}
          </em>
        </div>
        {!!totalMes && (
          <details className="gerar-de-novo">
            <summary className="fraco">Matrículas novas neste mês? Gerar as cobranças que faltam</summary>
            <FormAcao acao={gerarCobrancas} rotulo="Gerar as que faltam" rotuloEnviando="Gerando…" classeBotao="botao pequeno">
              <input type="hidden" name="competencia" value={competencia} />
            <input type="hidden" name="volta" value={`?${new URLSearchParams({ ...(nucleo ? { nucleo } : {}), ...(turma ? { turma } : {}) })}`} />
              <p className="fraco" style={{ margin: "8px 0" }}>As cobranças que já existem não mudam.</p>
            </FormAcao>
          </details>
        )}
      </div>

      <div className="bloco rolagem">
        <nav className="alternar" aria-label="Lista">
          <Link href={linkLista("")} aria-current={!verPagas ? "page" : undefined}>Em aberto até {nomeCompetencia(competencia)} ({lista.length})</Link>
          <Link href={linkLista("pagas")} aria-current={verPagas ? "page" : undefined}>Pagas em {nomeCompetencia(competencia)} ({pagas.length})</Link>
        </nav>
        {!verPagas ? (
          <>
            {!!lista.length && <p className="fraco">{lista.length} {lista.length === 1 ? "atleta" : "atletas"}, total de {formatarReal(totalAberto)}.</p>}
            <table>
              <thead><tr><th>Atleta</th><th className="ocultar-movel">Núcleo</th><th>Responsável financeiro</th><th className="ocultar-movel">Telefone</th><th>Meses</th><th className="n">Valor</th><th><span className="sr-only">Ações</span></th></tr></thead>
              <tbody>
                {lista.length ? lista.map(([id, a]) => {
                  const r = responsaveis.get(id);
                  return (
                    <tr key={id}>
                      <td><Link href={`/atletas/${id}`} className="linha-link">{a.nome}</Link></td>
                      <td className="ocultar-movel fraco">{a.nucleo}</td>
                      <td>{r?.nome ?? <span className="selo neutro">a definir</span>}</td>
                      <td className="ocultar-movel fraco">{r?.celular ?? "—"}</td>
                      <td><span className={`selo ${a.atraso ? "atraso" : "neutro"}`}>{a.meses.join(", ")}</span></td>
                      <td className="n">{formatarReal(a.total)}</td>
                      <td className="n"><RegistrarPagamento atletaId={id} atletaNome={a.nome} cobrancas={a.cobrancas} volta={volta} hoje={hoje} rotulo="Pagou" /></td>
                    </tr>
                  );
                }) : <tr><td colSpan={7} className="vazio">Ninguém em aberto até este mês.</td></tr>}
              </tbody>
            </table>
          </>
        ) : (
          <>
            {!!pagas.length && <p className="fraco">{pagas.length} {pagas.length === 1 ? "atleta" : "atletas"}, total de {formatarReal(pagas.reduce((t, c) => t + Number(c.valor_esperado), 0))}.</p>}
            <table>
              <thead><tr><th>Atleta</th><th className="ocultar-movel">Núcleo</th><th className="n">Valor</th><th>Forma</th><th>Pago em</th></tr></thead>
              <tbody>
                {pagas.length ? pagas.map((c) => (
                  <tr key={c.id}>
                    <td>{c.atleta_id ? <Link href={`/atletas/${c.atleta_id}`} className="linha-link">{c.atleta_nome}</Link> : "(excluída)"}</td>
                    <td className="ocultar-movel fraco">{c.nucleo_nome}</td>
                    <td className="n">{formatarReal(c.valor_esperado)}</td>
                    <td>{c.pagamento_forma ? FORMAS_PAGAMENTO[c.pagamento_forma] ?? c.pagamento_forma : "—"}</td>
                    <td className="fraco">{c.pagamento_data ? formatarData(c.pagamento_data) : "—"}</td>
                  </tr>
                )) : <tr><td colSpan={5} className="vazio">Nenhuma mensalidade paga neste mês ainda.</td></tr>}
              </tbody>
            </table>
          </>
        )}
      </div>
    </>
  );
}
