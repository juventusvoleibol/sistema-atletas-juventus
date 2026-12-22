import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";

/** Aba "Listas geradas": registro de toda listagem em PDF (pode conter CPF de menores). */
export default async function ListasGeradas() {
  await exigirPapel(["admin"]);
  const supabase = await criarClienteServidor();
  const [{ data: listas }, { data: perfis }] = await Promise.all([
    supabase.from("listas_geradas").select("id, gerado_em, gerado_por, titulo, filtros, campos, qtd_atletas, atleta_ids").order("gerado_em", { ascending: false }).limit(200),
    supabase.from("perfis").select("id, nome, papel"),
  ]);
  const ids = [...new Set((listas ?? []).flatMap((l) => (l.atleta_ids as string[]) ?? []))];
  const nomes = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await supabase.from("atletas").select("id, nome").in("id", ids.slice(i, i + 200));
    (data ?? []).forEach((a) => nomes.set(a.id as string, a.nome as string));
  }
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

  return (
    <div className="bloco rolagem">
      <p className="fraco" style={{ marginTop: 0 }}>Toda lista gerada fica registrada, porque pode conter CPF de menores.</p>
      {!listas?.length ? <p className="vazio">Nenhuma lista gerada ainda.</p> : (
        <table className="tabela-listas">
          <thead><tr><th>Quando</th><th>Quem</th><th>Título</th><th className="n">Atletas</th><th className="ocultar-movel">Campos</th></tr></thead>
          <tbody>
            {listas.map((l) => {
              const quem = perfis?.find((p) => p.id === l.gerado_por);
              const filtros = (l.filtros ?? {}) as { descricao?: string };
              return (
                <tr key={l.id}>
                  <td className="fraco">{hora.format(new Date(l.gerado_em))}</td>
                  <td>{quem?.nome ?? "usuário removido"}</td>
                  <td>
                    {l.titulo}
                    {filtros.descricao && <div className="fraco" style={{ fontSize: 13 }}>{filtros.descricao}</div>}
                    <details>
                      <summary className="fraco" style={{ fontSize: 13 }}>Ver atletas</summary>
                      <div style={{ fontSize: 13 }}>{((l.atleta_ids as string[]) ?? []).map((id) => nomes.get(id) ?? "cadastro excluído").join(", ")}</div>
                    </details>
                  </td>
                  <td className="n">{l.qtd_atletas}</td>
                  <td className="ocultar-movel fraco" style={{ fontSize: 13 }}>{((l.campos as string[]) ?? []).join(", ")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
