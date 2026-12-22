"use client";

import Link from "next/link";
import { useActionState } from "react";
import { pedirNovaSenha, type EstadoForm } from "../acesso-actions";

export function FormRecuperar() {
  const [estado, acao, enviando] = useActionState<EstadoForm, FormData>(pedirNovaSenha, {});
  return (
    <form action={acao} noValidate>
      {estado.erro && <div className="aviso erro" role="alert">{estado.erro}</div>}
      {estado.ok && <div className="aviso" role="status">{estado.ok}</div>}
      <p className="fraco" style={{ marginTop: 0 }}>Informe o seu usuário (nome.sobrenome) ou o e-mail cadastrado. O link para criar uma nova senha vai para o seu e-mail.</p>
      <div className="campo">
        <label htmlFor="email">Usuário ou e-mail</label>
        <input id="email" name="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required autoFocus defaultValue={estado.email} />
      </div>
      <button className="botao principal" disabled={enviando}>{enviando ? "Enviando…" : "Enviar link"}</button>
      <p className="rodape"><Link href="/login" className="link">Voltar para o login</Link></p>
    </form>
  );
}
