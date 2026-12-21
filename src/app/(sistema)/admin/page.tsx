import Link from "next/link";
import { FormAcao } from "@/components/FormAcao";
import { formatarReal } from "@/lib/formato";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";
import { criarNucleo, moverNucleo } from "./actions";

type Preco = { nucleo_id: string; turma_id: string | null; temporada: number; valor: number | null };

/** Aba "Núcleos e preços": visão geral de todos os núcleos, turmas e mensalidades. */
export default async function NucleosEPrecos() {
  await exigirPapel(["admin"]);
  const supabase = await criarClienteServidor();
  const [{ data: nucleos }, { data: turmas }, { data: precos }, { data: temporadas }] = await Promise.all([
    supabase.from("nucleos").select("id, sigla, nome, ativo").order("ordem").order("nome"),
    supabase.from("turmas").select("id, nucleo_id, nome, ativo").order("ordem").order("nome"),
    supabase.from("precos").select("nucleo_id, turma_id, temporada, valor"),
    supabase.from("temporadas").select("ano").order("ano"),
  ]);
  const anos = (temporadas ?? []).map((t) => t.ano as number);
  const listaPrecos = (precos ?? []) as Preco[];
  const precoNucleo = (nucleoId: string, ano: number) =>
    listaPrecos.find((p) => p.nucleo_id === nucleoId && !p.turma_id && p.temporada === ano)?.valor ?? null;
  const excecoes = (nucleoId: string, ano: number) =>
    listaPrecos
      .filter((p) => p.nucleo_id === nucleoId && p.turma_id && p.temporada === ano)
      .map((p) => ({ turma: turmas?.find((t) => t.id === p.turma_id)?.nome ?? "", valor: p.valor }));

  return (
    <>
      <div className="bloco rolagem">
        <table>
          <thead>
            <tr>
              <th>Núcleo</th>
              <th className="ocultar-movel">Turmas</th>
              {anos.map((a) => <th key={a} className="n">{a}</th>)}
              <th className="n"><span className="visualmente-oculto">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {(nucleos ?? []).map((n, i, todos) => (
              <tr key={n.id} className={n.ativo ? "" : "arquivado"}>
                <td>
                  <b>{n.nome}</b> <span className="fraco">({n.sigla})</span>
                  {!n.ativo && <> <span className="selo neutro">arquivado</span></>}
                </td>
                <td className="ocultar-movel fraco">
                  {(turmas ?? []).filter((t) => t.nucleo_id === n.id && t.ativo).map((t) => t.nome).join(", ") || "Nenhuma turma"}
                </td>
                {anos.map((a) => {
                  const valor = precoNucleo(n.id, a);
                  return (
                    <td key={a} className="n">
                      {valor === null ? <span className="selo neutro">a definir</span> : formatarReal(valor)}
                      {excecoes(n.id, a).map((e) => (
                        <div key={e.turma} className="fraco" style={{ fontSize: 13 }}>{e.turma}: {formatarReal(e.valor)}</div>
                      ))}
                    </td>
                  );
                })}
                <td className="n">
                  <div className="linha-acoes" style={{ justifyContent: "flex-end" }}>
                    <form action={moverNucleo}>
                      <input type="hidden" name="nucleo_id" value={n.id} />
                      <input type="hidden" name="direcao" value="subir" />
                      <button className="link" disabled={i === 0} aria-label={`Subir ${n.nome}`}>Subir</button>
                    </form>
                    <form action={moverNucleo}>
                      <input type="hidden" name="nucleo_id" value={n.id} />
                      <input type="hidden" name="direcao" value="descer" />
                      <button className="link" disabled={i === todos.length - 1} aria-label={`Descer ${n.nome}`}>Descer</button>
                    </form>
                    <Link href={`/admin/nucleos/${n.id}`} className="botao pequeno">Editar</Link>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="fraco" style={{ margin: "12px 0 0" }}>
          A mensalidade de cada atleta vem desta tabela, pelo núcleo da turma e pela temporada do mês cobrado.
          O cadastro da atleta guarda só descontos e bolsas. “A definir” não gera cobrança.
        </p>
      </div>

      <div className="bloco">
        <h2>Novo núcleo</h2>
        <FormAcao acao={criarNucleo} rotulo="Criar núcleo" limparAoSalvar>
          <div className="campos">
            <div className="campo">
              <label htmlFor="sigla">Sigla</label>
              <input id="sigla" name="sigla" maxLength={10} placeholder="Ex.: CMB" />
            </div>
            <div className="campo l2">
              <label htmlFor="nome">Nome</label>
              <input id="nome" name="nome" placeholder="Ex.: Colégio Madre Bárbara" />
            </div>
          </div>
        </FormAcao>
      </div>
    </>
  );
}
