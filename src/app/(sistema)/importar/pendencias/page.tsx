import Link from "next/link";
import { FormAcao } from "@/components/FormAcao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";
import { resolverPendencia } from "../actions";

/** Linhas das planilhas que não foram importadas, com o motivo, para corrigir. */
export default async function Pendencias() {
  await exigirPapel(["admin"]);
  const supabase = await criarClienteServidor();
  const { data: pendencias } = await supabase
    .from("importacao_pendencias")
    .select("id, linha, dados, problema, importacoes_forms(arquivo_nome, criado_em, nucleos(nome))")
    .eq("resolvido", false)
    .order("linha");
  const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short" });

  return (
    <>
      <Link href="/importar" className="link voltar">Voltar para a importação</Link>
      <div className="topo">
        <div>
          <h1>Linhas com problema</h1>
          <p className="sub">
            Estas respostas não foram importadas. Corrija na planilha e importe de novo (o que já entrou não duplica),
            ou cadastre a atleta à mão. Depois, marque como resolvida.
          </p>
        </div>
      </div>
      {!pendencias?.length && <div className="bloco"><p className="vazio" style={{ margin: 0 }}>Nenhuma linha com problema.</p></div>}
      {(pendencias ?? []).map((p) => {
        const imp = p.importacoes_forms as unknown as { arquivo_nome: string; criado_em: string; nucleos: { nome: string } | null } | null;
        const dados = (p.dados ?? {}) as Record<string, string>;
        return (
          <div className="bloco" key={p.id}>
            <h3>{dados.__nome ?? "(sem nome)"} <span className="fraco" style={{ fontFamily: "var(--corpo)", fontWeight: 400, fontSize: 14 }}>
              linha {p.linha} · {imp?.nucleos?.nome} · {imp?.arquivo_nome} · {imp ? dia.format(new Date(imp.criado_em)) : ""}
            </span></h3>
            <div className="aviso erro" style={{ marginBottom: 12 }}>{p.problema}</div>
            <details>
              <summary>Respostas desta linha</summary>
              <dl className="respostas">
                {Object.entries(dados).filter(([k]) => k !== "__nome").map(([k, v]) => (
                  <div key={k}><dt>{k}</dt><dd>{v || "—"}</dd></div>
                ))}
              </dl>
            </details>
            <div style={{ marginTop: 12 }}>
              <FormAcao acao={resolverPendencia} rotulo="Marcar como resolvida" classeBotao="botao pequeno">
                <input type="hidden" name="id" value={p.id} />
              </FormAcao>
            </div>
          </div>
        );
      })}
    </>
  );
}
