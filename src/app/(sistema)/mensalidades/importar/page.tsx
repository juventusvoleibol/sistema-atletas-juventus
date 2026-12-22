import { ImportarRelatorio } from "@/components/ImportarRelatorio";
import { formatarData } from "@/lib/normalizacao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";

const dataHora = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(iso));

/** Importar o relatório "Títulos por Período – Liquidação e baixa" do Sicoobnet. */
export default async function PaginaImportarRelatorio() {
  await exigirPapel(["admin", "financeiro"]);
  const supabase = await criarClienteServidor();
  const { data: relatorios } = await supabase.from("relatorios_banco")
    .select("id, arquivo_nome, formato, periodo_ini, periodo_fim, criado_em, resumo, perfis(nome)")
    .order("criado_em", { ascending: false }).limit(30);

  return (
    <>
      <ImportarRelatorio />
      <div className="bloco rolagem">
        <h2>Relatórios importados</h2>
        <table>
          <thead><tr><th>Importado em</th><th>Arquivo</th><th>Período</th><th className="n">Boletos novos</th><th className="n">Pagos</th><th className="ocultar-movel">Por</th></tr></thead>
          <tbody>
            {relatorios?.length ? relatorios.map((r) => {
              const resumo = r.resumo as { novos?: number; por_classificacao?: Record<string, { quantidade: number }> };
              return (
                <tr key={r.id}>
                  <td>{dataHora(r.criado_em)}</td>
                  <td>{r.arquivo_nome} <span className="fraco">({r.formato === "pdf" ? "PDF" : "planilha"})</span></td>
                  <td className="fraco">{r.periodo_ini ? `${formatarData(r.periodo_ini)} a ${formatarData(r.periodo_fim!)}` : "—"}</td>
                  <td className="n">{resumo.novos ?? "—"}</td>
                  <td className="n">{resumo.por_classificacao?.pago?.quantidade ?? 0}</td>
                  <td className="ocultar-movel fraco">{(r.perfis as unknown as { nome: string } | null)?.nome ?? "—"}</td>
                </tr>
              );
            }) : <tr><td colSpan={6} className="vazio">Nenhum relatório importado ainda.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
