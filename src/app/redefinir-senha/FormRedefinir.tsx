"use client";

import { CampoSenha } from "@/components/CampoSenha";
import { useActionState } from "react";
import { redefinirSenha, type EstadoForm } from "../acesso-actions";

export function FormRedefinir() {
  const [estado, acao, enviando] = useActionState<EstadoForm, FormData>(redefinirSenha, {});
  return (
    <form action={acao} noValidate>
      {estado.erro && <div className="aviso erro" role="alert">{estado.erro}</div>}
      <p className="fraco" style={{ marginTop: 0 }}>Pelo menos 8 caracteres, com letras e números.</p>
      <div className="campo">
        <label htmlFor="senha">Nova senha</label>
        <CampoSenha id="senha" name="senha" autoComplete="new-password" required autoFocus />
      </div>
      <div className="campo">
        <label htmlFor="confirmacao">Repita a nova senha</label>
        <CampoSenha id="confirmacao" name="confirmacao" autoComplete="new-password" required />
      </div>
      <button className="botao principal" disabled={enviando}>{enviando ? "Salvando…" : "Salvar nova senha"}</button>
    </form>
  );
}
