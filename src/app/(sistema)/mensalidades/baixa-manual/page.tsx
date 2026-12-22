import Link from "next/link";
import { AcaoComMotivo } from "@/components/AcaoComMotivo";
import { RegistrarPagamento, type CobrancaAberta } from "@/components/RegistrarPagamento";
import { competenciaCurta, FORMAS_PAGAMENTO, hojeIso } from "@/lib/competencia";
import { formatarReal } from "@/lib/formato";
import { formatarData, normalizar } from "@/lib/normalizacao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";
import { visualMensalidades } from "@/lib/visual";
import { desfazerPagamento } from "../actions";

type Alocacao = { valor_alocado: number; cobrancas: { competencia: string; atleta_id: string | null; atletas: { nome: string } | null } | null };
type Pagamento = {
  id: string; forma: string; valor: number; data_pagamento: string; observacao: string | null; criado_em: string;
  desfeito_em: string | null; desfeito_motivo: string | null;
  registrador: { nome: string } | null; desfazedor: { nome: string } | null;
  pagamento_cobrancas: Alocacao[];
};

const dataHora = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(iso));

/** Baixa manual: procurar a atleta e registrar o pagamento; últimos registros, com desfazer. */
export default async function BaixaManual(props: PageProps<"/mensalidades/baixa-manual">) {
  await exigirPapel(["admin", "financeiro"]);
  const busca = await props.searchParams;
  const q = String(busca.q ?? "").trim();
  const supabase = await criarClienteServidor();
  const hoje = hojeIso();
  const volta = `/mensalidades/baixa-manual${q ? `?q=${encodeURIComponent(q)}` : ""}`;

  // Busca: nome da atleta ou da pessoa responsável
  let encontradas: { id: string; nome: string; nucleo: string | null; cobrancas: CobrancaAberta[] }[] = [];
  if (q.length >= 2) {
    const termo = normalizar(q).replace(/[%_,()]/g, " ").trim();
    const [{ data: porNome }, { data: resps }] = await Promise.all([
      supabase.from("atletas").select("id").ilike("nome_normalizado", `%${termo}%`).limit(30),
      supabase.from("responsaveis").select("id").ilike("nome_normalizado", `%${termo}%`).limit(30),
    ]);
    let ids = (porNome ?? []).map((a) => a.id as string);
    if (resps?.length) {
      const { data: lig } = await supabase.from("atleta_responsaveis").select("atleta_id").in("responsavel_id", resps.map((r) => r.id));
      ids = [...new Set([...ids, ...(lig ?? []).map((l) => l.atleta_id as string)])];
    }
    if (ids.length) {
      const [{ data: atletas }, { data: abertas }] = await Promise.all([
        supabase.from("vw_atletas").select("id, nome, nucleo_nome").in("id", ids.slice(0, 40)).order("nome"),
        supabase.from("vw_cobrancas").select("id, atleta_id, competencia, valor_esperado, situacao_atual").in("atleta_id", ids.slice(0, 40)).eq("situacao", "em_aberto").order("competencia"),
      ]);
      encontradas = (atletas ?? []).map((a) => ({
        id: a.id as string, nome: a.nome as string, nucleo: a.nucleo_nome as string | null,
        cobrancas: (abertas ?? []).filter((c) => c.atleta_id === a.id)
          .map((c) => ({ id: c.id as string, competencia: c.competencia as string, valor: Number(c.valor_esperado), atraso: c.situacao_atual === "em_atraso" })),
      }));
    }
  }

  const { data: pagamentos, error } = await supabase.from("pagamentos")
    .select(`id, forma, valor, data_pagamento, observacao, criado_em, desfeito_em, desfeito_motivo,
      registrador:perfis!pagamentos_registrado_por_fkey(nome), desfazedor:perfis!pagamentos_desfeito_por_fkey(nome),
      pagamento_cobrancas(valor_alocado, cobrancas(competencia, atleta_id, atletas(nome)))`)
    .eq("origem", "manual").order("criado_em", { ascending: false }).limit(40);
  const lista = (pagamentos ?? []) as unknown as Pagamento[];
  const novo = (await visualMensalidades()) === "novo";

  return (
    <>
      <div className="bloco">
        <div className="cabecalho-bloco">
          <h2>Registrar pagamento</h2>
          <Link href="/mensalidades/baixa-manual/lote" className="link">Baixa em lote (vários de uma vez) →</Link>
        </div>
        <p className="fraco" style={{ marginTop: -4 }}>Para pagamentos fora do boleto, como Pix de mensalidade atrasada. Procure pela atleta ou pela pessoa responsável.</p>
        <form className="filtros" role="search">
          <input name="q" defaultValue={q} placeholder="Nome da atleta ou da pessoa responsável" aria-label="Buscar" style={{ flex: "1 1 280px" }} />
          <button className="botao">Buscar</button>
        </form>
        {q.length >= 2 && (
          <table>
            <thead><tr><th>Atleta</th><th className="ocultar-movel">Núcleo</th><th>Meses em aberto</th><th className="n">Valor</th><th><span className="sr-only">Ações</span></th></tr></thead>
            <tbody>
              {encontradas.length ? encontradas.map((a) => (
                <tr key={a.id}>
                  <td><Link href={`/atletas/${a.id}`} className="linha-link">{a.nome}</Link></td>
                  <td className="ocultar-movel fraco">{a.nucleo ?? "—"}</td>
                  <td>
                    {a.cobrancas.length
                      ? <span className={`selo ${a.cobrancas.some((c) => c.atraso) ? "atraso" : "neutro"}`}>{a.cobrancas.map((c) => competenciaCurta(c.competencia)).join(", ")}</span>
                      : <span className="fraco">nenhum</span>}
                  </td>
                  <td className="n">{a.cobrancas.length ? formatarReal(a.cobrancas.reduce((t, c) => t + c.valor, 0)) : "—"}</td>
                  <td className="n"><RegistrarPagamento atletaId={a.id} atletaNome={a.nome} cobrancas={a.cobrancas} volta={volta} hoje={hoje} classeBotao="botao principal pequeno" /></td>
                </tr>
              )) : <tr><td colSpan={5} className="vazio">Nenhuma atleta encontrada com “{q}”.</td></tr>}
            </tbody>
          </table>
        )}
      </div>

      {/* visual novo: a lista começa recolhida (abre ao clicar); visual anterior: sempre aberta */}
      <details className={`bloco rolagem ${novo ? "recolhivel" : ""}`} open={!novo}>
        <summary style={novo ? undefined : { listStyle: "none", pointerEvents: "none" }}>
          <h2>Últimos pagamentos manuais{novo ? ` (${lista.length})` : ""}</h2>{novo && <span className="fraco">mostrar</span>}
        </summary>
        {error && <div className="aviso erro" role="alert">Não foi possível ler os pagamentos: {error.message}</div>}
        <table>
          <thead><tr><th>Pago em</th><th>Atleta</th><th>Meses</th><th className="n">Valor</th><th>Forma</th><th className="ocultar-movel">Registrado por</th><th><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>
            {lista.length ? lista.map((p) => {
              const nomes = [...new Set(p.pagamento_cobrancas.map((a) => a.cobrancas?.atletas?.nome ?? "(excluída)"))];
              const meses = p.pagamento_cobrancas.map((a) => a.cobrancas?.competencia).filter(Boolean).sort().map((c) => competenciaCurta(c!));
              return (
                <tr key={p.id} className={p.desfeito_em ? "desfeito" : ""}>
                  <td>{formatarData(p.data_pagamento)}</td>
                  <td>
                    {nomes.join(", ")}
                    {p.observacao && <div className="fraco" style={{ fontSize: 12 }}>{p.observacao}</div>}
                  </td>
                  <td>{meses.join(", ")}</td>
                  <td className="n">{formatarReal(p.valor)}</td>
                  <td>{FORMAS_PAGAMENTO[p.forma] ?? p.forma}</td>
                  <td className="ocultar-movel fraco" style={{ whiteSpace: "nowrap" }}>{p.registrador?.nome ?? "—"}<div style={{ fontSize: 12 }}>{dataHora(p.criado_em)}</div></td>
                  <td className="n">
                    {p.desfeito_em ? (
                      <span className="fraco" style={{ fontSize: 12 }}>
                        Desfeito por {p.desfazedor?.nome ?? "—"} em {dataHora(p.desfeito_em)}
                        {p.desfeito_motivo && <>: {p.desfeito_motivo}</>}
                      </span>
                    ) : (
                      <AcaoComMotivo
                        acao={desfazerPagamento} rotulo="Desfazer" titulo="Desfazer pagamento" perigo
                        explicacao={<>O pagamento de <b>{nomes.join(", ")}</b> ({meses.join(", ")}, {formatarReal(p.valor)}) é desfeito e os meses voltam a ficar em aberto. O registro continua guardado.</>}
                        exemplo="Ex.: lançado na atleta errada"
                        ocultos={{ pagamento_id: p.id, volta }}
                      />
                    )}
                  </td>
                </tr>
              );
            }) : <tr><td colSpan={7} className="vazio">Nenhum pagamento manual registrado ainda.</td></tr>}
          </tbody>
        </table>
      </details>
    </>
  );
}
