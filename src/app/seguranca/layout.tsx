import { Suspense } from "react";
import { Marca } from "@/components/Marca";
import { sair } from "../acesso-actions";

/** Passo de segurança depois da senha: troca da senha provisória. */
export default function LayoutSeguranca({ children }: { children: React.ReactNode }) {
  return (
    <div className="acesso">
      <div className="bloco seguranca">
        <Marca />
        <Suspense fallback={<p className="fraco">Carregando…</p>}>{children}</Suspense>
        <form action={sair} className="rodape"><button className="link">Sair</button></form>
      </div>
    </div>
  );
}
