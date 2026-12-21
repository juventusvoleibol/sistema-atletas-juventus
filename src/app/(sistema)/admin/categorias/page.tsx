import { FormAcao } from "@/components/FormAcao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";
import { criarCategoria, excluirCategoria, salvarCategoria } from "../actions";

/** Aba "Categorias": regras de categoria por idade (configuráveis). */
export default async function Categorias() {
  await exigirPapel(["admin"]);
  const supabase = await criarClienteServidor();
  const { data: categorias } = await supabase.from("regras_categoria").select("id, nome, idade_max").order("idade_max", { ascending: false });

  return (
    <>
      <div className="bloco rolagem">
        <p className="fraco" style={{ marginTop: 0 }}>
          A categoria é calculada pela <b>idade que a atleta completa no ano da temporada</b>.
        </p>
        <table>
          <thead>
            <tr>
              <th>Categoria</th>
              <th>Idade máxima</th>
              <th><span className="visualmente-oculto">Salvar</span></th>
              <th className="ocultar-movel">Faixa de idade</th>
              <th><span className="visualmente-oculto">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {(categorias ?? []).map((c, i, todas) => {
              const min = i === todas.length - 1 ? null : (todas[i + 1].idade_max as number) + 1;
              const max = c.idade_max as number;
              return (
                <tr key={c.id}>
                  <td>
                    <input form={`cat-${c.id}`} name="nome" defaultValue={c.nome} aria-label="Nome da categoria" className="entrada-curta" />
                  </td>
                  <td>
                    <input form={`cat-${c.id}`} name="idade_max" defaultValue={max} inputMode="numeric" aria-label={`Idade máxima de ${c.nome}`} className="entrada-numero" />
                  </td>
                  <td>
                    <FormAcao id={`cat-${c.id}`} acao={salvarCategoria} rotulo="Salvar" classeBotao="botao pequeno">
                      <input type="hidden" name="id" value={c.id} />
                    </FormAcao>
                  </td>
                  <td className="ocultar-movel">{min === null ? `até ${max} anos` : min === max ? `${max} anos` : `${min} a ${max} anos`}</td>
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
