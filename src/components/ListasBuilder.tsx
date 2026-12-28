"use client";

import { useMemo, useState } from "react";
import { normalizar } from "@/lib/normalizacao";
import { CAMPOS_COMISSAO, FUNCOES_COMISSAO, type MembroComissao } from "@/lib/comissao";
import { ordenarLista, type AtletaLista, type Coluna } from "@/lib/listas";
import { formatarCpf, formatarData } from "@/lib/normalizacao";

type Props = {
  atletas: AtletaLista[];
  colunas: Coluna[];
  nucleos: { id: string; nome: string }[];
  turmas: { id: string; nome: string; nucleo_id: string }[];
  categorias: { id: string; nome: string }[];
  minhasTurmas: string[];
  nomeUsuario: string;
  comissao: MembroComissao[];
};

const SITUACOES = [
  { valor: "ativa", rotulo: "Matrícula ativa" },
  { valor: "afastada", rotulo: "Matrícula afastada" },
  { valor: "desligada", rotulo: "Matrícula desligada" },
  { valor: "sem", rotulo: "Sem matrícula" },
  { valor: "", rotulo: "Qualquer situação" },
];

const PADRAO = ["nome", "cpf", "mae.nome", "mae.cpf", "pai.nome", "pai.cpf"];

/** Montagem da lista: filtros, tirar ou incluir atletas, campos, título, prévia e PDF. */
export function ListasBuilder({ atletas, colunas, nucleos, turmas, categorias, minhasTurmas, nomeUsuario, comissao }: Props) {
  const [nucleo, setNucleo] = useState("");
  const [turma, setTurma] = useState("");
  const [categoria, setCategoria] = useState("");
  const [situacao, setSituacao] = useState("ativa");
  const [idadeDe, setIdadeDe] = useState("");
  const [idadeAte, setIdadeAte] = useState("");
  const [soMinhas, setSoMinhas] = useState(false);
  const [campoFiltro, setCampoFiltro] = useState("");
  const [valorFiltro, setValorFiltro] = useState("");
  const [fora, setFora] = useState<Set<string>>(new Set());
  const [escolhidas, setEscolhidas] = useState<string[]>(PADRAO.filter((c) => colunas.some((x) => x.chave === c)));
  const [titulo, setTitulo] = useState("Listagem de Atletas");
  const [ordem, setOrdem] = useState<"nome" | "turma">("nome");
  const [gerando, setGerando] = useState<"pdf" | "word" | null>(null);
  const [assinatura, setAssinatura] = useState(false);
  const [mensagem, setMensagem] = useState<{ erro?: string; ok?: string }>({});
  // comissão técnica: vem marcada quem é das turmas das atletas da lista; a pessoa pode tirar ou incluir
  const [ajusteComissao, setAjusteComissao] = useState<Map<string, boolean>>(new Map());
  const [camposComissao, setCamposComissao] = useState<string[]>(["funcao", "celular"]);

  const filtradas = useMemo(() => {
    const busca = normalizar(valorFiltro);
    const de = idadeDe ? Number(idadeDe) : null;
    const ate = idadeAte ? Number(idadeAte) : null;
    return atletas.filter((a) =>
      (!nucleo || a.nucleoId === nucleo) &&
      (!turma || a.turmaId === turma) &&
      (!categoria || a.categoriaId === categoria) &&
      (!situacao || a.situacao === situacao) &&
      (de === null || (a.idade !== null && a.idade >= de)) &&
      (ate === null || (a.idade !== null && a.idade <= ate)) &&
      (!soMinhas || (a.turmaId !== null && minhasTurmas.includes(a.turmaId))) &&
      (!campoFiltro || !busca || normalizar(campoFiltro === "nome" ? a.nome : a.valores[campoFiltro]).includes(busca)));
  }, [atletas, nucleo, turma, categoria, situacao, idadeDe, idadeAte, soMinhas, campoFiltro, valorFiltro, minhasTurmas]);

  const incluidas = ordenarLista(filtradas.filter((a) => !fora.has(a.id)), ordem);
  const colunasEscolhidas = colunas.filter((c) => escolhidas.includes(c.chave));
  const turmasDaLista = new Set(incluidas.map((a) => a.turmaId).filter(Boolean));
  const comissaoAuto = (m: MembroComissao) => m.turmas.some((t) => turmasDaLista.has(t));
  const comissaoMarcada = comissao.filter((m) => ajusteComissao.get(m.id) ?? comissaoAuto(m));
  const camposComissaoEscolhidos = CAMPOS_COMISSAO.filter((c) => camposComissao.includes(c.chave));
  const valorComissao = (m: MembroComissao, chave: string) => {
    const v = m[chave as keyof MembroComissao] as string | null;
    if (!v) return "";
    return chave === "funcao" ? FUNCOES_COMISSAO[v] ?? v : chave === "cpf" ? formatarCpf(v) : chave === "data_nascimento" ? formatarData(v) : v;
  };
  const valor = (a: AtletaLista, chave: string) => (chave === "nome" ? a.nome : a.valores[chave] ?? "");

  const descricaoFiltros = [
    nucleo ? nucleos.find((n) => n.id === nucleo)?.nome : "Todos os núcleos",
    turma ? turmas.find((t) => t.id === turma)?.nome : null,
    categoria ? categorias.find((c) => c.id === categoria)?.nome : null,
    situacao ? SITUACOES.find((s) => s.valor === situacao)?.rotulo.toLowerCase() : null,
    idadeDe || idadeAte ? `idade ${idadeDe || "…"} a ${idadeAte || "…"}` : null,
    soMinhas ? "minhas turmas" : null,
    campoFiltro && valorFiltro ? `${colunas.find((c) => c.chave === campoFiltro)?.rotulo}: "${valorFiltro}"` : null,
  ].filter(Boolean).join(", ");

  function alternarAtleta(id: string) {
    const novo = new Set(fora);
    if (novo.has(id)) novo.delete(id); else novo.add(id);
    setFora(novo);
  }

  async function gerar(formato: "pdf" | "word") {
    setMensagem({});
    if (!incluidas.length) { setMensagem({ erro: "Inclua pelo menos uma atleta." }); return; }
    if (!colunasEscolhidas.length) { setMensagem({ erro: "Escolha pelo menos um campo." }); return; }
    setGerando(formato);
    const nomeFormato = formato === "word" ? "documento do Word" : "PDF";
    try {
      const resposta = await fetch("/listas/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids: incluidas.map((a) => a.id),
          colunas: colunasEscolhidas.map((c) => c.chave),
          titulo, ordem, descricaoFiltros,
          filtros: { nucleo, turma, categoria, situacao, idadeDe, idadeAte, soMinhas, campoFiltro, valorFiltro, retiradas: fora.size },
          comissao: comissaoMarcada.map((m) => m.id),
          camposComissao,
          assinatura,
          formato,
        }),
      });
      if (!resposta.ok) {
        const corpo = await resposta.json().catch(() => ({}));
        setMensagem({ erro: corpo.erro ?? `Não foi possível gerar o ${nomeFormato}. Tente de novo.` });
        return;
      }
      const arquivo = await resposta.blob();
      const nome = /filename="([^"]+)"/.exec(resposta.headers.get("Content-Disposition") ?? "")?.[1] ?? (formato === "word" ? "listagem.docx" : "listagem.pdf");
      const url = URL.createObjectURL(arquivo);
      const a = document.createElement("a");
      a.href = url; a.download = nome; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setMensagem({ ok: `${formato === "word" ? "Documento do Word" : "PDF"} gerado com ${incluidas.length} ${incluidas.length === 1 ? "atleta" : "atletas"}. A geração ficou registrada.` });
    } catch {
      setMensagem({ erro: "Sem conexão com o servidor. Confira a internet e tente de novo." });
    } finally {
      setGerando(null);
    }
  }

  const hoje = new Date().toLocaleDateString("pt-BR");

  return (
    <>
      <div className="duas-listas">
        <div className="bloco">
          <h2>1. Atletas</h2>
          <div className="filtros-lista">
            <select aria-label="Núcleo" value={nucleo} onChange={(e) => { setNucleo(e.target.value); setTurma(""); }}>
              <option value="">Núcleo (todos)</option>
              {nucleos.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}
            </select>
            <select aria-label="Turma" value={turma} onChange={(e) => setTurma(e.target.value)} disabled={!nucleo}>
              <option value="">Turma (todas)</option>
              {turmas.filter((t) => t.nucleo_id === nucleo).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
            <select aria-label="Categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
              <option value="">Categoria (todas)</option>
              {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
            <select aria-label="Situação" value={situacao} onChange={(e) => setSituacao(e.target.value)}>
              {SITUACOES.map((s) => <option key={s.valor} value={s.valor}>{s.rotulo}</option>)}
            </select>
            <label className="idade">Idade
              <input aria-label="Idade de" inputMode="numeric" value={idadeDe} onChange={(e) => setIdadeDe(e.target.value.replace(/\D/g, ""))} placeholder="de" />
              <input aria-label="Idade até" inputMode="numeric" value={idadeAte} onChange={(e) => setIdadeAte(e.target.value.replace(/\D/g, ""))} placeholder="até" />
            </label>
            <select aria-label="Filtrar por outro campo" value={campoFiltro} onChange={(e) => setCampoFiltro(e.target.value)}>
              <option value="">Outro campo…</option>
              {colunas.filter((c) => c.grupo === "Atleta").map((c) => <option key={c.chave} value={c.chave}>{c.rotulo}</option>)}
            </select>
            {campoFiltro && (
              <input aria-label="Valor do campo" value={valorFiltro} onChange={(e) => setValorFiltro(e.target.value)} placeholder="contém…" />
            )}
          </div>
          {minhasTurmas.length > 0 && (
            <label className="check-linha"><input type="checkbox" checked={soMinhas} onChange={(e) => setSoMinhas(e.target.checked)} /> Só as minhas turmas</label>
          )}
          <div className="lista-sel" role="group" aria-label="Atletas da lista">
            {filtradas.length ? filtradas.map((a) => (
              <label key={a.id} className={fora.has(a.id) ? "fora" : ""}>
                <input type="checkbox" checked={!fora.has(a.id)} onChange={() => alternarAtleta(a.id)} />
                {a.nome}
                <span className="fraco">{a.valores.turma}</span>
              </label>
            )) : <div className="vazio">Nenhuma atleta com estes filtros.</div>}
          </div>
          <div className="linha-acoes" style={{ marginTop: 10 }}>
            <span className="fraco">
              {incluidas.length} de {filtradas.length} na lista{fora.size ? ` (${filtradas.filter((a) => fora.has(a.id)).length} retiradas)` : ""}
            </span>
            <button type="button" className="link" onClick={() => setFora(new Set())}>Marcar todas</button>
            <button type="button" className="link" onClick={() => setFora(new Set(filtradas.map((a) => a.id)))}>Desmarcar todas</button>
          </div>
        </div>

        <div className="bloco">
          <h2>2. Campos</h2>
          {(["Atleta", "Responsáveis"] as const).map((g) => (
            <div key={g}>
              <div className="titulo-grupo">
                <h3>{g}</h3>
                <MarcarTodos
                  marcar={() => setEscolhidas([...new Set([...escolhidas, ...colunas.filter((c) => c.grupo === g).map((c) => c.chave)])])}
                  desmarcar={() => setEscolhidas(escolhidas.filter((x) => colunas.find((c) => c.chave === x)?.grupo !== g))}
                />
              </div>
              <div className="grupo-campos">
                {colunas.filter((c) => c.grupo === g).map((c) => (
                  <label key={c.chave}>
                    <input type="checkbox" checked={escolhidas.includes(c.chave)}
                      onChange={(e) => setEscolhidas(e.target.checked ? [...escolhidas, c.chave] : escolhidas.filter((x) => x !== c.chave))} />
                    {c.rotulo}
                  </label>
                ))}
              </div>
            </div>
          ))}
          <h2 style={{ marginTop: 18 }}>3. Comissão técnica</h2>
          {comissao.length ? (
            <>
              <p className="fraco" style={{ margin: "-4px 0 8px", fontSize: 13 }}>Vêm marcados os das turmas das atletas da lista. Tire ou inclua quem precisar.</p>
              <div className="titulo-grupo">
                <h3>Pessoas</h3>
                <MarcarTodos
                  marcar={() => setAjusteComissao(new Map(comissao.map((m) => [m.id, true])))}
                  desmarcar={() => setAjusteComissao(new Map(comissao.map((m) => [m.id, false])))}
                />
              </div>
              <div className="lista-sel lista-comissao" role="group" aria-label="Comissão técnica da lista">
                {comissao.map((m) => (
                  <label key={m.id}>
                    <input type="checkbox" checked={comissaoMarcada.some((x) => x.id === m.id)}
                      onChange={(e) => setAjusteComissao((a) => new Map(a).set(m.id, e.target.checked))} />
                    {m.nome}
                    <span className="fraco">{FUNCOES_COMISSAO[m.funcao] ?? m.funcao}</span>
                  </label>
                ))}
              </div>
              <div className="titulo-grupo" style={{ marginTop: 8 }}>
                <h3>Campos da comissão</h3>
                <MarcarTodos
                  marcar={() => setCamposComissao(CAMPOS_COMISSAO.map((c) => c.chave))}
                  desmarcar={() => setCamposComissao([])}
                />
              </div>
              <div className="grupo-campos">
                <label><input type="checkbox" checked disabled /> Nome</label>
                {CAMPOS_COMISSAO.map((c) => (
                  <label key={c.chave}>
                    <input type="checkbox" checked={camposComissao.includes(c.chave)}
                      onChange={(e) => setCamposComissao(e.target.checked ? [...camposComissao, c.chave] : camposComissao.filter((x) => x !== c.chave))} />
                    {c.rotulo}
                  </label>
                ))}
              </div>
            </>
          ) : <p className="fraco">Ninguém cadastrado na comissão técnica (Administração → Comissão técnica).</p>}
          <h2 style={{ marginTop: 18 }}>4. Título e ordem</h2>
          <div className="campo">
            <label htmlFor="lista_titulo">Título da lista</label>
            <input id="lista_titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={120} />
          </div>
          <div className="checks">
            <label><input type="checkbox" checked={assinatura} onChange={(e) => setAssinatura(e.target.checked)} /> Coluna para assinatura (atletas e comissão técnica)</label>
          </div>
          <div className="checks">
            <label><input type="radio" name="ordem" checked={ordem === "nome"} onChange={() => setOrdem("nome")} /> Ordem alfabética</label>
            <label><input type="radio" name="ordem" checked={ordem === "turma"} onChange={() => setOrdem("turma")} /> Por turma</label>
          </div>
          {mensagem.erro && <div className="aviso erro" role="alert">{mensagem.erro}</div>}
          {mensagem.ok && <div className="aviso" role="status">{mensagem.ok}</div>}
          <div className="acoes-lista">
            <button type="button" className="botao principal" onClick={() => gerar("pdf")} disabled={!!gerando}>
              {gerando === "pdf" ? "Gerando PDF…" : "Baixar PDF"}
            </button>
            <button type="button" className="botao" onClick={() => gerar("word")} disabled={!!gerando}>
              {gerando === "word" ? "Gerando Word…" : "Baixar Word"}
            </button>
          </div>
        </div>
      </div>

      <h2>Prévia</h2>
      <div className="folha rolagem">
        <div className="folha-topo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/escudo-juventus-128.png" alt="" width={48} height={48} />
          <div>
            <h3 className="folha-titulo">{titulo || "Listagem de Atletas"}</h3>
            <p className="fraco">Juventus Vôlei · {descricaoFiltros} · Total: {incluidas.length} {incluidas.length === 1 ? "atleta" : "atletas"}</p>
          </div>
        </div>
        {colunasEscolhidas.length ? (
          <table>
            <thead><tr><th>#</th>{colunasEscolhidas.map((c) => <th key={c.chave}>{c.rotulo}</th>)}{assinatura && <th className="col-assinatura">Assinatura</th>}</tr></thead>
            <tbody>
              {incluidas.slice(0, 100).flatMap((a, i, todas) => {
                const grupo = [a.valores.nucleo, a.valores.turma].filter(Boolean).join(" · ") || "Sem matrícula";
                const anterior = i ? [todas[i - 1].valores.nucleo, todas[i - 1].valores.turma].filter(Boolean).join(" · ") || "Sem matrícula" : null;
                const linhas = [];
                if (ordem === "turma" && grupo !== anterior) {
                  linhas.push(<tr key={`g-${a.id}`} className="grupo-previa"><td colSpan={colunasEscolhidas.length + 1 + (assinatura ? 1 : 0)}>{grupo}</td></tr>);
                }
                linhas.push(<tr key={a.id}><td className="fraco">{i + 1}</td>{colunasEscolhidas.map((c) => <td key={c.chave}>{valor(a, c.chave)}</td>)}{assinatura && <td className="col-assinatura" />}</tr>);
                return linhas;
              })}
            </tbody>
          </table>
        ) : <p className="vazio">Escolha os campos da lista.</p>}
        {incluidas.length > 100 && <p className="fraco">A prévia mostra as 100 primeiras; o PDF terá as {incluidas.length}.</p>}
        {comissaoMarcada.length > 0 && (
          <>
            <h4 className="folha-comissao">Comissão técnica ({comissaoMarcada.length})</h4>
            <table>
              <thead><tr><th>#</th><th>Nome</th>{camposComissaoEscolhidos.map((c) => <th key={c.chave}>{c.rotulo}</th>)}{assinatura && <th className="col-assinatura">Assinatura</th>}</tr></thead>
              <tbody>
                {comissaoMarcada.map((m, i) => (
                  <tr key={m.id}><td className="fraco">{i + 1}</td><td>{m.nome}</td>{camposComissaoEscolhidos.map((c) => <td key={c.chave}>{valorComissao(m, c.chave)}</td>)}{assinatura && <td className="col-assinatura" />}</tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        <div className="folha-rodape">
          <span>Gerado em {hoje} por {nomeUsuario}</span>
          <span>Documento com dados pessoais. Não compartilhe fora do clube.</span>
        </div>
      </div>
    </>
  );
}

/** Atalhos "Marcar todos · Desmarcar todos" de um grupo de caixas. */
function MarcarTodos({ marcar, desmarcar }: { marcar: () => void; desmarcar: () => void }) {
  return (
    <span className="marcar-todos">
      <button type="button" className="link" onClick={marcar}>Marcar todos</button>
      <span className="fraco" aria-hidden="true">·</span>
      <button type="button" className="link" onClick={desmarcar}>Desmarcar todos</button>
    </span>
  );
}
