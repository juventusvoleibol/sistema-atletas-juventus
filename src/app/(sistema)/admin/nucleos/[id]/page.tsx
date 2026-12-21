import Link from "next/link";
import { notFound } from "next/navigation";
import { FormAcao } from "@/components/FormAcao";
import { formatarReal, valorParaCampo } from "@/lib/formato";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";
import { criarTurma, moverTurma, salvarNucleo, salvarPrecos, salvarTurma } from "../../actions";

const NAIPES = [
  { valor: "feminino", rotulo: "Feminina" },
  { valor: "masculino", rotulo: "Masculina" },
  { valor: "misto", rotulo: "Mista" },
];

type Preco = { turma_id: string | null; temporada: number; valor: number | null };

/** Edição de um núcleo: dados, mensalidade por temporada e turmas (com exceções de preço e treinadores). */
export default async function EditarNucleo(props: PageProps<"/admin/nucleos/[id]">) {
  await exigirPapel(["admin"]);
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await criarClienteServidor();
  const [{ data: nucleo }, { data: turmas }, { data: precos }, { data: temporadas }, { data: treinadores }, { data: ligacoes }] =
    await Promise.all([
      supabase.from("nucleos").select("id, sigla, nome, ativo").eq("id", id).maybeSingle(),
      supabase.from("turmas").select("id, nome, naipe, ativo").eq("nucleo_id", id).order("ordem").order("nome"),
      supabase.from("precos").select("turma_id, temporada, valor").eq("nucleo_id", id),
      supabase.from("temporadas").select("ano").order("ano"),
      supabase.from("perfis").select("id, nome").eq("papel", "treinador").eq("ativo", true).order("nome"),
      supabase.from("turma_treinadores").select("turma_id, perfil_id"),
    ]);
  if (!nucleo) notFound();

  const anos = (temporadas ?? []).map((t) => t.ano as number);
  const lista = (precos ?? []) as Preco[];
  const preco = (ano: number, turmaId: string | null) =>
    lista.find((p) => p.temporada === ano && (p.turma_id ?? null) === turmaId);

  return (
    <>
      <Link href="/admin" className="link voltar">Voltar para núcleos e preços</Link>

      <div className="bloco">
        <h2>{nucleo.nome}</h2>
        <FormAcao acao={salvarNucleo} rotulo="Salvar dados do núcleo">
          <input type="hidden" name="id" value={nucleo.id} />
          <div className="campos">
            <div className="campo">
              <label htmlFor="sigla">Sigla</label>
              <input id="sigla" name="sigla" maxLength={10} defaultValue={nucleo.sigla} />
            </div>
            <div className="campo l2">
              <label htmlFor="nome">Nome</label>
              <input id="nome" name="nome" defaultValue={nucleo.nome} />
            </div>
            <div className="campo">
              <label htmlFor="ativo">Situação</label>
              <select id="ativo" name="ativo" defaultValue={nucleo.ativo ? "sim" : "nao"}>
                <option value="sim">Em uso</option>
                <option value="nao">Arquivado</option>
              </select>
            </div>
          </div>
        </FormAcao>
      </div>

      <div className="bloco">
        <h2>Mensalidade por temporada</h2>
        <p className="fraco" style={{ marginTop: -6 }}>
          Vale para todas as turmas do núcleo, menos as que tiverem preço especial (abaixo). Deixe em branco para “a definir”: sem preço, não há cobrança.
        </p>
        <FormAcao acao={salvarPrecos} rotulo="Salvar mensalidades">
          <input type="hidden" name="nucleo_id" value={nucleo.id} />
          <div className="campos">
            {anos.map((ano) => (
              <div className="campo" key={ano}>
                <label htmlFor={`preco_${ano}`}>{ano} (R$)</label>
                <input id={`preco_${ano}`} name={`preco_${ano}`} inputMode="decimal" placeholder="a definir"
                  defaultValue={valorParaCampo(preco(ano, null)?.valor)} />
              </div>
            ))}
          </div>
        </FormAcao>
      </div>

      <div className="bloco">
        <h2>Turmas</h2>
        {(turmas ?? []).length === 0 && <p className="fraco">Nenhuma turma ainda. Crie a primeira abaixo.</p>}
        {(turmas ?? []).map((t, i, todas) => {
          const daTurma = (ligacoes ?? []).filter((l) => l.turma_id === t.id).map((l) => l.perfil_id as string);
          return (
            <div key={t.id} className={`cartao-turma ${t.ativo ? "" : "arquivado"}`}>
              <h3>
                {t.nome}
                {!t.ativo && <span className="selo neutro">arquivada</span>}
                <span className="linha-acoes" style={{ marginLeft: "auto", fontFamily: "var(--corpo)", fontWeight: 400, fontSize: 14 }}>
                  <form action={moverTurma}>
                    <input type="hidden" name="turma_id" value={t.id} />
                    <input type="hidden" name="nucleo_id" value={nucleo.id} />
                    <input type="hidden" name="direcao" value="subir" />
                    <button className="link" disabled={i === 0} aria-label={`Subir ${t.nome}`}>Subir</button>
                  </form>
                  <form action={moverTurma}>
                    <input type="hidden" name="turma_id" value={t.id} />
                    <input type="hidden" name="nucleo_id" value={nucleo.id} />
                    <input type="hidden" name="direcao" value="descer" />
                    <button className="link" disabled={i === todas.length - 1} aria-label={`Descer ${t.nome}`}>Descer</button>
                  </form>
                </span>
              </h3>
              <FormAcao acao={salvarTurma} rotulo="Salvar turma" classeBotao="botao">
                <input type="hidden" name="turma_id" value={t.id} />
                <input type="hidden" name="nucleo_id" value={nucleo.id} />
                <div className="campos">
                  <div className="campo l2">
                    <label htmlFor={`nome_${t.id}`}>Nome da turma</label>
                    <input id={`nome_${t.id}`} name="nome" defaultValue={t.nome} />
                  </div>
                  <div className="campo">
                    <label htmlFor={`naipe_${t.id}`}>Feminina ou masculina</label>
                    <select id={`naipe_${t.id}`} name="naipe" defaultValue={t.naipe}>
                      {NAIPES.map((n) => <option key={n.valor} value={n.valor}>{n.rotulo}</option>)}
                    </select>
                  </div>
                  <div className="campo">
                    <label htmlFor={`ativo_${t.id}`}>Situação</label>
                    <select id={`ativo_${t.id}`} name="ativo" defaultValue={t.ativo ? "sim" : "nao"}>
                      <option value="sim">Em uso</option>
                      <option value="nao">Arquivada</option>
                    </select>
                  </div>
                  {anos.map((ano) => (
                    <div className="campo" key={ano}>
                      <label htmlFor={`preco_${t.id}_${ano}`}>Preço especial {ano} <span className="opc">(opcional)</span></label>
                      <input id={`preco_${t.id}_${ano}`} name={`preco_${ano}`} inputMode="decimal"
                        placeholder={`núcleo: ${formatarReal(preco(ano, null)?.valor ?? null)}`}
                        defaultValue={valorParaCampo(preco(ano, t.id)?.valor)} />
                    </div>
                  ))}
                </div>
                <p className="legenda-campos">Treinadores</p>
                {(treinadores ?? []).length ? (
                  <div className="checks">
                    {(treinadores ?? []).map((p) => (
                      <label key={p.id}>
                        <input type="checkbox" name="treinadores" value={p.id} defaultChecked={daTurma.includes(p.id)} /> {p.nome}
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="fraco">Nenhum usuário com perfil de treinador cadastrado ainda.</p>
                )}
              </FormAcao>
            </div>
          );
        })}
        <p className="fraco" style={{ margin: "4px 0 0" }}>
          Preço especial em branco: a turma paga o valor do núcleo. Turma arquivada some das listas de escolha, mas o histórico continua guardado.
        </p>
      </div>

      <div className="bloco">
        <h2>Nova turma</h2>
        <FormAcao acao={criarTurma} rotulo="Criar turma" limparAoSalvar>
          <input type="hidden" name="nucleo_id" value={nucleo.id} />
          <div className="campos">
            <div className="campo l2">
              <label htmlFor="nova_nome">Nome da turma</label>
              <input id="nova_nome" name="nome" placeholder="Ex.: Mirim C" />
            </div>
            <div className="campo">
              <label htmlFor="nova_naipe">Feminina ou masculina</label>
              <select id="nova_naipe" name="naipe" defaultValue="feminino">
                {NAIPES.map((n) => <option key={n.valor} value={n.valor}>{n.rotulo}</option>)}
              </select>
            </div>
          </div>
        </FormAcao>
      </div>
    </>
  );
}
