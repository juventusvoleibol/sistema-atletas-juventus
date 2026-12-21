import Link from "next/link";
import { PendenciaEditavel, type CampoPendencia } from "@/components/PendenciaEditavel";
import { campoValeParaNucleo, type CampoDefinicao } from "@/lib/campos";
import { colunasComProblema, DESTINOS_RESPONSAVEIS, sugerirDestino } from "@/lib/importacao";
import { ordenarTurmas } from "@/lib/ordem";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";
import { corrigirPendencia, resolverPendencia } from "../actions";

/** Linhas das planilhas que não foram importadas: corrigir aqui mesmo e importar. */
export default async function Pendencias(props: PageProps<"/importar/pendencias">) {
  await exigirPapel(["admin"]);
  const busca = await props.searchParams;
  const supabase = await criarClienteServidor();
  const [{ data: pendencias }, { data: campos }, { data: mapeamentos }, { data: turmas }] = await Promise.all([
    supabase.from("importacao_pendencias")
      .select("id, linha, dados, problema, importacoes_forms(nucleo_id, arquivo_nome, criado_em, nucleos(nome))")
      .eq("resolvido", false).order("linha"),
    supabase.from("campos_definicao").select("*").eq("ativo", true).order("ordem"),
    supabase.from("mapeamentos_forms").select("nucleo_id, pergunta_normalizada, destino"),
    supabase.from("turmas").select("nome, nucleo_id").eq("ativo", true),
  ]);
  const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short" });
  const todosCampos = (campos ?? []) as CampoDefinicao[];
  const rotuloResp = Object.fromEntries(DESTINOS_RESPONSAVEIS.map((d) => {
    const r = d.rotulo.replace(/^(Pai|Mãe): /, "");
    return [d.valor, r[0].toUpperCase() + r.slice(1)];
  }));

  return (
    <>
      <Link href="/importar" className="link voltar">Voltar para a importação</Link>
      <div className="topo">
        <div>
          <h1>Linhas com problema</h1>
          <p className="sub">Respostas que não entraram na importação. Corrija o que está marcado e clique em “Corrigir e importar”.</p>
        </div>
      </div>
      {busca.corrigida && (
        <div className="aviso" role="status">
          {String(busca.corrigida)} {busca.acao === "atualizar" ? "atualizada" : "importada"} com sucesso.
        </div>
      )}
      {!pendencias?.length && <div className="bloco"><p className="vazio" style={{ margin: 0 }}>Nenhuma linha com problema.</p></div>}

      {(pendencias ?? []).map((p) => {
        const imp = p.importacoes_forms as unknown as { nucleo_id: string; arquivo_nome: string; criado_em: string; nucleos: { nome: string } | null };
        const dados = (p.dados ?? {}) as Record<string, string>;
        const perguntas = Object.keys(dados).filter((k) => k !== "__nome");
        const doNucleo = todosCampos.filter((c) => campoValeParaNucleo(c, imp.nucleo_id));
        const salvos = Object.fromEntries((mapeamentos ?? []).filter((m) => m.nucleo_id === imp.nucleo_id).map((m) => [m.pergunta_normalizada, m.destino]));
        const destinos = perguntas.map((q) => sugerirDestino(q, doNucleo, salvos));
        const ordemCampo = (d: string) => doNucleo.findIndex((c) => `campo:${c.chave}` === d);

        const lista: (CampoPendencia & { ordem: number })[] = perguntas.map((q, i) => {
          const d = destinos[i];
          const campo = d.startsWith("campo:") ? doNucleo.find((c) => `campo:${c.chave}` === d) : null;
          const grupo: CampoPendencia["grupo"] = d.startsWith("pai.") ? "Pai" : d.startsWith("mae.") ? "Mãe" : d === "financeiro" ? "Responsável financeiro"
            : campo ? "Atleta" : "Outras respostas";
          return {
            indice: i, pergunta: q, valor: dados[q] ?? "", grupo, turma: d === "campo:turma",
            rotulo: campo ? (d === "campo:turma" ? "Turma" : campo.rotulo) : d === "financeiro" ? "Quem paga (como respondido)" : rotuloResp[d] ?? q.replace(/[:?]\s*$/, ""),
            ordem: campo ? ordemCampo(d) : 100 + ["nome", "cpf", "celular", "email"].indexOf(d.split(".")[1] ?? ""),
          };
        }).sort((a, b) => a.ordem - b.ordem);

        return (
          <PendenciaEditavel
            key={`${p.id}-${p.problema}`}
            id={p.id}
            nome={dados.__nome ?? "(sem nome)"}
            origem={`Linha ${p.linha} · ${imp.nucleos?.nome ?? ""} · ${imp.arquivo_nome} · ${dia.format(new Date(imp.criado_em))}`}
            problema={p.problema}
            campos={lista}
            destacados={colunasComProblema([p.problema], destinos)}
            turmas={ordenarTurmas((turmas ?? []).filter((t) => t.nucleo_id === imp.nucleo_id)).map((t) => t.nome)}
            corrigir={corrigirPendencia}
            descartar={resolverPendencia}
          />
        );
      })}
    </>
  );
}
