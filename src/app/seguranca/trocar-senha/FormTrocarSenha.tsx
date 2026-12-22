"use client";

import { useActionState } from "react";
import { trocarSenhaProvisoria, type EstadoSeg } from "../actions";

export function FormTrocarSenha() {
  const [estado, acao, enviando] = useActionState<EstadoSeg, FormData>(trocarSenhaProvisoria, {});
  return (
    <form action={acao} noValidate>
      {estado.erro && <div className="aviso erro" role="alert">{estado.erro}</div>}
      <div className="campo">
        <label htmlFor="senha">Senha nova</label>
        <input id="senha" name="senha" type="password" autoComplete="new-password" required autoFocus />
      </div>
      <div className="campo">
        <label htmlFor="confirmacao">Repita a senha nova</label>
        <input id="confirmacao" name="confirmacao" type="password" autoComplete="new-password" required />
      </div>
      <button className="botao principal" disabled={enviando}>{enviando ? "Salvando…" : "Salvar e entrar"}</button>
    </form>
  );
}
