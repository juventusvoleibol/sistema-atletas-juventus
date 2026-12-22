"use client";

import { useActionState, useEffect, useRef, startTransition } from "react";
import { ESTADO_INICIAL, type EstadoAcao } from "@/lib/estado-acao";
import { useConfirmacao } from "./Confirmacao";

type Props = {
  acao: (estado: EstadoAcao, dados: FormData) => Promise<EstadoAcao>;
  children?: React.ReactNode;
  rotulo: string;
  rotuloEnviando?: string;
  /** Pergunta antes de enviar (ex.: exclusões) */
  confirmar?: string;
  /** Limpa os campos depois de salvar com sucesso (formulários de "novo") */
  limparAoSalvar?: boolean;
  classeBotao?: string;
  className?: string;
  /** id do formulário: campos fora dele (ex.: em outras células da tabela) se ligam com form="id" */
  id?: string;
};

/**
 * Formulário que chama uma ação no servidor e mostra a resposta (erro ou sucesso) logo acima do botão.
 * Em caso de erro, o que foi digitado continua nos campos.
 */
export function FormAcao({
  acao,
  children,
  rotulo,
  rotuloEnviando = "Salvando…",
  confirmar,
  limparAoSalvar,
  classeBotao = "botao principal",
  className,
  id,
}: Props) {
  const [estado, executar, enviando] = useActionState(acao, ESTADO_INICIAL);
  const form = useRef<HTMLFormElement>(null);
  const [janela, perguntar] = useConfirmacao();

  useEffect(() => {
    if (limparAoSalvar && estado.ok) form.current?.reset();
  }, [estado, limparAoSalvar]);

  return (
    <form
      ref={form}
      id={id}
      className={className}
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const dados = new FormData(e.currentTarget);
        if (confirmar && !(await perguntar({ titulo: rotulo, mensagem: confirmar, confirmar: rotulo, perigo: true }))) return;
        startTransition(() => executar(dados));
      }}
    >
      {janela}
      {children}
      <div className="acoes-form">
        <button className={classeBotao} disabled={enviando}>{enviando ? rotuloEnviando : rotulo}</button>
        {estado.erro && <span className="msg erro" role="alert">{estado.erro}</span>}
        {estado.ok && !enviando && <span className="msg ok" role="status">{estado.ok}</span>}
      </div>
    </form>
  );
}
