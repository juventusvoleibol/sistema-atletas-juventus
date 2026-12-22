import Link from "next/link";
import { competenciaCurta } from "@/lib/competencia";
import { formatarReal } from "@/lib/formato";
import { formatarData } from "@/lib/normalizacao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";

/** A conferir: boletos pagos importados do Sicoob que ainda não foram ligados a atletas. */
export default async function AConferir() {
  await exigirPapel(["admin", "financeiro"]);
  const supabase = await criarClienteServidor();
  const { data: boletos, count } = await supabase.from("boletos")
    .select("id, sacado, nosso_numero, vencimento, data_liquidacao, valor, valor_cobrado, grupo_codigo", { count: "exact" })
    .eq("conciliacao", "a_conferir").order("vencimento").order("sacado").limit(500);

  return (
    <div className="bloco rolagem">
      <h2>Boletos pagos a conferir {count ? `(${count})` : ""}</h2>
      <p className="fraco" style={{ marginTop: -4 }}>
        Boletos pagos dos relatórios importados que ainda não foram ligados a uma atleta e a um mês. A ligação automática
        e a confirmação aqui chegam na próxima etapa (conciliação). Por enquanto, nenhuma mensalidade foi baixada por eles.
      </p>
      <table>
        <thead><tr><th>Sacado</th><th>Nosso número</th><th>Mês (vencimento)</th><th>Pago em</th><th className="n">Valor</th></tr></thead>
        <tbody>
          {boletos?.length ? boletos.map((b) => (
            <tr key={b.id}>
              <td>{b.sacado}</td>
              <td className="fraco">{b.nosso_numero}</td>
              <td>{b.vencimento ? competenciaCurta(b.vencimento) : "—"}</td>
              <td>{formatarData(b.data_liquidacao)}</td>
              <td className="n">{formatarReal(b.valor_cobrado ?? b.valor)}</td>
            </tr>
          )) : <tr><td colSpan={5} className="vazio">Nada a conferir. <Link href="/mensalidades/importar" className="link">Importar relatório do Sicoob</Link></td></tr>}
        </tbody>
      </table>
    </div>
  );
}
