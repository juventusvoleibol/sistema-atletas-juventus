import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Marca } from "@/components/Marca";
import { SaidaInatividade } from "@/components/SaidaInatividade";
import { usuarioAtual } from "@/lib/usuario";
import { sair } from "../acesso-actions";

/** Tela inicial: página limpa, sem o menu lateral (os blocos levam a cada área). */
export default function LayoutInicio({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="acesso fraco">Carregando…</div>}>
      <Moldura>{children}</Moldura>
    </Suspense>
  );
}

async function Moldura({ children }: { children: React.ReactNode }) {
  const usuario = await usuarioAtual();
  if (usuario.trocarSenha) redirect("/seguranca/trocar-senha");
  if (!usuario.papel) {
    return (
      <div className="acesso">
        <div className="bloco">
          <Marca />
          <h1>Acesso desativado</h1>
          <p>O usuário <b>{usuario.email}</b> não tem um perfil ativo no sistema. Fale com a administração do clube.</p>
          <form action={sair}><button className="botao">Sair</button></form>
        </div>
      </div>
    );
  }
  return (
    <>
      <SaidaInatividade />
      {children}
    </>
  );
}
