"use client";

import { CampoSenha } from "@/components/CampoSenha";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState } from "react";
import { entrar, type EstadoForm } from "../acesso-actions";

export function FormLogin() {
  const [estado, acao, enviando] = useActionState<EstadoForm, FormData>(entrar, {});
  const busca = useSearchParams();
  const linkInvalido = busca.get("erro") === "link";
  const inatividade = busca.get("motivo") === "inatividade";
  return (
    <form action={acao} noValidate>
      {estado.erro && <div className="aviso erro" role="alert">{estado.erro}</div>}
      {!estado.erro && linkInvalido && (
        <div className="aviso erro" role="alert">O link de recuperação expirou ou já foi usado. Peça um novo em “Esqueci minha senha”.</div>
      )}
      {!estado.erro && inatividade && (
        <div className="aviso" role="status">Você saiu automaticamente depois de 8 horas sem usar o sistema. Entre de novo.</div>
      )}
      <div className="campo">
        <label htmlFor="login">Usuário</label>
        <input id="login" name="login" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          required autoFocus placeholder="nome.sobrenome" defaultValue={estado.email} />
      </div>
      <div className="campo">
        <label htmlFor="senha">Senha</label>
        <CampoSenha id="senha" name="senha" autoComplete="current-password" required />
      </div>
      <button className="botao principal" disabled={enviando}>{enviando ? "Entrando…" : "Entrar"}</button>
      <p className="rodape"><Link href="/recuperar-senha" className="link">Esqueci minha senha</Link></p>
    </form>
  );
}
