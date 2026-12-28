"use client";

import { useState, type InputHTMLAttributes } from "react";

/** Campo de senha com o botão "Mostrar"/"Ocultar" para ver o que está sendo digitado. */
export function CampoSenha(props: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [visivel, setVisivel] = useState(false);
  return (
    <div className="campo-senha">
      <input {...props} type={visivel ? "text" : "password"} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      <button type="button" onClick={() => setVisivel((v) => !v)} aria-controls={props.id}
        aria-label={visivel ? "Ocultar a senha" : "Mostrar a senha"}>
        {visivel ? "Ocultar" : "Mostrar"}
      </button>
    </div>
  );
}
