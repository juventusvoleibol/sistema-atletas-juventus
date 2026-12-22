"use client";

import type { EstadoAcao } from "@/lib/estado-acao";
import { FormAcao } from "./FormAcao";
import { JanelaAcao } from "./JanelaAcao";

/** Botão que abre uma janela pedindo o motivo (desfazer pagamento, isentar, cancelar). */
export function AcaoComMotivo({
  acao, rotulo, titulo, explicacao, ocultos, exemplo, perigo,
}: {
  acao: (e: EstadoAcao, d: FormData) => Promise<EstadoAcao>;
  rotulo: string; titulo: string; explicacao: React.ReactNode; ocultos: Record<string, string>; exemplo?: string; perigo?: boolean;
}) {
  return (
    <JanelaAcao rotulo={rotulo} titulo={titulo} classeBotao="botao discreto pequeno" perigo={perigo}>
      <FormAcao acao={acao} rotulo={rotulo} rotuloEnviando="Gravando…" classeBotao={`botao ${perigo ? "perigo" : "principal"}`}>
        {Object.entries(ocultos).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <div className="confirmacao-mensagem">{explicacao}</div>
        <label className="campo">
          <span>Motivo</span>
          <input name="motivo" placeholder={exemplo} required />
        </label>
      </FormAcao>
    </JanelaAcao>
  );
}
