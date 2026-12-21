"use client";

import { startTransition, useActionState } from "react";
import { useConfirmacao } from "./Confirmacao";

export type CampoPendencia = {
  indice: number;
  rotulo: string;
  pergunta: string;
  valor: string;
  grupo: "Atleta" | "Pai" | "Mãe" | "Responsável financeiro" | "Outras respostas";
  turma?: boolean;
};

type Estado = { erro?: string; campos?: string[]; vez?: number };

type Props = {
  id: string;
  nome: string;
  origem: string;
  problema: string;
  campos: CampoPendencia[];
  destacados: number[];
  turmas: string[];
  corrigir: (estado: Estado, dados: FormData) => Promise<Estado>;
  descartar: (estado: unknown, dados: FormData) => Promise<unknown>;
};

/** Uma linha da planilha que não entrou: dá para corrigir os dados e importar na hora. */
export function PendenciaEditavel({ id, nome, origem, problema, campos, destacados, turmas, corrigir, descartar }: Props) {
  const [estado, executar, enviando] = useActionState(corrigir, {});
  const [janela, perguntar] = useConfirmacao();
  const marcados = estado.campos ?? destacados.map((i) => `v_${i}`);
  const motivo = estado.erro ?? problema;

  return (
    <div className="bloco pendencia">
      {janela}
      <div className="pendencia-topo">
        <div>
          <h2>{nome}</h2>
          <p className="fraco">{origem}</p>
        </div>
      </div>
      <div className="aviso erro" role={estado.erro ? "alert" : undefined}>{motivo}</div>

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const dados = new FormData(e.currentTarget);
          startTransition(() => executar(dados));
        }}
      >
        <input type="hidden" name="id" value={id} />
        {(() => {
          const grupo = (g: CampoPendencia["grupo"], colunas: boolean) => {
            const doGrupo = campos.filter((c) => c.grupo === g);
            if (!doGrupo.length) return null;
            return (
              <fieldset key={g} className="grupo-pendencia">
                <legend>{g}</legend>
                <div className={colunas ? "campos duas" : "campos"}>
                  {doGrupo.map((c) => {
                    const nomeCampo = `v_${c.indice}`;
                    const erro = marcados.includes(nomeCampo);
                    const largo = !colunas && (c.grupo === "Outras respostas" || /endere|nome/i.test(c.rotulo));
                    return (
                      <div key={c.indice} className={`campo ${largo ? "l2" : ""} ${erro ? "erro" : ""}`}>
                        <label htmlFor={`${id}-${c.indice}`} title={`Pergunta: ${c.pergunta}`}>{c.rotulo}</label>
                        {c.turma ? (
                          <select id={`${id}-${c.indice}`} name={nomeCampo} defaultValue={turmas.includes(c.valor) ? c.valor : ""}>
                            <option value="">{c.valor && !turmas.includes(c.valor) ? `"${c.valor}" não existe: escolha a turma` : "Escolha a turma"}</option>
                            {turmas.map((t) => <option key={t} value={t}>{t}</option>)}
                          </select>
                        ) : (
                          <input id={`${id}-${c.indice}`} name={nomeCampo} defaultValue={c.valor} autoComplete="off" />
                        )}
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            );
          };
          return (
            <>
              {grupo("Atleta", false)}
              <div className="lado-a-lado">
                {grupo("Pai", true)}
                {grupo("Mãe", true)}
              </div>
              {grupo("Responsável financeiro", false)}
              {grupo("Outras respostas", false)}
            </>
          );
        })()}
        <div className="acoes-form">
          <button className="botao principal" disabled={enviando}>{enviando ? "Importando…" : "Corrigir e importar"}</button>
          <button
            type="button"
            className="botao discreto"
            disabled={enviando}
            onClick={async () => {
              const ok = await perguntar({
                titulo: "Tirar da lista",
                mensagem: <>A linha de <b>{nome}</b> sai da lista sem ser importada. Use quando a resposta for duplicada ou de teste.</>,
                confirmar: "Tirar da lista",
                perigo: true,
              });
              if (!ok) return;
              const dados = new FormData();
              dados.set("id", id);
              startTransition(() => { void descartar(null, dados); });
            }}
          >
            Tirar da lista sem importar
          </button>
        </div>
      </form>
    </div>
  );
}
