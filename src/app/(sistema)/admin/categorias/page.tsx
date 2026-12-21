import { FormAcao } from "@/components/FormAcao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";
import { criarCategoria, excluirCategoria, salvarCategoria } from "../actions";

/** Aba "Categorias": regras de categoria por idade (configuráveis). */
export default async function Categorias() {
  await exigirPapel(["admin"]);
  const supabase = await criarClienteServidor();
  const [{ data: categorias }, { data: temporadas }] = await Promise.all([
    supabase.from("regras_categoria").select("id, nome, idade_max").order("idade_max"),
    supabase.from("temporadas").select("ano").order("ano", { ascending: false }).limit(1),
  ]);
  const ano = (temporadas?.[0]?.ano as number | undefined) ?? new Date().getFullYear();

  return (
    <>
      <div className="bloco rolagem">
        <p className="fraco" style={{ marginTop: 0 }}>
          A categoria é calculada pela <b>idade que a atleta completa no ano da temporada</b>. Cada atleta fica na primeira
          categoria cuja idade máxima a comporta. Na ficha da atleta dá para trocar a categoria à mão.
        </p>
        <table>
          <thead>
            <tr>
              <th>Categoria</th>
              <th>Idade máxima</th>
              <th className="ocultar-movel">Faixa de idade</th>
              <th className="ocultar-movel">Ano de nascimento em {ano}</th>
              <th><span className="visualmente-oculto">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {(categorias ?? []).map((c, i, todas) => {
              const min = i === 0 ? null : (todas[i - 1].idade_max as number) + 1;
              const max = c.idade_max as number;
              return (
                <tr key={c.id}>
                  <td colSpan={2}>
                    <FormAcao acao={salvarCategoria} rotulo="Salvar" classeBotao="botao pequeno" className="linha-acoes">
                      <input type="hidden" name="id" value={c.id} />
                      <input name="nome" defaultValue={c.nome} aria-label="Nome da categoria" className="entrada-curta" />
                      <input name="idade_max" defaultValue={max} inputMode="numeric" aria-label={`Idade máxima de ${c.nome}`} className="entrada-numero" />
                    </FormAcao>
                  </td>
                  <td className="ocultar-movel">{min === null ? `até ${max} anos` : min === max ? `${max} anos` : `${min} a ${max} anos`}</td>
                  <td className="ocultar-movel fraco">{min === null ? `${ano - max} ou depois` : min === max ? `${ano - max}` : `${ano - max} a ${ano - min}`}</td>
                  <td>
                    <FormAcao acao={excluirCategoria} rotulo="Excluir" classeBotao="link perigo"
                      confirmar={`Excluir a categoria "${c.nome}"? Atletas com essa categoria escolhida à mão voltam para o cálculo automático.`}>
                      <input type="hidden" name="id" value={c.id} />
                    </FormAcao>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="bloco">
        <h2>Nova categoria</h2>
        <FormAcao acao={criarCategoria} rotulo="Criar categoria" limparAoSalvar>
          <div className="campos">
            <div className="campo l2">
              <label htmlFor="cat_nome">Nome</label>
              <input id="cat_nome" name="nome" placeholder="Ex.: Juvenil" />
            </div>
            <div className="campo">
              <label htmlFor="cat_idade">Idade máxima</label>
              <input id="cat_idade" name="idade_max" inputMode="numeric" placeholder="Ex.: 21" />
            </div>
          </div>
        </FormAcao>
      </div>
    </>
  );
}
