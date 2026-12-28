import Link from "next/link";
import { formatarCodigo } from "@/lib/codigo";
import { rotuloParentesco, SITUACOES } from "@/lib/campos";
import { competenciaCurta, competenciaPadrao, SITUACOES_COBRANCA } from "@/lib/competencia";
import { digitos, normalizar } from "@/lib/normalizacao";
import { ordenarTurmas } from "@/lib/ordem";
import { criarClienteServidor } from "@/lib/supabase/server";
import { usuarioAtual } from "@/lib/usuario";

/** Lista de atletas com busca (nome, CPF ou responsável) e filtros. Clique abre a ficha. */
export default async function Atletas(props: PageProps<"/atletas">) {
  const usuario = await usuarioAtual();
  const busca = await props.searchParams;
  const q = String(busca.q ?? "").trim();
  const nucleo = String(busca.nucleo ?? "");
  const turma = String(busca.turma ?? "");
  const categoria = String(busca.categoria ?? "");
  const situacao = String(busca.situacao ?? "");

  // quantas atletas mostrar (100 por vez; "Mostrar mais" aumenta). A busca e os filtros valem para todas.
  const limite = Math.min(Math.max(Number(busca.mostrar) || 100, 100), 3000);
  const verMensalidade = usuario.papel === "admin" || usuario.papel === "financeiro";
  const termo = normalizar(q).replace(/[%_,()]/g, " ").trim();
  const numeros = digitos(q);

  const supabase = await criarClienteServidor();
  // 1ª rodada: tudo o que não depende de nada, ao mesmo tempo
  let respQ = supabase.from("responsaveis").select("id").limit(200);
  respQ = numeros.length >= 3 && numeros.length === q.replace(/[\s.\-]/g, "").length
    ? respQ.like("cpf", `%${numeros}%`)
    : respQ.ilike("nome_normalizado", `%${termo}%`);
  const [{ data: nucleos }, { data: turmas }, { data: categorias }, { data: temps }, { count: total }, { data: resps }] = await Promise.all([
    supabase.from("nucleos").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("turmas").select("id, nome, nucleo_id").eq("ativo", true),
    supabase.from("regras_categoria").select("id, nome").order("idade_max", { ascending: false }),
    verMensalidade ? supabase.from("temporadas").select("ano, meses_cobrados") : Promise.resolve({ data: [] }),
    supabase.from("atletas").select("id", { count: "exact", head: true }),
    q ? respQ : Promise.resolve({ data: [] as { id: string }[] }),
  ]);

  // atletas ligadas a responsáveis com esse nome ou CPF (só na busca)
  let idsPorResp: string[] = [];
  if (resps?.length) {
    const { data: lig } = await supabase.from("atleta_responsaveis").select("atleta_id").in("responsavel_id", resps.map((r) => r.id));
    idsPorResp = [...new Set((lig ?? []).map((l) => l.atleta_id as string))];
  }

  let consulta = supabase
    .from("vw_atletas")
    .select("id, codigo, nome, cpf, nucleo_nome, turma_nome, categoria_nome, situacao, temporada, resp_financeiro_nome, resp_financeiro_parentesco", { count: "exact" })
    .order("nome")
    .range(0, limite - 1);
  if (nucleo) consulta = consulta.eq("nucleo_id", nucleo);
  if (turma) consulta = consulta.eq("turma_id", turma);
  if (categoria) consulta = consulta.eq("categoria_id", categoria);
  if (situacao === "sem") consulta = consulta.is("matricula_id", null);
  else if (situacao) consulta = consulta.eq("situacao", situacao);
  if (q) {
    const condicoes = [`nome_normalizado.ilike.%${termo}%`];
    if (numeros.length >= 3) condicoes.push(`cpf.like.%${numeros}%`);
    // só números, até 5 dígitos: também procura pelo número de cadastro (0042 ou 42)
    if (numeros && numeros === q.trim() && numeros.length <= 5) condicoes.push(`codigo.eq.${Number(numeros)}`);
    if (idsPorResp.length) condicoes.push(`id.in.(${idsPorResp.join(",")})`);
    consulta = consulta.or(condicoes.join(","));
  }

  // 2ª rodada: a lista e a situação da mensalidade do mês, ao mesmo tempo
  // (situação só para admin e financeiro; o banco também esconde do treinador)
  const competenciaAtual = verMensalidade ? competenciaPadrao((temps ?? []) as { ano: number; meses_cobrados: number[] }[]) : "";
  const [{ data: atletas, error, count: encontradas }, { data: cobs }] = await Promise.all([
    consulta,
    verMensalidade
      ? supabase.from("vw_cobrancas").select("atleta_id, situacao_atual").eq("competencia", competenciaAtual).limit(5000)
      : Promise.resolve({ data: [] as { atleta_id: string | null; situacao_atual: string }[] }),
  ]);
  const situacaoMes = new Map<string, string>();
  (cobs ?? []).forEach((c) => c.atleta_id && situacaoMes.set(c.atleta_id as string, c.situacao_atual as string));
  const faltam = Math.max(0, (encontradas ?? 0) - (atletas?.length ?? 0));
  const linkMais = `/atletas?${new URLSearchParams({ ...(q ? { q } : {}), ...(nucleo ? { nucleo } : {}), ...(turma ? { turma } : {}), ...(categoria ? { categoria } : {}), ...(situacao ? { situacao } : {}), mostrar: String(limite + 200) })}`;
  const filtrando = q || nucleo || turma || categoria || situacao;

  return (
    <>
      <div className="topo">
        <div>
          <h1>Atletas</h1>
          <p className="sub">{atletas ? (filtrando ? `${encontradas ?? atletas.length} de ${total ?? "?"} atletas` : `${total ?? atletas.length} atletas no cadastro`) : ""}</p>
        </div>
        {usuario.papel === "admin" && (
          <div className="acoes"><Link href="/atletas/novo" className="botao">Cadastrar atleta</Link></div>
        )}
      </div>
      {busca.excluida && <div className="aviso" role="status">Cadastro excluído definitivamente. Ficou registrado no histórico que houve exclusão, quando e por quem.</div>}

      <form className="filtros" role="search">
        <input type="search" name="q" defaultValue={q} placeholder="Nome, nº, CPF ou responsável" aria-label="Buscar" />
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
        <select name="categoria" defaultValue={categoria} aria-label="Categoria">
          <option value="">Categoria (todas)</option>
          {(categorias ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        <select name="situacao" defaultValue={situacao} aria-label="Situação">
          <option value="">Situação (todas)</option>
          {SITUACOES.map((s) => <option key={s.valor} value={s.valor}>{s.rotulo}</option>)}
          <option value="sem">Sem matrícula</option>
        </select>
        <button className="botao">Filtrar</button>
        {filtrando && <Link href="/atletas" className="link" style={{ alignSelf: "center" }}>Limpar</Link>}
      </form>

      {error && <div className="aviso erro" role="alert">Não foi possível carregar a lista de atletas. Recarregue a página; se continuar, avise a administração.</div>}
      <div className="bloco rolagem">
        <table>
          <thead>
            <tr>
              <th className="codigo">Nº</th>
              <th>Nome</th>
              <th>Núcleo</th>
              <th>Turma</th>
              <th className="ocultar-movel">Categoria</th>
              <th className="ocultar-movel">Responsável financeiro</th>
              <th className="ocultar-movel">Matrícula</th>
              {verMensalidade && <th>Mensalidade {competenciaAtual ? competenciaCurta(competenciaAtual) : ""}</th>}
            </tr>
          </thead>
          <tbody>
            {atletas?.length ? (
              atletas.map((a) => (
                <tr key={a.id}>
                  <td className="codigo fraco">{formatarCodigo(a.codigo)}</td>
                  <td><Link href={`/atletas/${a.id}`} prefetch={false} className="linha-link">{a.nome}</Link></td>
                  <td>{a.nucleo_nome ?? "—"}</td>
                  <td>{a.turma_nome ?? "—"}</td>
                  <td className="ocultar-movel fraco">{a.categoria_nome ?? "—"}</td>
                  <td className="ocultar-movel">
                    {a.resp_financeiro_nome ?? <span className="selo neutro">a definir</span>}{" "}
                    {a.resp_financeiro_parentesco && <span className="fraco">({rotuloParentesco(a.resp_financeiro_parentesco).toLowerCase()})</span>}
                  </td>
                  <td className="ocultar-movel">
                    {a.situacao ? (
                      <span className={`selo ${a.situacao === "ativa" ? "pago" : a.situacao === "desligada" ? "atraso" : "neutro"}`}>
                        {SITUACOES.find((s) => s.valor === a.situacao)?.rotulo} {a.temporada}
                      </span>
                    ) : <span className="selo neutro">sem matrícula</span>}
                  </td>
                  {verMensalidade && (
                    <td>
                      {situacaoMes.has(a.id) ? (
                        <span className={`selo ${SITUACOES_COBRANCA[situacaoMes.get(a.id)!]?.classe ?? "neutro"}`}>{SITUACOES_COBRANCA[situacaoMes.get(a.id)!]?.rotulo}</span>
                      ) : <span className="fraco">—</span>}
                    </td>
                  )}
                </tr>
              ))
            ) : (
              <tr><td colSpan={verMensalidade ? 8 : 7} className="vazio">{filtrando ? "Nenhum resultado. Confira a grafia ou limpe os filtros." : "Nenhuma atleta cadastrada ainda."}</td></tr>
            )}
          </tbody>
        </table>
        {faltam > 0 && (
          <div className="mostrar-mais">
            <span className="fraco">Mostrando {atletas?.length} de {encontradas}.</span>
            <Link href={linkMais} className="botao pequeno" scroll={false}>Mostrar mais {Math.min(faltam, 200)}</Link>
          </div>
        )}
      </div>
    </>
  );
}
