import { Suspense } from "react";
import { Marca } from "@/components/Marca";
import { AvisoDaUrl } from "@/components/AvisoDaUrl";
import { MenuLateral } from "@/components/MenuLateral";
import { menuDoPapel, NOMES_PAPEIS } from "@/lib/perfis";
import { redirect } from "next/navigation";
import { SaidaInatividade } from "@/components/SaidaInatividade";
import { usuarioAtual } from "@/lib/usuario";
import { sair } from "../acesso-actions";

/** Moldura de todas as telas internas: menu lateral conforme o perfil + área principal. */
export default function LayoutSistema({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="acesso fraco">Carregando…</div>}>
      <Moldura>{children}</Moldura>
    </Suspense>
  );
}

async function Moldura({ children }: { children: React.ReactNode }) {
  const usuario = await usuarioAtual();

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

  // Recebeu senha provisória? Precisa criar a própria antes de usar o sistema.
  if (usuario.trocarSenha) redirect("/seguranca/trocar-senha");

  return (
    <div className="app">
      <SaidaInatividade />
      <aside className="lateral">
        <Marca />
        <MenuLateral itens={menuDoPapel(usuario.papel)} />
        <form action={sair} className="sair-movel"><button className="link">Sair</button></form>
        <div className="usuario">
          <strong>{usuario.nome}</strong>
          {NOMES_PAPEIS[usuario.papel]}
          <form action={sair}><button className="link">Sair</button></form>
        </div>
      </aside>
      <main>
        <AvisoDaUrl />
        {children}
      </main>
    </div>
  );
}
