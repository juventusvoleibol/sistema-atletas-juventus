import Link from "next/link";
import { Abas } from "@/components/Abas";
import { exigirPapel } from "@/lib/usuario";

const ABAS = [
  { href: "/mensalidades", rotulo: "Painel", exata: true },
  { href: "/mensalidades/conferir", rotulo: "A conferir" },
  { href: "/mensalidades/baixa-manual", rotulo: "Baixa manual" },
];

export default async function LayoutMensalidades({ children }: { children: React.ReactNode }) {
  await exigirPapel(["admin", "financeiro"]);
  return (
    <>
      <div className="topo">
        <div>
          <h1>Mensalidades</h1>
          <p className="sub">Cobranças de cada mês, pelos boletos do banco e pelas baixas manuais.</p>
        </div>
        <div className="acoes"><Link href="/mensalidades/importar" prefetch={false} className="botao">Importar relatório do banco</Link></div>
      </div>
      <Abas abas={ABAS} />
      {children}
    </>
  );
}
