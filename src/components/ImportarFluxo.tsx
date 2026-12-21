"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { campoValeParaNucleo, type CampoDefinicao } from "@/lib/campos";
import { DESTINOS_RESPONSAVEIS } from "@/lib/importacao";
import type { PlanilhaLida, Previa, ResultadoImportacao } from "@/app/(sistema)/importar/actions";
import { confirmarImportacao, criarCampoDaColuna, lerPlanilha, previaImportacao } from "@/app/(sistema)/importar/actions";

type Props = {
  nucleos: { id: string; nome: string }[];
  temporadas: number[];
  campos: CampoDefinicao[];
};

const PASSOS = ["1. Arquivo", "2. Ligação das colunas", "3. Prévia"];

/** Os passos da importação: arquivo → ligação das colunas → prévia → confirmação. */
export function ImportarFluxo({ nucleos, temporadas, campos: camposIniciais }: Props) {
  const [passo, setPasso] = useState(1);
  const [nucleoId, setNucleoId] = useState("");
  const [temporada, setTemporada] = useState(temporadas[0] ?? new Date().getFullYear());
  const [planilha, setPlanilha] = useState<PlanilhaLida | null>(null);
  const [mapeamento, setMapeamento] = useState<string[]>([]);
  const [campos, setCampos] = useState(camposIniciais);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [resultado, setResultado] = useState<ResultadoImportacao | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, iniciar] = useTransition();

  const nucleoNome = nucleos.find((n) => n.id === nucleoId)?.nome ?? "";
  const camposDoNucleo = campos.filter((c) => c.ativo && campoValeParaNucleo(c, nucleoId));
  const entrada = () => JSON.stringify({
    nucleoId, temporada, arquivoNome: planilha!.arquivoNome, arquivoHash: planilha!.arquivoHash,
    cabecalho: planilha!.cabecalho, linhas: planilha!.linhas, mapeamento,
  });

  function recomecar() {
    setPasso(1); setPlanilha(null); setPrevia(null); setResultado(null); setErro(""); setAviso("");
  }

  function ler(form: HTMLFormElement) {
    setErro(""); setAviso("");
    const dados = new FormData(form);
    iniciar(async () => {
      const r = await lerPlanilha(dados);
      if ("erro" in r) { setErro(r.erro); return; }
      setPlanilha(r);
      setMapeamento(r.sugestoes);
      setPasso(2);
    });
  }

  function mudarDestino(i: number, destino: string) {
    if (destino !== "__novo") {
      setMapeamento(mapeamento.map((d, j) => (j === i ? destino : d)));
      return;
    }
    iniciar(async () => {
      const r = await criarCampoDaColuna(planilha!.cabecalho[i]);
      if ("erro" in r) { setErro(r.erro); return; }
      setCampos([...campos, {
        id: r.destino, chave: r.destino.slice(6), rotulo: r.rotulo, tipo: "texto", opcoes: null, obrigatorio: false,
        ativo: true, essencial: false, local: "extra", ordem: 999, nucleos_ids: null,
      }]);
      setMapeamento(mapeamento.map((d, j) => (j === i ? r.destino : d)));
      setAviso(`Campo "${r.rotulo}" criado no cadastro e ligado a esta pergunta.`);
    });
  }

  function verPrevia() {
    setErro(""); setAviso("");
    iniciar(async () => {
      const r = await previaImportacao(entrada());
      if ("erro" in r) { setErro(r.erro); return; }
      setPrevia(r);
      setPasso(3);
    });
  }

  function confirmar() {
    setErro("");
    iniciar(async () => {
      const r = await confirmarImportacao(entrada());
      if ("erro" in r) { setErro(r.erro); return; }
      setResultado(r);
    });
  }

  if (resultado) {
    return (
      <div className="bloco">
        <div className="aviso" role="status">
          Importação do <b>{nucleoNome}</b> concluída: {resultado.criadas} {resultado.criadas === 1 ? "atleta criada" : "atletas criadas"},{" "}
          {resultado.atualizadas} {resultado.atualizadas === 1 ? "atualizada" : "atualizadas"}.
          {resultado.problemas > 0 && <> As {resultado.problemas} linhas com problema ficaram separadas para correção.</>}
        </div>
        <div className="linha-acoes">
          {resultado.problemas > 0 && <Link href="/importar/pendencias" className="botao">Ver linhas com problema</Link>}
          <Link href="/atletas" className="botao discreto">Ver atletas</Link>
          <button type="button" className="botao principal" onClick={recomecar}>Importar outra planilha</button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="passos" aria-label="Passos da importação">
        {PASSOS.map((p, i) => (
          <span key={p} className={i + 1 < passo ? "feito" : i + 1 === passo ? "atual" : ""} aria-current={i + 1 === passo ? "step" : undefined}>{p}</span>
        ))}
      </div>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      {aviso && <div className="aviso" role="status">{aviso}</div>}

      {passo === 1 && (
        <form className="bloco" onSubmit={(e) => { e.preventDefault(); ler(e.currentTarget); }}>
          <div className="campos">
            <div className="campo">
              <label htmlFor="imp_nucleo">Núcleo do formulário</label>
              <select id="imp_nucleo" name="nucleo_id" value={nucleoId} onChange={(e) => setNucleoId(e.target.value)} required>
                <option value="">Escolha o núcleo</option>
                {nucleos.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}
              </select>
            </div>
            <div className="campo">
              <label htmlFor="imp_temporada">Matrícula na temporada</label>
              <select id="imp_temporada" value={temporada} onChange={(e) => setTemporada(Number(e.target.value))}>
                {temporadas.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="campo l2">
              <label htmlFor="imp_arquivo">Planilha de respostas (.xlsx ou .csv)</label>
              <input id="imp_arquivo" name="arquivo" type="file" accept=".xlsx,.csv" required />
            </div>
          </div>
          <button className="botao principal" disabled={ocupado}>{ocupado ? "Lendo…" : "Ler planilha"}</button>
        </form>
      )}

      {passo === 2 && planilha && (
        <div className="bloco">
          <h2>Ligação das colunas</h2>
          <p className="fraco" style={{ marginTop: -6 }}>
            {planilha.arquivoNome}: {planilha.linhas.length} respostas. O sistema sugeriu o campo de cada pergunta; confira e ajuste.
            A ligação fica salva para as próximas importações do {nucleoNome}.
          </p>
          {planilha.jaImportadoEm && (
            <div className="aviso">
              Este mesmo arquivo já foi importado em {new Date(planilha.jaImportadoEm).toLocaleDateString("pt-BR")}. Importar de novo não duplica nada: só atualiza.
            </div>
          )}
          <div className="rolagem">
            <table>
              <thead><tr><th>Pergunta no formulário</th><th>Campo no sistema</th><th className="ocultar-movel">Exemplo de resposta</th></tr></thead>
              <tbody>
                {planilha.cabecalho.map((p, i) => (
                  <tr key={i}>
                    <td className={mapeamento[i] === "ignorar" ? "ignorar" : ""}>{p}</td>
                    <td>
                      {planilha.proibidas[i] ? (
                        <span className="fraco">Não importar (o sistema não guarda este dado)</span>
                      ) : (
                        <select aria-label={`Campo para "${p}"`} value={mapeamento[i]} onChange={(e) => mudarDestino(i, e.target.value)} disabled={ocupado} className="select-ligacao">
                          <option value="ignorar">Não importar</option>
                          <optgroup label="Atleta">
                            {camposDoNucleo.map((c) => <option key={c.chave} value={`campo:${c.chave}`}>{c.rotulo}</option>)}
                          </optgroup>
                          <optgroup label="Responsáveis">
                            {DESTINOS_RESPONSAVEIS.map((d) => <option key={d.valor} value={d.valor}>{d.rotulo}</option>)}
                          </optgroup>
                          <option value="__novo">Criar campo novo com esta pergunta</option>
                        </select>
                      )}
                    </td>
                    <td className="ocultar-movel fraco">{planilha.proibidas[i] ? "—" : planilha.exemplos[i]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="linha-acoes" style={{ marginTop: 16 }}>
            <button type="button" className="botao principal" onClick={verPrevia} disabled={ocupado}>{ocupado ? "Conferindo…" : "Ver prévia"}</button>
            <button type="button" className="botao discreto" onClick={recomecar} disabled={ocupado}>Voltar</button>
          </div>
        </div>
      )}

      {passo === 3 && previa && (
        <div className="bloco">
          <h2>Prévia da importação</h2>
          <p className="fraco" style={{ marginTop: -6 }}>Nada foi gravado ainda. Confira e confirme.</p>
          <div className="resumo-import">
            <div><b className="pago">{previa.criar}</b>{previa.criar === 1 ? "atleta nova" : "atletas novas"}</div>
            <div><b>{previa.atualizar}</b>já cadastradas (mesmo CPF), serão atualizadas</div>
            <div><b className={previa.problemas.length ? "atraso" : ""}>{previa.problemas.length}</b>linhas com problema (ficam separadas)</div>
          </div>
          {previa.problemas.length > 0 && (
            <>
              <h3>Linhas com problema</h3>
              <div className="rolagem">
                <table>
                  <thead><tr><th>Linha</th><th>Nome</th><th>Problema</th></tr></thead>
                  <tbody>
                    {previa.problemas.map((p) => (
                      <tr key={p.linha}><td>{p.linha}</td><td>{p.nome}</td><td>{p.motivos.join(" ")}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {previa.avisos.length > 0 && (
            <details style={{ marginTop: 16 }}>
              <summary><b>{previa.avisos.length} avisos</b> <span className="fraco">(não impedem a importação)</span></summary>
              <div className="rolagem">
                <table>
                  <thead><tr><th>Linha</th><th>Nome</th><th>Aviso</th></tr></thead>
                  <tbody>
                    {previa.avisos.map((a, i) => <tr key={i}><td>{a.linha}</td><td>{a.nome}</td><td>{a.aviso}</td></tr>)}
                  </tbody>
                </table>
              </div>
            </details>
          )}
          <div className="linha-acoes" style={{ marginTop: 16 }}>
            <button type="button" className="botao principal" onClick={confirmar} disabled={ocupado || previa.criar + previa.atualizar === 0}>
              {ocupado ? "Gravando…" : "Confirmar importação"}
            </button>
            <button type="button" className="botao discreto" onClick={() => setPasso(2)} disabled={ocupado}>Voltar</button>
          </div>
        </div>
      )}
    </>
  );
}
