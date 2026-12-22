import { AcaoComMotivo } from "@/components/AcaoComMotivo";
import { FormAcao } from "@/components/FormAcao";
import { NOMES_PAPEIS, type Papel } from "@/lib/perfis";
import { clienteAdmin, SEM_CHAVE_SECRETA } from "@/lib/supabase/admin";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";
import { alterarUsuario, ativarOuDesativar, criarUsuario, novaSenhaProvisoria } from "./actions";

type Perfil = { id: string; nome: string; usuario: string; papel: Papel; ativo: boolean; trocar_senha: boolean };

const dataHora = (iso: string | null | undefined) =>
  iso ? new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(iso)) : "nunca entrou";

/** Administração → Usuários: logins do sistema (criar, perfil, desativar, senha provisória). */
export default async function Usuarios() {
  const eu = await exigirPapel(["admin"]);
  const admin = clienteAdmin();
  if (!admin) return <div className="aviso erro" role="alert">{SEM_CHAVE_SECRETA}</div>;

  const supabase = await criarClienteServidor();
  const [{ data: perfis }, { data: lista }, { data: comissao }] = await Promise.all([
    supabase.from("perfis").select("id, nome, usuario, papel, ativo, trocar_senha").order("ativo", { ascending: false }).order("nome"),
    admin.auth.admin.listUsers({ perPage: 1000 }),
    supabase.from("comissao_tecnica").select("id, nome").is("perfil_id", null).eq("ativo", true).order("nome"),
  ]);
  const contas = new Map((lista?.users ?? []).map((u) => [u.id, u]));
  const linhas = (perfis ?? []) as Perfil[];


  return (
    <>
      <div className="bloco">
        <details>
          <summary><h2 style={{ display: "inline" }}>Criar usuário</h2></summary>
          <p className="fraco" style={{ margin: "10px 0" }}>
            O sistema gera uma <b>senha provisória</b> para você passar à pessoa. No primeiro acesso ela cria a própria senha.
          </p>
          <FormAcao acao={criarUsuario} rotulo="Criar usuário" limparAoSalvar>
            <div className="grade-3">
              <label className="campo"><span>Nome completo</span><input name="nome" required /></label>
              <label className="campo"><span>Usuário para entrar</span><input name="usuario" placeholder="em branco: nome.sobrenome automático" autoCapitalize="none" spellCheck={false} /></label>
              <label className="campo"><span>E-mail (para recuperar a senha)</span><input name="email" type="email" required /></label>
              <label className="campo">
                <span>Perfil</span>
                <select name="papel" defaultValue="treinador">
                  {(Object.keys(NOMES_PAPEIS) as Papel[]).map((p) => <option key={p} value={p}>{NOMES_PAPEIS[p]}</option>)}
                </select>
              </label>
              {!!comissao?.length && (
                <label className="campo">
                  <span>É da comissão técnica? (opcional)</span>
                  <select name="membro_id" defaultValue="">
                    <option value="">Não ligar</option>
                    {comissao.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                  </select>
                </label>
              )}
            </div>
          </FormAcao>
        </details>
      </div>

      <div className="bloco rolagem">
        <h2>Usuários ({linhas.filter((l) => l.ativo).length} ativos)</h2>
        <ul className="lista-usuarios">
          {linhas.map((u) => {
            const conta = contas.get(u.id);
            return (
              <li key={u.id} className={u.ativo ? "" : "inativo"}>
                <details>
                  <summary>
                    <div className="usu-quem">
                      <span className="usu-nome">{u.nome}{u.id === eu.id && <span className="fraco"> (você)</span>}</span>
                      <span className="fraco"><b className="usu-login">{u.usuario}</b> · {conta?.email ?? "—"}</span>
                    </div>
                    <span className="selo neutro">{NOMES_PAPEIS[u.papel]}</span>
                    <span className="usu-selos">
                      {!u.ativo && <span className="selo atraso">desativado</span>}
                      {u.ativo && u.trocar_senha && <span className="selo conferir">senha provisória</span>}
                    </span>
                    <span className="fraco usu-acesso">Último acesso: {dataHora(conta?.last_sign_in_at)}</span>
                  </summary>
                  <div className="usu-detalhe">
                    <FormAcao acao={alterarUsuario} rotulo="Salvar" classeBotao="botao pequeno">
                      <input type="hidden" name="id" value={u.id} />
                      <div className="grade-3">
                        <label className="campo"><span>Nome</span><input name="nome" defaultValue={u.nome} /></label>
                        <label className="campo"><span>Usuário</span><input name="usuario" defaultValue={u.usuario} autoCapitalize="none" spellCheck={false} /></label>
                        <label className="campo">
                          <span>Perfil</span>
                          <select name="papel" defaultValue={u.papel}>
                            {(Object.keys(NOMES_PAPEIS) as Papel[]).map((p) => <option key={p} value={p}>{NOMES_PAPEIS[p]}</option>)}
                          </select>
                        </label>
                      </div>
                    </FormAcao>
                    <div className="usu-acoes">
                      <FormAcao acao={novaSenhaProvisoria} rotulo="Gerar nova senha provisória" classeBotao="botao discreto pequeno"
                        confirmar={`${u.nome} vai precisar entrar com a nova senha provisória e criar uma senha própria.`}>
                        <input type="hidden" name="id" value={u.id} />
                        <input type="hidden" name="email" value={conta?.email ?? ""} />
                      </FormAcao>
                      {u.id !== eu.id && (u.ativo ? (
                        <AcaoComMotivo acao={ativarOuDesativar} rotulo="Desativar acesso" titulo={`Desativar o acesso de ${u.nome}`} perigo
                          explicacao="A pessoa não consegue mais entrar e as sessões abertas dela deixam de valer. O histórico fica guardado e dá para reativar depois."
                          exemplo="Ex.: saiu do clube" ocultos={{ id: u.id, ativar: "nao" }} />
                      ) : (
                        <FormAcao acao={ativarOuDesativar} rotulo="Reativar acesso" classeBotao="botao discreto pequeno">
                          <input type="hidden" name="id" value={u.id} />
                          <input type="hidden" name="ativar" value="sim" />
                        </FormAcao>
                      ))}
                    </div>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
