"use client";

import { useCallback, useRef, useState } from "react";

export type PedidoConfirmacao = {
  titulo: string;
  mensagem: React.ReactNode;
  confirmar?: string;
  cancelar?: string;
  perigo?: boolean;
};

/**
 * Janela de confirmação na própria tela, no visual do sistema (no lugar do aviso do navegador).
 * Uso: const [janela, perguntar] = useConfirmacao(); ... if (await perguntar({...})) { ... }
 */
export function useConfirmacao(): [React.ReactNode, (p: PedidoConfirmacao) => Promise<boolean>] {
  const dialogo = useRef<HTMLDialogElement>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const [pedido, setPedido] = useState<PedidoConfirmacao | null>(null);

  const perguntar = useCallback((p: PedidoConfirmacao) => {
    setPedido(p);
    // abre depois de renderizar o conteúdo
    requestAnimationFrame(() => dialogo.current?.showModal());
    return new Promise<boolean>((resolve) => { resolver.current = resolve; });
  }, []);

  function responder(ok: boolean) {
    dialogo.current?.close();
    resolver.current?.(ok);
    resolver.current = null;
  }

  const janela = (
    <dialog
      ref={dialogo}
      className={`confirmacao ${pedido?.perigo ? "perigo" : ""}`}
      aria-labelledby="confirmacao-titulo"
      onCancel={(e) => { e.preventDefault(); responder(false); }}
      onClick={(e) => { if (e.target === dialogo.current) responder(false); }}
    >
      {pedido && (
        <div className="confirmacao-corpo">
          <div className="confirmacao-conteudo">
            <h2 id="confirmacao-titulo">{pedido.titulo}</h2>
            <div className="confirmacao-mensagem">{pedido.mensagem}</div>
            <div className="confirmacao-botoes">
              <button type="button" className="botao discreto" onClick={() => responder(false)} autoFocus>
                {pedido.cancelar ?? "Cancelar"}
              </button>
              <button type="button" className={`botao ${pedido.perigo ? "perigo" : "principal"}`} onClick={() => responder(true)}>
                {pedido.confirmar ?? "Confirmar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );

  return [janela, perguntar];
}
