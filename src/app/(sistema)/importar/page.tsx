import Link from "next/link";
import { ImportarFluxo } from "@/components/ImportarFluxo";
import type { CampoDefinicao } from "@/lib/campos";
import { anoAtual } from "@/lib/formato";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";

/** Importação das planilhas de respostas do Google Forms (matrícula de cada ano). */
export default async function Importar() {
  await exigirPapel(["admin"]);
  const supabase = await criarClienteServidor();
  const [{ data: nucleos }, { data: temporadas }, { data: campos }, { data: importacoes }, { count: pendentes }, { data: perfis }] = await Promise.all([
    supabase.from("nucleos").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("temporadas").select("ano").gte("ano", anoAtual()).order("ano"),
    supabase.from("campos_definicao").select("*").eq("ativo", true).order("ordem"),
    supabase.from("importacoes_forms").select("id, criado_em, arquivo_nome, resumo, criado_por, nucleos(nome)").order("criado_em", { ascending: false }).limit(20),
    supabase.from("importacao_pendencias").select("id", { count: "exact", head: true }).eq("resolvido", false),
    supabase.from("perfis").select("id, nome"),
  ]);
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

  return (
    <>
      <div className="topo">
        <div>
          <h1>Importar formulários</h1>
          <p className="sub">Envie a planilha de respostas do Google Forms de um núcleo. Atletas que já existem (mesmo CPF) são atualizadas; as novas são criadas.</p>
        </div>
        {(pendentes ?? 0) > 0 && (
          <div className="acoes"><Link href="/importar/pendencias" className="botao">Linhas com problema ({pendentes})</Link></div>
        )}
      </div>

      <ImportarFluxo
        nucleos={(nucleos ?? []) as { id: string; nome: string }[]}
        temporadas={(temporadas ?? []).map((t) => t.ano as number)}
        campos={(campos ?? []) as CampoDefinicao[]}
      />

      {(importacoes ?? []).length > 0 && (
        <div className="bloco rolagem">
          <h2>Importações anteriores</h2>
          <table>
            <thead><tr><th>Quando</th><th>Núcleo</th><th className="ocultar-movel">Arquivo</th><th className="n">Criadas</th><th className="n">Atualizadas</th><th className="n">Com problema</th><th className="ocultar-movel">Quem</th></tr></thead>
            <tbody>
              {(importacoes ?? []).map((i) => {
                const r = (i.resumo ?? {}) as { criadas?: number; atualizadas?: number; problemas?: number };
                return (
                  <tr key={i.id}>
                    <td className="fraco">{hora.format(new Date(i.criado_em))}</td>
                    <td>{(i.nucleos as unknown as { nome: string } | null)?.nome}</td>
                    <td className="ocultar-movel fraco">{i.arquivo_nome}</td>
                    <td className="n">{r.criadas ?? 0}</td>
                    <td className="n">{r.atualizadas ?? 0}</td>
                    <td className="n">{r.problemas ?? 0}</td>
                    <td className="ocultar-movel fraco">{perfis?.find((p) => p.id === i.criado_por)?.nome ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
