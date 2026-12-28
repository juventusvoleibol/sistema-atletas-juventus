import { FormAcao } from "@/components/FormAcao";
import { FUNCOES_COMISSAO } from "@/lib/comissao";
import { formatarCpf, formatarData } from "@/lib/normalizacao";
import { ordenarTurmas } from "@/lib/ordem";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";
import { salvarMembroComissao } from "../actions";
import { formatarCodigo } from "@/lib/codigo";


type Membro = {
  id: string; codigo: number; nome: string; funcao: string; celular: string | null; cpf: string | null; data_nascimento: string | null;
  email: string | null; perfil_id: string | null; ativo: boolean;
};
type Turma = { id: string; nome: string; nucleo_id: string };

/** Administração → Comissão técnica: treinadores, auxiliares e preparador físico, com as turmas de cada um. */
export default async function ComissaoTecnica() {
  await exigirPapel(["admin"]);
  const supabase = await criarClienteServidor();
  const [{ data: membros }, { data: ligacoes }, { data: nucleos }, { data: turmas }, { data: logins }] = await Promise.all([
    supabase.from("comissao_tecnica").select("id, codigo, nome, funcao, celular, cpf, data_nascimento, email, perfil_id, ativo").order("ativo", { ascending: false }).order("nome"),
    supabase.from("turma_comissao").select("turma_id, membro_id"),
    supabase.from("nucleos").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("turmas").select("id, nome, nucleo_id").eq("ativo", true),
    supabase.from("perfis").select("id, nome, papel").eq("ativo", true).order("nome"),
  ]);
  const lista = (membros ?? []) as Membro[];
  const turmasDe = (id: string) => (ligacoes ?? []).filter((l) => l.membro_id === id).map((l) => l.turma_id as string);
  const nomeTurma = new Map((turmas ?? []).map((t) => [t.id as string, `${t.nome} (${(nucleos ?? []).find((n) => n.id === t.nucleo_id)?.nome ?? ""})`]));

  const formulario = (m: Membro | null) => (
    <FormAcao acao={salvarMembroComissao} rotulo={m ? "Salvar" : "Cadastrar"} limparAoSalvar={!m} classeBotao="botao principal">
      {m && <input type="hidden" name="id" value={m.id} />}
      <div className="grade-3">
        <label className="campo"><span>Nome completo</span><input name="nome" defaultValue={m?.nome ?? ""} required /></label>
        <label className="campo">
          <span>Função</span>
          <select name="funcao" defaultValue={m?.funcao ?? "treinador"}>
            {Object.entries(FUNCOES_COMISSAO).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
          </select>
        </label>
        <label className="campo"><span>Celular</span><input name="celular" defaultValue={m?.celular ?? ""} inputMode="tel" placeholder="(51) 99999-9999" /></label>
        <label className="campo"><span>CPF</span><input name="cpf" defaultValue={m?.cpf ? formatarCpf(m.cpf) : ""} inputMode="numeric" /></label>
        <label className="campo"><span>Data de nascimento</span><input name="data_nascimento" defaultValue={m?.data_nascimento ? formatarData(m.data_nascimento) : ""} placeholder="dd/mm/aaaa" /></label>
        <label className="campo"><span>E-mail</span><input name="email" type="email" defaultValue={m?.email ?? ""} /></label>
        <label className="campo">
          <span>Login no sistema (opcional)</span>
          <select name="perfil_id" defaultValue={m?.perfil_id ?? ""}>
            <option value="">Sem login</option>
            {(logins ?? []).filter((p) => p.id === m?.perfil_id || !lista.some((x) => x.perfil_id === p.id)).map((p) => (
              <option key={p.id} value={p.id}>{p.nome} ({p.papel})</option>
            ))}
          </select>
        </label>
        {m && (
          <label className="campo">
            <span>Situação</span>
            <select name="ativo" defaultValue={m.ativo ? "sim" : "nao"}>
              <option value="sim">Em atividade</option>
              <option value="nao">Arquivada (não aparece nas turmas nem nas listas)</option>
            </select>
          </label>
        )}
      </div>
      <p className="legenda-campos">Turmas</p>
      {(nucleos ?? []).map((n) => {
        const ts = ordenarTurmas(((turmas ?? []) as Turma[]).filter((t) => t.nucleo_id === n.id));
        if (!ts.length) return null;
        return (
          <div key={n.id} className="turmas-nucleo">
            <span className="fraco">{n.nome}</span>
            <div className="checks">
              {ts.map((t) => (
                <label key={t.id}><input type="checkbox" name="turmas" value={t.id} defaultChecked={m ? turmasDe(m.id).includes(t.id) : false} /> {t.nome}</label>
              ))}
            </div>
          </div>
        );
      })}
    </FormAcao>
  );

  return (
    <>
      <div className="bloco">
        <details>
          <summary><h2 style={{ display: "inline" }}>Cadastrar pessoa na comissão técnica</h2></summary>
          <div style={{ marginTop: 14 }}>{formulario(null)}</div>
        </details>
      </div>

      <div className="bloco rolagem">
        <h2>Comissão técnica ({lista.filter((m) => m.ativo).length})</h2>
        {lista.length ? lista.map((m) => (
          <details key={m.id} className={`membro ${m.ativo ? "" : "arquivado"}`}>
            <summary>
              <span className="membro-nome"><span className="fraco">{formatarCodigo(m.codigo)}</span> {m.nome}</span>
              <span className="fraco"> · {FUNCOES_COMISSAO[m.funcao] ?? m.funcao}{!m.ativo && " · arquivada"}{m.perfil_id && " · tem login"}</span>
              <div className="fraco membro-turmas">{turmasDe(m.id).map((t) => nomeTurma.get(t)).filter(Boolean).join(", ") || "sem turma"}</div>
            </summary>
            <div style={{ marginTop: 12 }}>{formulario(m)}</div>
          </details>
        )) : <p className="vazio" style={{ margin: 0 }}>Ninguém cadastrado ainda.</p>}
      </div>
    </>
  );
}
