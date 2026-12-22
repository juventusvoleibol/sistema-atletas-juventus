"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";

/**
 * Botão que abre uma janela do próprio sistema com um formulário dentro.
 * A janela fecha sozinha quando a ação termina e a página volta com o aviso de sucesso.
 */
export function JanelaAcao({
  rotulo, titulo, classeBotao = "botao pequeno", perigo, largo, children,
}: {
  rotulo: string; titulo: string; classeBotao?: string; perigo?: boolean; largo?: boolean; children: React.ReactNode;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  // o formulário só é montado quando a pessoa abre (listas longas ficam leves)
  const [montada, setMontada] = useState(false);
  const aviso = useSearchParams().get("aviso");
  useEffect(() => { dialogo.current?.close(); }, [aviso]);
  useEffect(() => { if (montada && !dialogo.current?.open) dialogo.current?.showModal(); }, [montada]);

  return (
    <>
      <button type="button" className={classeBotao} onClick={() => (montada ? dialogo.current?.showModal() : setMontada(true))}>{rotulo}</button>
      {montada && <dialog
        ref={dialogo}
        className={`confirmacao ${perigo ? "perigo" : ""} ${largo ? "largo" : ""}`}
        aria-label={titulo}
        onClick={(e) => { if (e.target === dialogo.current) dialogo.current?.close(); }}
      >
        <div className="confirmacao-corpo">
          <div className="confirmacao-conteudo">
            <div className="janela-topo">
              <h2>{titulo}</h2>
              <button type="button" className="botao discreto pequeno" onClick={() => dialogo.current?.close()} aria-label="Fechar">Fechar</button>
            </div>
            {montada && children}
          </div>
        </div>
      </dialog>}
    </>
  );
}
