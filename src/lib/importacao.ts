/**
 * Importação das planilhas do Google Forms (CLAUDE.md, seção 7).
 * Funções puras: sugerem a ligação das colunas e transformam cada linha em dados para gravar.
 * Nada aqui grava no banco.
 */
import { lerValorCampo, type CampoDefinicao } from "./campos";
import { lerCpf, limparTexto, normalizar, normalizarCelular } from "./normalizacao";

// ---------------------------------------------------------------------------
// Ligação das colunas
// ---------------------------------------------------------------------------

export const DESTINOS_RESPONSAVEIS = [
  { valor: "pai.nome", rotulo: "Pai: nome" },
  { valor: "pai.cpf", rotulo: "Pai: CPF" },
  { valor: "pai.celular", rotulo: "Pai: celular" },
  { valor: "pai.email", rotulo: "Pai: e-mail" },
  { valor: "mae.nome", rotulo: "Mãe: nome" },
  { valor: "mae.cpf", rotulo: "Mãe: CPF" },
  { valor: "mae.celular", rotulo: "Mãe: celular" },
  { valor: "mae.email", rotulo: "Mãe: e-mail" },
  { valor: "financeiro", rotulo: "Responsável financeiro" },
];

/** Perguntas que nunca são importadas (decisão do clube, seção 6.3). */
export function perguntaProibida(pergunta: string): boolean {
  const n = normalizarPergunta(pergunta);
  return /\bSAUDE\b/.test(n) || (/\bFOTO\b/.test(n) && /\bDOCUMENTO\b/.test(n)) || /\bIDENTIDADE\b/.test(n);
}

/** Texto da pergunta normalizado para comparar ("Nome do pai:" → "NOME DO PAI"). */
export function normalizarPergunta(pergunta: string): string {
  return normalizar(pergunta).replace(/[:?.!*]/g, " ").replace(/\s+/g, " ").trim();
}

const REGRAS: [RegExp, string][] = [
  [/^CARIMBO DE DATA/, "ignorar"],
  [/\bTURMA\b/, "campo:turma"],
  [/^NOME (COMPLETO )?D[OA] (ALUN[OA]|ATLETA)\b|^NOME COMPLETO$|^NOME$/, "campo:nome"],
  [/DATA DE NASCIMENTO/, "campo:data_nascimento"],
  [/^ALTURA/, "campo:altura"],
  [/^CPF( D[OA] (ALUN[OA]|ATLETA))?$/, "campo:cpf"],
  [/^(CELULAR|TELEFONE|WHATSAPP) D[OA] (ALUN[OA]|ATLETA)/, "campo:celular"],
  [/^ESCOLA/, "campo:escola"],
  [/^SERIE|^ANO ESCOLAR/, "campo:serie"],
  [/^TURNO/, "campo:turno"],
  [/^ENDERECO/, "campo:endereco"],
  [/ESCOLINHA|OUTRO CLUBE|CLUBE ANTERIOR/, "campo:clube_anterior"],
  [/^NOME D[OA] PAI\b/, "pai.nome"],
  [/^CPF D[OA] PAI\b/, "pai.cpf"],
  [/^(CELULAR|TELEFONE|WHATSAPP) D[OA] PAI\b/, "pai.celular"],
  [/^E ?-? ?MAIL D[OA] PAI\b/, "pai.email"],
  [/^NOME DA MAE\b/, "mae.nome"],
  [/^CPF DA MAE\b/, "mae.cpf"],
  [/^(CELULAR|TELEFONE|WHATSAPP) DA MAE\b/, "mae.celular"],
  [/^E ?-? ?MAIL DA MAE\b/, "mae.email"],
  [/RESPONSAVEL FINANCEIRO/, "financeiro"],
];

/**
 * Sugere o destino de uma coluna: primeiro a ligação salva para o núcleo, depois as regras
 * conhecidas do formulário, depois um campo com o mesmo nome. Senão, "Não importar".
 */
export function sugerirDestino(pergunta: string, campos: Pick<CampoDefinicao, "chave" | "rotulo" | "ativo">[], salvos: Record<string, string> = {}): string {
  if (perguntaProibida(pergunta)) return "ignorar";
  const n = normalizarPergunta(pergunta);
  const ativos = new Set(campos.filter((c) => c.ativo).map((c) => `campo:${c.chave}`));
  const valido = (d: string) => !d.startsWith("campo:") || ativos.has(d);
  if (salvos[n] && valido(salvos[n])) return salvos[n];
  for (const [regra, destino] of REGRAS) if (regra.test(n) && valido(destino)) return destino;
  const campo = campos.find((c) => c.ativo && normalizarPergunta(c.rotulo) === n);
  return campo ? `campo:${campo.chave}` : "ignorar";
}

// ---------------------------------------------------------------------------
// Responsável financeiro (texto livre)
// ---------------------------------------------------------------------------

type Pessoa = { nome?: string | null } | null | undefined;

function primeiroNome(nome: string | null | undefined) {
  return normalizar(nome).split(" ")[0] ?? "";
}

/** Interpreta "pai", "a mãe", "Maria", "Maria Silva"... Devolve null quando não dá para decidir. */
export function interpretarFinanceiro(texto: string | null | undefined, pai: Pessoa, mae: Pessoa): "pai" | "mae" | null {
  const n = normalizar(texto).replace(/[^A-Z ]/g, " ").replace(/\s+/g, " ").trim();
  if (!n) return null;
  if (/\b(AMBOS|OS DOIS|PAI E (A )?MAE|MAE E (O )?PAI|PAIS)\b/.test(n)) return null;
  const falaPai = /\b(PAI|PAPAI|GENITOR|PADRASTO)\b/.test(n);
  const falaMae = /\b(MAE|MAMAE|GENITORA|MADRASTA)\b/.test(n);
  if (falaPai && !falaMae) return "pai";
  if (falaMae && !falaPai) return "mae";
  if (falaPai && falaMae) return null;

  // Pelo nome: igual, contido, ou mesmo primeiro nome
  const combina = (p: Pessoa) => {
    const nome = normalizar(p?.nome);
    if (!nome) return false;
    return nome === n || nome.includes(n) || n.includes(nome) || primeiroNome(nome) === n.split(" ")[0];
  };
  const pPai = combina(pai);
  const pMae = combina(mae);
  if (pPai && !pMae) return "pai";
  if (pMae && !pPai) return "mae";
  return null;
}

// ---------------------------------------------------------------------------
// Processamento das linhas
// ---------------------------------------------------------------------------

export type Celula = string | number | boolean | Date | null | undefined;

export type ContextoImportacao = {
  cabecalho: string[];
  mapeamento: string[]; // destino de cada coluna
  campos: CampoDefinicao[]; // campos ativos que valem para o núcleo
  turmas: { id: string; nome: string }[]; // turmas em uso do núcleo
  nucleoNome: string;
  temporada: number;
  cpfsExistentes: Set<string>;
};

export type ItemImportacao = {
  linha: number;
  nome: string;
  cpf: string;
  acao: "criar" | "atualizar";
  avisos: string[];
  payload: Record<string, unknown>;
};

export type ProblemaImportacao = {
  linha: number;
  nome: string;
  motivos: string[];
  dados: Record<string, string>;
};

/** Converte a célula em texto (datas do Excel viram aaaa-mm-dd). */
export function celulaParaTexto(c: Celula): string {
  if (c === null || c === undefined) return "";
  if (c instanceof Date) {
    if (Number.isNaN(c.getTime())) return "";
    return `${c.getUTCFullYear()}-${String(c.getUTCMonth() + 1).padStart(2, "0")}-${String(c.getUTCDate()).padStart(2, "0")}`;
  }
  return limparTexto(String(c));
}

function acharTurma(texto: string, turmas: { id: string; nome: string }[]) {
  const n = normalizar(texto);
  if (!n) return null;
  return (
    turmas.find((t) => normalizar(t.nome) === n) ??
    // tolera complemento no formulário ("Mirim A - terças e quintas")
    turmas.find((t) => n.startsWith(normalizar(t.nome) + " ")) ??
    null
  );
}

export function processarLinhas(linhas: Celula[][], ctx: ContextoImportacao): { itens: ItemImportacao[]; problemas: ProblemaImportacao[] } {
  const itens: ItemImportacao[] = [];
  const problemas: ProblemaImportacao[] = [];
  const vistos = new Map<string, number>();
  const campoPorChave = new Map(ctx.campos.map((c) => [c.chave, c]));

  linhas.forEach((celulas, i) => {
    const linha = i + 2; // linha 1 é o cabeçalho
    const textos = ctx.cabecalho.map((_, j) => celulaParaTexto(celulas[j]));
    if (textos.every((t) => !t)) return; // linha vazia

    const dados: Record<string, string> = {};
    ctx.cabecalho.forEach((titulo, j) => {
      if (ctx.mapeamento[j] !== "ignorar" && !perguntaProibida(titulo)) dados[titulo] = textos[j];
    });

    const motivos: string[] = [];
    const avisos: string[] = [];
    const atleta: Record<string, unknown> = {};
    const extras: Record<string, unknown> = {};
    const resp: Record<"pai" | "mae", Record<string, string>> = { pai: {}, mae: {} };
    let turmaTexto = "";
    let financeiroTexto = "";

    ctx.mapeamento.forEach((destino, j) => {
      const valor = textos[j];
      if (destino === "ignorar" || perguntaProibida(ctx.cabecalho[j])) return;
      if (destino === "financeiro") { financeiroTexto = valor; return; }
      if (destino.startsWith("pai.") || destino.startsWith("mae.")) {
        const [quem, campo] = destino.split(".") as ["pai" | "mae", string];
        if (valor) resp[quem][campo] = valor;
        return;
      }
      const chave = destino.slice(6);
      if (chave === "turma") { turmaTexto = valor; return; }
      const campo = campoPorChave.get(chave);
      if (!campo || !valor) return; // célula vazia não apaga o que já existe
      const lido = lerValorCampo(campo, valor);
      if (lido.erro) {
        if (["nome", "cpf", "data_nascimento"].includes(chave)) motivos.push(lido.erro);
        else avisos.push(`${lido.erro} O campo ficou sem alteração.`);
        return;
      }
      if (campo.local === "atleta") atleta[chave] = lido.valor;
      else if (campo.local === "extra") extras[chave] = lido.valor;
    });

    const nome = String(atleta.nome ?? "");
    const cpf = String(atleta.cpf ?? "");
    if (!nome) motivos.push("Falta o nome da atleta.");
    if (!cpf && !motivos.some((m) => m.startsWith("CPF"))) motivos.push("Falta o CPF da atleta.");
    if (!atleta.data_nascimento && !motivos.some((m) => /data/i.test(m))) motivos.push("Falta a data de nascimento.");

    const turma = acharTurma(turmaTexto, ctx.turmas);
    if (!turmaTexto) motivos.push("Falta a turma.");
    else if (!turma) motivos.push(`Turma "${turmaTexto}" não existe no ${ctx.nucleoNome}.`);

    if (cpf) {
      const anterior = vistos.get(cpf);
      if (anterior) motivos.push(`CPF repetido na planilha (também na linha ${anterior}).`);
      else vistos.set(cpf, linha);
    }

    // Responsáveis
    const responsaveis: Record<string, unknown>[] = [];
    for (const quem of ["mae", "pai"] as const) {
      const r = resp[quem];
      const rotulo = quem === "pai" ? "Pai" : "Mãe";
      if (!Object.keys(r).length) continue;
      if (!r.nome) { avisos.push(`${rotulo} sem nome: os dados ${quem === "pai" ? "dele" : "dela"} não foram importados.`); continue; }
      const c = lerCpf(r.cpf);
      if (c.erro) avisos.push(`CPF ${quem === "pai" ? "do pai" : "da mãe"}: ${c.erro} Importado sem CPF.`);
      else if (!c.valor) avisos.push(`${rotulo} sem CPF: não dá para ligar irmãos pela mesma pessoa.`);
      responsaveis.push({
        nome: limparTexto(r.nome),
        cpf: c.valor ?? "",
        celular: normalizarCelular(r.celular) ?? "",
        email: (r.email ?? "").toLowerCase(),
        parentesco: quem,
        financeiro: false,
      });
    }
    if (!responsaveis.length) motivos.push("Nenhuma pessoa responsável com nome (pai ou mãe).");

    const decisao = interpretarFinanceiro(financeiroTexto, resp.pai.nome ? { nome: resp.pai.nome } : null, resp.mae.nome ? { nome: resp.mae.nome } : null);
    const escolhido = decisao ? responsaveis.find((r) => r.parentesco === decisao) : responsaveis.length === 1 && !financeiroTexto ? responsaveis[0] : undefined;
    if (escolhido) escolhido.financeiro = true;
    else if (responsaveis.length) {
      avisos.push(financeiroTexto
        ? `Responsável financeiro "${financeiroTexto}" não identificado: escolha na ficha da atleta.`
        : "Responsável financeiro não informado: escolha na ficha da atleta.");
    }

    if (motivos.length) {
      problemas.push({ linha, nome: nome || "(sem nome)", motivos, dados });
      return;
    }

    if (Object.keys(extras).length) atleta.dados_extras = extras;
    itens.push({
      linha,
      nome,
      cpf,
      acao: ctx.cpfsExistentes.has(cpf) ? "atualizar" : "criar",
      avisos,
      payload: {
        atleta,
        matricula: { temporada: ctx.temporada, turma_id: turma!.id },
        responsaveis,
        responsaveis_modo: "mesclar",
      },
    });
  });

  return { itens, problemas };
}

/** Índices das colunas a destacar, pelo texto do problema da linha. */
export function colunasComProblema(motivos: string[], mapeamento: string[]): number[] {
  const texto = motivos.join(" ").toLowerCase();
  const alvo: string[] = [];
  if (/cpf (com|repetido)|falta o cpf|dígito verificador/.test(texto) && !/cpf (do pai|da mãe)/.test(texto)) alvo.push("campo:cpf");
  if (texto.includes("turma")) alvo.push("campo:turma");
  if (texto.includes("nome da atleta")) alvo.push("campo:nome");
  if (texto.includes("data")) alvo.push("campo:data_nascimento");
  if (texto.includes("pessoa responsável")) alvo.push("pai.nome", "mae.nome");
  return mapeamento.flatMap((d, i) => (alvo.includes(d) ? [i] : []));
}
