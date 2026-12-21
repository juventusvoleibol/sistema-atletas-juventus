import { FormAcao } from "@/components/FormAcao";
import { rotuloTipo, TIPOS_CAMPO, type CampoDefinicao } from "@/lib/campos";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";
import { criarCampo, salvarCampo } from "../actions";

/** Aba "Campos do cadastro": criar, renomear, ordenar, arquivar e mudar a obrigatoriedade dos campos. */
export default async function Campos() {
  await exigirPapel(["admin"]);
  const supabase = await criarClienteServidor();
  const [{ data: campos }, { data: nucleos }] = await Promise.all([
    supabase.from("campos_definicao").select("*").order("ordem").order("rotulo"),
    supabase.from("nucleos").select("id, nome").eq("ativo", true).order("nome"),
  ]);
  const lista = (campos ?? []) as CampoDefinicao[];
  const nomeNucleo = (id: string) => nucleos?.find((n) => n.id === id)?.nome ?? "núcleo arquivado";

  return (
    <>
      <div className="bloco rolagem">
        <p className="fraco" style={{ marginTop: 0 }}>
          Todo campo em uso aparece no cadastro das atletas, na importação dos formulários e nas listas em PDF.
          Campo arquivado some dessas telas, mas os dados antigos continuam guardados.
        </p>
        <table className="tabela-campos">
          <thead>
            <tr>
              <th>Posição</th>
              <th>Campo</th>
              <th>Tipo</th>
              <th>Obrigatório</th>
              <th>Em uso</th>
              <th>Vale para</th>
              <th><span className="visualmente-oculto">Salvar</span></th>
            </tr>
          </thead>
          <tbody>
            {lista.map((c, i) => {
              const f = `campo-${c.id}`;
              return (
                <tr key={`${c.id}-${i}-${c.ativo}`} className={c.ativo ? "" : "arquivado"}>
                  <td>
                    <input form={f} name="posicao" defaultValue={i + 1} inputMode="numeric" className="entrada-numero" aria-label={`Posição de ${c.rotulo}`} />
                  </td>
                  <td>
                    {c.essencial ? (
                      <><b>{c.rotulo}</b> <span className="selo neutro">essencial</span></>
                    ) : (
                      <input form={f} name="rotulo" defaultValue={c.rotulo} className="entrada-curta" aria-label="Nome do campo" />
                    )}
                  </td>
                  <td className="fraco">
                    {rotuloTipo(c.tipo)}
                    {c.tipo === "escolha" && (
                      c.essencial ? <div>{(c.opcoes ?? []).join(", ")}</div> : (
                        <input form={f} name="opcoes" defaultValue={(c.opcoes ?? []).join(", ")} className="entrada-curta"
                          aria-label={`Opções de ${c.rotulo}, separadas por vírgula`} style={{ display: "block", marginTop: 4 }} />
                      )
                    )}
                  </td>
                  <td>
                    <label className="interruptor">
                      <input form={f} type="checkbox" name="obrigatorio" value="sim" defaultChecked={c.obrigatorio} disabled={c.essencial} aria-label={`${c.rotulo} é obrigatório`} />
                      <span />
                    </label>
                  </td>
                  <td>
                    <label className="interruptor">
                      <input form={f} type="checkbox" name="ativo" value="sim" defaultChecked={c.ativo} disabled={c.essencial} aria-label={`${c.rotulo} em uso`} />
                      <span />
                    </label>
                  </td>
                  <td className="fraco">
                    {c.essencial ? "Todos" : (
                      <details>
                        <summary>{c.nucleos_ids?.length ? c.nucleos_ids.map(nomeNucleo).join(", ") : "Todos os núcleos"}</summary>
                        <div className="checks" style={{ flexDirection: "column", gap: 4, margin: "8px 0 0" }}>
                          {(nucleos ?? []).map((n) => (
                            <label key={n.id}>
                              <input form={f} type="checkbox" name="nucleos" value={n.id} defaultChecked={c.nucleos_ids?.includes(n.id)} /> {n.nome}
                            </label>
                          ))}
                          <span>Nenhum marcado = todos os núcleos.</span>
                        </div>
                      </details>
                    )}
                  </td>
                  <td>
                    <FormAcao id={f} acao={salvarCampo} rotulo="Salvar" classeBotao="botao pequeno">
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
        <h2>Novo campo</h2>
        <FormAcao acao={criarCampo} rotulo="Criar campo" limparAoSalvar>
          <div className="campos">
            <div className="campo l2">
              <label htmlFor="novo_rotulo">Nome do campo</label>
              <input id="novo_rotulo" name="rotulo" placeholder="Ex.: Tamanho do uniforme" />
            </div>
            <div className="campo">
              <label htmlFor="novo_tipo">Tipo</label>
              <select id="novo_tipo" name="tipo" defaultValue="texto">
                {TIPOS_CAMPO.filter((t) => t.criavel).map((t) => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}
              </select>
            </div>
            <div className="campo">
              <label htmlFor="novo_obrig">Obrigatório</label>
              <select id="novo_obrig" name="obrigatorio" defaultValue="nao">
                <option value="nao">Não</option>
                <option value="sim">Sim</option>
              </select>
            </div>
            <div className="campo l4">
              <label htmlFor="novo_opcoes">Opções <span className="opc">(só para múltipla escolha, separadas por vírgula)</span></label>
              <input id="novo_opcoes" name="opcoes" placeholder="Ex.: PP, P, M, G, GG" />
            </div>
          </div>
          <p className="legenda-campos">Vale para <span className="opc fraco">(nenhum marcado = todos os núcleos)</span></p>
          <div className="checks">
            {(nucleos ?? []).map((n) => (
              <label key={n.id}><input type="checkbox" name="nucleos" value={n.id} /> {n.nome}</label>
            ))}
          </div>
        </FormAcao>
      </div>
    </>
  );
}
