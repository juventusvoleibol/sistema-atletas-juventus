import { criarClienteServidor } from "@/lib/supabase/server";
import { usuarioAtual } from "@/lib/usuario";

const SITUACAO: Record<string, string> = { ativa: "Ativa", afastada: "Afastada", desligada: "Desligada" };
const PARENTESCO: Record<string, string> = { mae: "mãe", pai: "pai" };

/**
 * Lista de atletas (versão inicial da etapa 2, para conferir login, perfis e dados fictícios).
 * Busca, filtros e ficha chegam na etapa 4.
 */
export default async function Atletas() {
  await usuarioAtual();
  const supabase = await criarClienteServidor();
  const { data: atletas, error } = await supabase
    .from("vw_atletas")
    .select("id, nome, nucleo_nome, turma_nome, categoria_nome, situacao, temporada, resp_financeiro_nome, resp_financeiro_parentesco")
    .order("nome");

  return (
    <>
      <div className="topo">
        <div>
          <h1>Atletas</h1>
          <p className="sub">{atletas ? `${atletas.length} atletas cadastradas` : ""}</p>
        </div>
      </div>
      {error && <div className="aviso erro" role="alert">Não foi possível carregar a lista de atletas. Recarregue a página; se continuar, avise a administração.</div>}
      <div className="bloco rolagem">
        <table>
          <thead>
            <tr>
              <th>Nome</th>
              <th>Núcleo</th>
              <th>Turma</th>
              <th className="ocultar-movel">Categoria</th>
              <th className="ocultar-movel">Responsável financeiro</th>
              <th className="ocultar-movel">Matrícula</th>
            </tr>
          </thead>
          <tbody>
            {atletas?.length ? (
              atletas.map((a) => (
                <tr key={a.id}>
                  <td>{a.nome}</td>
                  <td>{a.nucleo_nome ?? "—"}</td>
                  <td>{a.turma_nome ?? "—"}</td>
                  <td className="ocultar-movel fraco">{a.categoria_nome ?? "—"}</td>
                  <td className="ocultar-movel">
                    {a.resp_financeiro_nome ?? <span className="selo neutro">a definir</span>}{" "}
                    {a.resp_financeiro_parentesco && (
                      <span className="fraco">({PARENTESCO[a.resp_financeiro_parentesco] ?? a.resp_financeiro_parentesco})</span>
                    )}
                  </td>
                  <td className="ocultar-movel">
                    <span className={`selo ${a.situacao === "ativa" ? "pago" : a.situacao === "desligada" ? "atraso" : "neutro"}`}>
                      {SITUACAO[a.situacao ?? ""] ?? "—"} {a.temporada}
                    </span>
                  </td>
                </tr>
              ))
            ) : (
              <tr><td colSpan={6} className="vazio">Nenhuma atleta cadastrada ainda.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
