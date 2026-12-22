"use client";

import { startTransition, useActionState, useState } from "react";
import { useConfirmacao } from "@/components/Confirmacao";
import { campoValeParaNucleo, categoriaPelaIdade, PARENTESCOS, type CampoDefinicao } from "@/lib/campos";
import { ESTADO_INICIAL, type EstadoAcao } from "@/lib/estado-acao";
import { TIPOS_DESCONTO } from "@/lib/mensalidade";

export type RespForm = {
  id: string | null;
  nome: string;
  cpf: string;
  celular: string;
  email: string;
  parentesco: string;
  financeiro: boolean;
};

export type ValoresAtleta = {
  id: string | null;
  campos: Record<string, string>; // chave → valor para o campo do formulário
  nucleoId: string;
  turmaId: string;
  temporada: number | null;
  categoriaManualId: string;
  responsaveis: RespForm[];
  desconto: { tipo: string; valor: string; motivo: string };
};

type Props = {
  acao: (estado: EstadoAcao, dados: FormData) => Promise<EstadoAcao>;
  novo: boolean;
  podeEditar: boolean;
  verFinanceiro: boolean;
  campos: CampoDefinicao[];
  nucleos: { id: string; nome: string }[];
  turmas: { id: string; nome: string; nucleo_id: string; ativo: boolean }[];
  categorias: { id: string; nome: string; idade_max: number }[];
  temporadas: number[];
  valores: ValoresAtleta;
};

const RESP_VAZIO: RespForm = { id: null, nome: "", cpf: "", celular: "", email: "", parentesco: "outro", financeiro: false };

/** Formulário da ficha da atleta (ver, editar e cadastrar), gerado a partir dos campos configurados. */
export function FormAtleta(props: Props) {
  const { acao, novo, podeEditar, verFinanceiro, campos, nucleos, turmas, categorias, temporadas, valores } = props;
  const [estado, executar, enviando] = useActionState(acao, ESTADO_INICIAL);
  const [editando, setEditando] = useState(novo);
  const [versao, setVersao] = useState(0);
  const [nucleoId, setNucleoId] = useState(valores.nucleoId);
  const [resps, setResps] = useState<(RespForm & { k: number })[]>(
    (valores.responsaveis.length ? valores.responsaveis : [{ ...RESP_VAZIO, parentesco: "mae" }, { ...RESP_VAZIO, parentesco: "pai" }])
      .map((r, k) => ({ ...r, k })),
  );
  const [proximaChave, setProximaChave] = useState(100);
  // Categoria: a da idade é a padrão; escolher outra pede confirmação
  const [nascimento, setNascimento] = useState(valores.campos.data_nascimento ?? "");
  const [temporadaSel, setTemporadaSel] = useState(valores.temporada ?? temporadas[0] ?? null);
  const [categoriaEscolhida, setCategoriaEscolhida] = useState(valores.categoriaManualId);
  const pelaIdade = categoriaPelaIdade(nascimento, temporadaSel, categorias);
  const categoriaMostrada = categoriaEscolhida || pelaIdade?.id || "";

  const [janelaConfirmacao, perguntar] = useConfirmacao();

  async function escolherCategoria(id: string) {
    if (!id || id === pelaIdade?.id) { setCategoriaEscolhida(""); return; }
    const nome = categorias.find((c) => c.id === id)?.nome;
    const ok = await perguntar({
      titulo: "Categoria diferente da idade",
      mensagem: pelaIdade
        ? <>A categoria <b>{nome}</b> não corresponde à idade da atleta. Pela idade, ela seria <b>{pelaIdade.nome}</b>. Tem certeza?</>
        : <>A categoria <b>{nome}</b> não corresponde à idade da atleta. Tem certeza?</>,
      confirmar: `Sim, usar ${nome}`,
      cancelar: pelaIdade ? `Manter ${pelaIdade.nome}` : "Cancelar",
    });
    if (ok) setCategoriaEscolhida(id);
  }

  // Depois de salvar, a página recarrega a ficha (e este formulário volta ao modo de leitura)
  const ativo = podeEditar && editando;
  const marcado = (nome: string) => estado.erro && estado.campos?.includes(nome);
  const dis = !ativo;

  function iniciarEdicao() {
    setEditando(true);
  }

  function cancelar() {
    setEditando(false);
    setNucleoId(valores.nucleoId);
    setResps(valores.responsaveis.map((r, k) => ({ ...r, k })));
    setNascimento(valores.campos.data_nascimento ?? "");
    setCategoriaEscolhida(valores.categoriaManualId);
    setVersao((v) => v + 1); // recria os campos com os valores salvos
  }

  const visiveis = campos.filter((c) => c.ativo && campoValeParaNucleo(c, nucleoId));

  function controle(c: CampoDefinicao) {
    const nome = `campo_${c.chave}`;
    const valor = valores.campos[c.chave] ?? "";
    const opc = c.obrigatorio ? null : <span className="opc"> (opcional)</span>;
    const classe = `campo ${["nome", "endereco", "escola", "clube_anterior", "turma"].includes(c.chave) ? "l2" : ""} ${marcado(nome) ? "erro" : ""}`;

    if (c.tipo === "turma") {
      const daUnidade = turmas.filter((t) => t.nucleo_id === nucleoId && (t.ativo || t.id === valores.turmaId));
      return (
        <div key={c.id} className={`campo l2 ${marcado(nome) ? "erro" : ""}`}>
          <label htmlFor="nucleo_sel">{c.rotulo}</label>
          <div className="duas-colunas">
            <select id="nucleo_sel" aria-label="Núcleo" value={nucleoId} disabled={dis} onChange={(e) => setNucleoId(e.target.value)}>
              <option value="">Escolha o núcleo</option>
              {nucleos.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}
            </select>
            <select name={nome} aria-label="Turma" key={nucleoId} defaultValue={nucleoId === valores.nucleoId ? valores.turmaId : ""} disabled={dis}>
              <option value="">Escolha a turma</option>
              {daUnidade.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
          </div>
        </div>
      );
    }
    let entrada;
    if (c.tipo === "escolha" || c.tipo === "simnao") {
      const opcoes = c.tipo === "simnao" ? ["Sim", "Não"] : (c.opcoes ?? []);
      entrada = (
        <select id={nome} name={nome} defaultValue={valor} disabled={dis}>
          <option value="">—</option>
          {opcoes.map((o) => <option key={o} value={o}>{o}</option>)}
          {valor && !opcoes.includes(valor) && <option value={valor}>{valor}</option>}
        </select>
      );
    } else {
      entrada = (
        <input id={nome} name={nome} defaultValue={valor} disabled={dis}
          type={c.tipo === "data" ? "date" : "text"}
          inputMode={c.tipo === "numero" ? "decimal" : c.tipo === "cpf" || c.tipo === "telefone" ? "numeric" : undefined}
          autoComplete="off" />
      );
    }
    return (
      <div key={c.id} className={classe}>
        <label htmlFor={nome}>{c.rotulo}{opc}</label>
        {entrada}
      </div>
    );
  }

  return (
    <form
      key={versao}
      noValidate
      onChange={(e) => {
        const alvo = e.target as unknown as HTMLInputElement;
        if (alvo.name === "campo_data_nascimento") setNascimento(alvo.value);
        if (alvo.name === "temporada") setTemporadaSel(Number(alvo.value));
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const dados = new FormData(e.currentTarget);
        startTransition(() => executar(dados));
      }}
    >
      {janelaConfirmacao}
      {estado.erro && <div className="aviso erro" role="alert">{estado.erro}</div>}
      <input type="hidden" name="id" value={valores.id ?? ""} />
      <input type="hidden" name="resp_total" value={resps.length} />

      {podeEditar && !novo && !ativo && (
        <div className="topo-acoes">
          <button type="button" className="botao" onClick={iniciarEdicao}>Editar cadastro</button>
        </div>
      )}

      <div className="bloco">
        <h2>Atleta</h2>
        <div className="campos">
          {visiveis.map(controle)}
          <div className="campo">
            <label htmlFor="temporada">Temporada da matrícula</label>
            {novo ? (
              <select id="temporada" name="temporada" defaultValue={valores.temporada ?? temporadas[0]} disabled={dis}>
                {temporadas.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            ) : (
              <>
                <input id="temporada" value={valores.temporada ?? "sem matrícula"} disabled readOnly />
                <input type="hidden" name="temporada" value={valores.temporada ?? temporadas[0] ?? ""} />
              </>
            )}
          </div>
          <div className="campo">
            <label htmlFor="categoria_sel">Categoria</label>
            <input type="hidden" name="categoria_manual" value={categoriaEscolhida} />
            <select id="categoria_sel" value={categoriaMostrada} disabled={dis} onChange={(e) => escolherCategoria(e.target.value)}>
              {!categoriaMostrada && <option value="">—</option>}
              {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </div>
        </div>
      </div>

      <div className="bloco">
        <h2>Responsáveis</h2>
        {resps.map((r, i) => (
          <div key={r.k} className="resp">
            <input type="hidden" name={`resp_${i}_id`} value={r.id ?? ""} />
            <div className="campos">
              <div className={`campo ${marcado(`resp_${i}_parentesco`) ? "erro" : ""}`}>
                <label htmlFor={`resp_${i}_parentesco`}>Parentesco</label>
                <select id={`resp_${i}_parentesco`} name={`resp_${i}_parentesco`} defaultValue={r.parentesco} disabled={dis}>
                  {PARENTESCOS.map((p) => <option key={p.valor} value={p.valor}>{p.rotulo}</option>)}
                  {!PARENTESCOS.some((p) => p.valor === r.parentesco) && <option value={r.parentesco}>{r.parentesco}</option>}
                </select>
              </div>
              <div className={`campo l2 ${marcado(`resp_${i}_nome`) ? "erro" : ""}`}>
                <label htmlFor={`resp_${i}_nome`}>Nome completo</label>
                <input id={`resp_${i}_nome`} name={`resp_${i}_nome`} defaultValue={r.nome} disabled={dis} autoComplete="off" />
              </div>
              <div className={`campo ${marcado(`resp_${i}_cpf`) ? "erro" : ""}`}>
                <label htmlFor={`resp_${i}_cpf`}>CPF <span className="opc">(opcional)</span></label>
                <input id={`resp_${i}_cpf`} name={`resp_${i}_cpf`} defaultValue={r.cpf} inputMode="numeric" disabled={dis} autoComplete="off" />
              </div>
              <div className="campo">
                <label htmlFor={`resp_${i}_celular`}>Celular <span className="opc">(opcional)</span></label>
                <input id={`resp_${i}_celular`} name={`resp_${i}_celular`} defaultValue={r.celular} inputMode="tel" disabled={dis} autoComplete="off" />
              </div>
              <div className={`campo l2 ${marcado(`resp_${i}_email`) ? "erro" : ""}`}>
                <label htmlFor={`resp_${i}_email`}>E-mail <span className="opc">(opcional)</span></label>
                <input id={`resp_${i}_email`} name={`resp_${i}_email`} defaultValue={r.email} type="email" disabled={dis} autoComplete="off" />
              </div>
              <div className="campo campo-financeiro">
                <label>
                  <input type="radio" name="resp_financeiro" value={i} defaultChecked={r.financeiro} disabled={dis} /> Responsável financeiro
                </label>
                {ativo && resps.length > 1 && (
                  <button type="button" className="link perigo" onClick={() => setResps(resps.filter((x) => x.k !== r.k))}>
                    Tirar da ficha
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
        {marcado("resp_financeiro") && <p className="msg erro">Marque quem é a pessoa responsável financeira.</p>}
        {ativo && (
          <button type="button" className="botao discreto" onClick={() => {
            setResps([...resps, { ...RESP_VAZIO, k: proximaChave }]);
            setProximaChave(proximaChave + 1);
          }}>
            Adicionar outra pessoa responsável
          </button>
        )}
        {ativo && (
          <p className="fraco" style={{ marginBottom: 0 }}>
            Se o CPF já estiver cadastrado (por exemplo, pai de uma irmã), o sistema liga as duas atletas à mesma pessoa.
          </p>
        )}
      </div>

      {verFinanceiro && (
        <div className="bloco">
          <h2>Desconto ou bolsa</h2>
          {!dis && (
            <p className="fraco" style={{ margin: "-6px 0 10px", fontSize: 13 }}>
              Ao salvar, o desconto vale para as próximas mensalidades e para as que estão em aberto e ainda não venceram.
            </p>
          )}
          <div className="campos">
            <div className="campo">
              <label htmlFor="desconto_tipo">Tipo</label>
              <select id="desconto_tipo" name="desconto_tipo" defaultValue={valores.desconto.tipo} disabled={dis}>
                <option value="">Sem desconto</option>
                {TIPOS_DESCONTO.map((t) => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}
              </select>
            </div>
            <div className={`campo ${marcado("desconto_valor") ? "erro" : ""}`}>
              <label htmlFor="desconto_valor">Valor</label>
              <input id="desconto_valor" name="desconto_valor" defaultValue={valores.desconto.valor} inputMode="decimal" disabled={dis} />
            </div>
            <div className="campo l2">
              <label htmlFor="desconto_motivo">Motivo <span className="opc">(opcional)</span></label>
              <input id="desconto_motivo" name="desconto_motivo" defaultValue={valores.desconto.motivo} disabled={dis} placeholder="Ex.: irmã matriculada" />
            </div>
          </div>
        </div>
      )}

      {ativo && (
        <div className="rodape-form">
          <span className="fraco">Os campos obrigatórios são conferidos ao salvar.</span>
          {!novo && <button type="button" className="botao discreto" onClick={cancelar}>Cancelar</button>}
          <button className="botao principal" disabled={enviando}>{enviando ? "Salvando…" : novo ? "Cadastrar atleta" : "Salvar cadastro"}</button>
        </div>
      )}
    </form>
  );
}
