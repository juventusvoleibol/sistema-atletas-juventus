import Link from "next/link";
import { Abas } from "@/components/Abas";
import { exigirPapel } from "@/lib/usuario";
import { visualMensalidades } from "@/lib/visual";
import { trocarVisual } from "./actions";

const ABAS = [
  { href: "/mensalidades", rotulo: "Painel", exata: true },
  { href: "/mensalidades/conferir", rotulo: "A conferir" },
  { href: "/mensalidades/baixa-manual", rotulo: "Baixa manual" },
];

export default async function LayoutMensalidades({ children }: { children: React.ReactNode }) {
  await exigirPapel(["admin", "financeiro"]);
  const visual = await visualMensalidades();
  return (
    <>
      <div className="topo">
        <div>
          <h1>Mensalidades</h1>
          <p className="sub">Cobranças de cada mês, pelos boletos do Sicoob e pelas baixas manuais.</p>
        </div>
        <div className="acoes"><Link href="/mensalidades/importar" className="botao">Importar relatório do Sicoob</Link></div>
      </div>
      <Abas abas={ABAS} />
      {/* o visual anterior continua disponível: a escolha fica guardada neste navegador */}
      <form action={trocarVisual} className="troca-visual">
        <input type="hidden" name="visual" value={visual === "novo" ? "antigo" : "novo"} />
        <button className="link">{visual === "novo" ? "Voltar ao visual anterior" : "Usar o visual novo"}</button>
      </form>
      {children}
    </>
  );
}
