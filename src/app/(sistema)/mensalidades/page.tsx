import Link from "next/link";
import { FormAcao } from "@/components/FormAcao";
import { LembrarFiltroPainel, SeletorMes } from "@/components/SeletorMes";
import { RegistrarPagamento, type CobrancaAberta } from "@/components/RegistrarPagamento";
import { competenciaCurta, competenciaPadrao, competenciasDisponiveis, FORMAS_PAGAMENTO, hojeIso, lerCompetencia, nomeCompetencia } from "@/lib/competencia";
import { anoAtual, formatarReal } from "@/lib/formato";
import { formatarData } from "@/lib/normalizacao";
import { ordenarTurmas } from "@/lib/ordem";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";
import { filtroPainelGuardado } from "@/lib/filtro-painel";
import { gerarCobrancas } from "./actions";

type Cobranca = {
  id: string; atleta_id: string | null; atleta_nome: string | null; nucleo_id: string; nucleo_nome: string | null; turma_id: string | null;
  competencia: string; valor_esperado: number; situacao: string; situacao_atual: string;
  pagamento_forma?: string | null; pagamento_data?: string | null;
};
type Ver = "aberto" | "atraso" | "pagas";

const maiuscula = (t: string) => t[0].toUpperCase() + t.slice(1);

/** Painel (visual novo): mês com setas, cartões que escolhem a lista e uma linha por atleta. */
export default async function PainelMensalidades(props: PageProps<"/mensalidades">) {
  await exigirPapel(["admin", "financeiro"]);
  const busca = await props.searchParams;
  // sem mês nem filtro no endereço (ex.: voltou pela aba): usa o que ficou da última vez
  const guardado = busca.competencia || busca.nucleo || busca.turma ? {} : await filtroPainelGuardado();

  const supabase = await criarClienteServidor();
  const [{ data: temporadas }, { data: nucleos }, { data: turmas }] = await Promise.all([
    supabase.from("temporadas").select("ano, meses_cobrados").gte("ano", anoAtual() - 1).order("ano"),
    supabase.from("nucleos").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("turmas").select("id, nome, nucleo_id").eq("ativo", true),
  ]);
  const temps = (temporadas ?? []) as { ano: number; meses_cobrados: number[] }[];
  const competencia = lerCompetencia(String(busca.competencia ?? guardado.competencia ?? "")) ?? competenciaPadrao(temps);
  const nucleo = String(busca.nucleo ?? guardado.nucleo ?? "");
  const turma = String(busca.turma ?? guardado.turma ?? "");
  const ver: Ver = busca.ver === "pagas" || busca.lista === "pagas" ? "pagas" : busca.ver === "atraso" ? "atraso" : "aberto";
  const opcoes = competenciasDisponiveis(temps);
  if (!opcoes.includes(competencia)) opcoes.push(competencia);
  opcoes.sort();
  const pos = opcoes.indexOf(competencia);
  const link = (mudar: Record<string, string>) => {
    const p = new URLSearchParams({ competencia: competencia.slice(0, 7), ...(nucleo ? { nucleo } : {}), ...(turma ? { turma } : {}), ...(ver !== "aberto" ? { ver } : {}), ...mudar });
    [...p.entries()].forEach(([k, v]) => { if (!v) p.delete(k); });
    return `/mensalidades?${p}`;
  };

  const campos = "id, atleta_id, atleta_nome, nucleo_id, nucleo_nome, turma_id, competencia, valor_esperado, situacao, situacao_atual, pagamento_forma, pagamento_data";
  let doMes = supabase.from("vw_cobrancas").select(campos).eq("competencia", competencia);
  let abertas = supabase.from("vw_cobrancas").select(campos).eq("situacao", "em_aberto").lte("competencia", competencia).order("competencia");
  if (nucleo) { doMes = doMes.eq("nucleo_id", nucleo); abertas = abertas.eq("nucleo_id", nucleo); }
  if (turma) { doMes = doMes.eq("turma_id", turma); abertas = abertas.eq("turma_id", turma); }
  const fimMes = new Date(Date.UTC(Number(competencia.slice(0, 4)), Number(competencia.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const [{ data: cobrancasMes, error: erroMes }, { data: emAberto, error: erroAberto }, { count: totalMes }, { count: aConferir }] = await Promise.all([
    doMes.limit(5000),
    abertas.limit(10000),
    supabase.from("cobrancas").select("id", { count: "exact", head: true }).eq("competencia", competencia),
    nucleo || turma ? Promise.resolve({ count: 0 }) : supabase.from("boletos").select("id", { count: "exact", head: true })
      .eq("conciliacao", "a_conferir").gte("vencimento", competencia).lte("vencimento", fimMes),
  ]);
  const mes = (cobrancasMes ?? []) as Cobranca[];
  const de = (s: string[]) => mes.filter((c) => s.includes(c.situacao_atual));
  const soma = (cs: Cobranca[]) => cs.reduce((t, c) => t + Number(c.valor_esperado), 0);
  const pagas = de(["paga"]), aberto = de(["em_aberto"]), atraso = de(["em_atraso"]);
  const esperado = soma([...pagas, ...aberto, ...atraso]);
  const recebido = soma(pagas);
  const pct = esperado ? Math.round((recebido / esperado) * 100) : 0;

  // uma linha por atleta, com todos os meses em aberto até o mês escolhido
  const porAtleta = new Map<string, { nome: string; nucleo: string; meses: string[]; total: number; atraso: boolean; cobrancas: CobrancaAberta[] }>();
  for (const c of (emAberto ?? []) as Cobranca[]) {
    if (!c.atleta_id) continue;
    const item = porAtleta.get(c.atleta_id) ?? { nome: c.atleta_nome ?? "", nucleo: c.nucleo_nome ?? "", meses: [], total: 0, atraso: false, cobrancas: [] };
    item.meses.push(competenciaCurta(c.competencia));
    item.total += Number(c.valor_esperado);
    item.atraso ||= c.situacao_atual === "em_atraso";
    item.cobrancas.push({ id: c.id, competencia: c.competencia, valor: Number(c.valor_esperado), atraso: c.situacao_atual === "em_atraso" });
    porAtleta.set(c.atleta_id, item);
  }
  const todas = [...porAtleta.entries()];
  const comAtraso = todas.filter(([, a]) => a.atraso);
  const totalDe = (xs: typeof todas) => xs.reduce((t, [, a]) => t + a.total, 0);
  const lista = ver === "atraso" ? comAtraso : todas;
  const limite = Math.min(Math.max(Number(busca.mostrar) || 100, 100), 3000); // 100 por vez; "Mostrar mais" aumenta
  lista.sort((a, b) => b[1].meses.length - a[1].meses.length || a[1].nome.localeCompare(b[1].nome, "pt-BR"));
  const visiveis = lista.slice(0, limite);
  const ids = visiveis.map(([id]) => id);
  const resp = new Map<string, { nome: string | null; celular: string | null }>();
  const lotes = [];
  for (let i = 0; i < ids.length; i += 200) lotes.push(ids.slice(i, i + 200));
  // todos os pedaços ao mesmo tempo (antes iam um depois do outro)
  for (const { data } of await Promise.all(lotes.map((l) => supabase.from("vw_atletas").select("id, resp_financeiro_nome, resp_financeiro_celular").in("id", l)))) {
    (data ?? []).forEach((r) => resp.set(r.id as string, { nome: r.resp_financeiro_nome, celular: r.resp_financeiro_celular }));
  }
  const volta = link({});
  const hoje = hojeIso();
  const pagasOrdem = [...pagas].sort((a, b) => (a.atleta_nome ?? "").localeCompare(b.atleta_nome ?? "", "pt-BR"));

  const cartao = (chave: Ver | "conferir", rotulo: string, n: number, valor: number | null, classe: string) => {
    const href = chave === "conferir" ? "/mensalidades/conferir" : link({ ver: chave === "aberto" ? "" : chave });
    return (
      <Link href={href} prefetch={false} className={`cartao-situacao ${classe} ${ver === chave ? "ativo" : ""}`} aria-current={ver === chave ? "true" : undefined}>
        <span className="cartao-num">{n}</span>
        <span className="cartao-rotulo">{rotulo}</span>
        {valor !== null && <span className="cartao-valor">{formatarReal(valor)}</span>}
      </Link>
    );
  };

  return (
    <>
      <LembrarFiltroPainel competencia={competencia.slice(0, 7)} nucleo={nucleo} turma={turma} />
      <div className="painel-topo">
        <div className="navega-mes">
          {pos > 0 ? <Link href={link({ competencia: opcoes[pos - 1].slice(0, 7) })} prefetch={false} className="botao discreto pequeno" aria-label="Mês anterior">‹</Link> : <span className="botao discreto pequeno desligado">‹</span>}
          <SeletorMes atual={competencia} opcoes={opcoes.map((c) => ({ valor: c, rotulo: maiuscula(nomeCompetencia(c)), href: link({ competencia: c.slice(0, 7) }) }))} />
          {pos < opcoes.length - 1 ? <Link href={link({ competencia: opcoes[pos + 1].slice(0, 7) })} prefetch={false} className="botao discreto pequeno" aria-label="Próximo mês">›</Link> : <span className="botao discreto pequeno desligado">›</span>}
        </div>
        <form className="filtros painel-filtros" role="search">
          <input type="hidden" name="competencia" value={competencia.slice(0, 7)} />
          {ver !== "aberto" && <input type="hidden" name="ver" value={ver} />}
          <select name="nucleo" defaultValue={nucleo} aria-label="Núcleo">
            <option value="">Todos os núcleos</option>
            {(nucleos ?? []).map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}
          </select>
          <select name="turma" defaultValue={turma} aria-label="Turma">
            <option value="">Todas as turmas</option>
            {(nucleos ?? []).map((n) => (
              <optgroup key={n.id} label={n.nome}>
                {ordenarTurmas((turmas ?? []).filter((t) => t.nucleo_id === n.id)).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </optgroup>
            ))}
          </select>
          <button className="botao pequeno">Filtrar</button>
          {(nucleo || turma) && <Link href={link({ nucleo: "", turma: "" })} prefetch={false} className="link">Limpar</Link>}
        </form>
      </div>

      {(erroMes || erroAberto) && (
        <div className="aviso erro" role="alert">Não foi possível ler as cobranças. Avise quem cuida do sistema e mande esta mensagem: {(erroMes ?? erroAberto)?.message}</div>
      )}
      {busca.geradas !== undefined && (
        <div className="aviso" role="status">
          {Number(busca.geradas)} {Number(busca.geradas) === 1 ? "cobrança criada" : "cobranças criadas"} para {nomeCompetencia(competencia)}
          {Number(busca.existentes) > 0 && <>; {String(busca.existentes)} já existiam e não mudaram</>}
          {Number(busca.sem_preco) > 0 && <>; {String(busca.sem_preco)} {Number(busca.sem_preco) === 1 ? "matrícula ficou" : "matrículas ficaram"} sem cobrança (preço “a definir”)</>}.
        </div>
      )}

      {!totalMes ? (
        <div className="bloco gerar-mes">
          <div>
            <h2>As cobranças de {nomeCompetencia(competencia)} ainda não foram geradas</h2>
            <p className="fraco" style={{ margin: 0 }}>Gere para acompanhar quem pagou. Ao importar um relatório do banco, os meses pagos são gerados sozinhos.</p>
          </div>
          <FormAcao acao={gerarCobrancas} rotulo={`Gerar cobranças de ${nomeCompetencia(competencia)}`} rotuloEnviando="Gerando…">
            <input type="hidden" name="competencia" value={competencia} />
            <input type="hidden" name="volta" value={`?${new URLSearchParams({ ...(nucleo ? { nucleo } : {}), ...(turma ? { turma } : {}) })}`} />
          </FormAcao>
        </div>
      ) : (
        <>
          <div className="cartoes-situacao">
            {cartao("pagas", `pagas em ${nomeCompetencia(competencia).split(" ")[0]}`, pagas.length, recebido, "pago")}
            {cartao("aberto", todas.length === 1 ? "atleta com mensalidade em aberto" : "atletas com mensalidade em aberto", todas.length, totalDe(todas), "")}
            {cartao("atraso", comAtraso.length === 1 ? "atleta em atraso" : "atletas em atraso", comAtraso.length, totalDe(comAtraso), "atraso")}
            {cartao("conferir", "a conferir", aConferir ?? 0, null, "conferir")}
          </div>
          <div className="recebido">
            <div className="recebido-barra" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
            <span className="fraco">{maiuscula(nomeCompetencia(competencia))}: recebido {formatarReal(recebido)} de {formatarReal(esperado)} ({pct}%)</span>
          </div>
        </>
      )}

      {!!totalMes && (
        <div className="bloco rolagem">
          {ver === "pagas" ? (
            <>
              <h2>Pagas em {nomeCompetencia(competencia)}</h2>
              <ul className="lista-atletas">
                {pagasOrdem.length ? pagasOrdem.map((c) => (
                  <li key={c.id}>
                    <div className="la-quem">
                      {c.atleta_id ? <Link href={`/atletas/${c.atleta_id}`} prefetch={false} className="la-nome">{c.atleta_nome}</Link> : <span className="la-nome">(excluída)</span>}
                      <span className="fraco">{c.nucleo_nome}</span>
                    </div>
                    <span className="fraco la-meio">{c.pagamento_forma ? `${FORMAS_PAGAMENTO[c.pagamento_forma] ?? c.pagamento_forma} · ${formatarData(c.pagamento_data)}` : ""}</span>
                    <span className="la-valor">{formatarReal(c.valor_esperado)}</span>
                  </li>
                )) : <li className="fraco">Nenhuma mensalidade paga neste mês ainda.</li>}
              </ul>
            </>
          ) : (
            <>
              <h2>{ver === "atraso" ? "Em atraso" : "Em aberto"} até {nomeCompetencia(competencia)}</h2>
              <p className="fraco" style={{ margin: "-6px 0 2px", fontSize: 13 }}>Inclui os meses anteriores que ainda não foram pagos.</p>
              <p className="fraco" style={{ marginTop: -6 }}>
                {lista.length ? `${lista.length} ${lista.length === 1 ? "atleta" : "atletas"} · total ${formatarReal(lista.reduce((t, [, a]) => t + a.total, 0))}` : ""}
              </p>
              <ul className="lista-atletas">
                {visiveis.length ? visiveis.map(([id, a]) => {
                  const r = resp.get(id);
                  return (
                    <li key={id}>
                      <div className="la-quem">
                        <Link href={`/atletas/${id}`} prefetch={false} className="la-nome">{a.nome}</Link>
                        <span className="fraco">{[a.nucleo, r?.nome, r?.celular].filter(Boolean).join(" · ")}</span>
                      </div>
                      <span className={`selo ${a.atraso ? "atraso" : "neutro"} la-meio`}>{a.meses.join(", ")}</span>
                      <span className="la-valor">{formatarReal(a.total)}</span>
                      <RegistrarPagamento atletaId={id} atletaNome={a.nome} cobrancas={a.cobrancas} volta={volta} hoje={hoje} rotulo="Pagou" />
                    </li>
                  );
                }) : <li className="fraco">{ver === "atraso" ? "Ninguém em atraso." : "Ninguém em aberto até este mês."}</li>}
              </ul>
              {lista.length > visiveis.length && (
                <div className="mostrar-mais">
                  <span className="fraco">Mostrando {visiveis.length} de {lista.length}.</span>
                  <Link href={link({ mostrar: String(limite + 200) })} className="botao pequeno" scroll={false} prefetch={false}>Mostrar mais {Math.min(lista.length - visiveis.length, 200)}</Link>
                </div>
              )}
            </>
          )}
          <details className="mais-acoes">
            <summary className="fraco">Matrícula nova neste mês? Gerar as cobranças que faltam</summary>
            <FormAcao acao={gerarCobrancas} rotulo="Gerar as que faltam" rotuloEnviando="Gerando…" classeBotao="botao pequeno">
              <input type="hidden" name="competencia" value={competencia} />
              <input type="hidden" name="volta" value={`?${new URLSearchParams({ ...(nucleo ? { nucleo } : {}), ...(turma ? { turma } : {}) })}`} />
              <p className="fraco" style={{ margin: "8px 0" }}>As cobranças que já existem não mudam.</p>
            </FormAcao>
          </details>
        </div>
      )}
    </>
  );
}
