"use client";

import { CampoSenha } from "@/components/CampoSenha";
import { useActionState } from "react";
import { trocarSenhaProvisoria, type EstadoSeg } from "../actions";

export function FormTrocarSenha() {
  const [estado, acao, enviando] = useActionState<EstadoSeg, FormData>(trocarSenhaProvisoria, {});
  return (
    <form action={acao} noValidate>
      {estado.erro && <div className="aviso erro" role="alert">{estado.erro}</div>}
      <div className="campo">
        <label htmlFor="senha">Senha nova</label>
        <CampoSenha id="senha" name="senha" autoComplete="new-password" required autoFocus />
      </div>
      <div className="campo">
        <label htmlFor="confirmacao">Repita a senha nova</label>
        <CampoSenha id="confirmacao" name="confirmacao" autoComplete="new-password" required />
      </div>
      <button className="botao principal" disabled={enviando}>{enviando ? "Salvando…" : "Salvar e entrar"}</button>
    </form>
  );
}
