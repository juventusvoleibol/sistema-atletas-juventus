/**
 * Leitura do relatório "Títulos por Período – Liquidação e baixa" do Sicoobnet (CLAUDE.md, 9.2).
 * Funções puras: transformam as linhas da planilha (ou o texto do PDF, com posições) em boletos.
 * Nada aqui grava no banco. Roda no navegador e nos testes.
 */
import { normalizar } from "./normalizacao";

export type Classificacao = "pago" | "baixa_prazo" | "cancelado" | "nao_classificado";

export type BoletoLido = {
  linha: number; // linha do arquivo (planilha) ou da página (PDF), para mostrar ao financeiro
  grupoCodigo: number | null;
  grupoTitulo: string;
  classificacao: Classificacao;
  sacado: string;
  nossoNumero: string;
  seuNumero: string | null;
  valor: number | null;
  valorCobrado: number | null;
  valorMora: number | null;
  valorDesconto: number | null;
  valorAcrescimos: number | null;
  vencimento: string | null; // aaaa-mm-dd
  dataLiquidacao: string | null;
  dataCredito: string | null;
  dataLimite: string | null;
};

export type GrupoLido = {
  codigo: number | null;
  titulo: string;
  classificacao: Classificacao;
  boletos: BoletoLido[];
  /** Totais impressos no próprio relatório, quando existem: servem para conferir a leitura. */
  totalValor: number | null;
  totalRegistros: number | null;
};

export type RelatorioLido = {
  formato: "planilha" | "pdf";
  periodoIni: string | null;
  periodoFim: string | null;
  cabecalho: Record<string, string>;
  grupos: GrupoLido[];
  problemas: { linha: number; texto: string; motivo: string }[];
};

// ---------------------------------------------------------------------------
// Classificação dos grupos
// ---------------------------------------------------------------------------

const CODIGOS: Record<number, Classificacao> = { 58: "pago", 68: "pago", 215: "pago", 11: "baixa_prazo", 82: "cancelado" };

export function classificarGrupo(codigo: number | null, titulo: string): Classificacao {
  if (codigo !== null && CODIGOS[codigo]) return CODIGOS[codigo];
  const t = normalizar(titulo);
  if (/DECURSO/.test(t)) return "baixa_prazo";
  if (/PEDIDO.*CEDENTE|CEDENTE.*PEDIDO/.test(t)) return "cancelado";
  if (/LIQUIDACAO/.test(t)) return "pago";
  return "nao_classificado";
}

export const ROTULOS_CLASSIFICACAO: Record<Classificacao, string> = {
  pago: "Pagos",
  baixa_prazo: "Baixados por prazo (venceram sem pagamento)",
  cancelado: "Cancelados pelo clube",
  nao_classificado: "Não classificados",
};

// ---------------------------------------------------------------------------
// Leitura de valores
// ---------------------------------------------------------------------------

const RE_DATA = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const RE_DINHEIRO = /^-?(\d{1,3}(\.\d{3})*|\d+),\d{2}$/;
const RE_NOSSO = /^\d{1,15}-[\dXx]$/;
const RE_GRUPO = /^(\d{1,4})\s*[-–]\s*([A-ZÀ-Úa-zà-ú].{3,})$/;

/** "15/12/2026" ou data do Excel → "2026-12-15"; inválida → null. */
export function lerDataRelatorio(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return `${v.getUTCFullYear()}-${String(v.getUTCMonth() + 1).padStart(2, "0")}-${String(v.getUTCDate()).padStart(2, "0")}`;
  }
  if (typeof v === "number" && v > 20000 && v < 80000) {
    const d = new Date(Math.round((v - 25569) * 86400000));
    return lerDataRelatorio(d);
  }
  const t = String(v ?? "").trim().slice(0, 10);
  const m = RE_DATA.exec(t);
  if (m) {
    const [d, mes, a] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (mes < 1 || mes > 12 || d < 1 || d > 31) return null;
    return `${a}-${m[2]}-${m[1]}`;
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : null;
}

/** "1.234,56", "135,00", 135 → número; vazio → null; inválido → NaN. */
export function lerDinheiro(v: unknown): number | null {
  if (typeof v === "number") return Math.round(v * 100) / 100;
  const t = String(v ?? "").replace(/R\$/gi, "").replace(/\s/g, "");
  if (!t || t === "-") return null;
  if (RE_DINHEIRO.test(t)) return Math.round(Number(t.replace(/\./g, "").replace(",", ".")) * 100) / 100;
  if (/^-?\d+(\.\d{1,2})?$/.test(t)) return Math.round(Number(t) * 100) / 100;
  return NaN;
}

const texto = (v: unknown) => (v instanceof Date ? lerDataRelatorio(v) ?? "" : String(v ?? "")).replace(/\s+/g, " ").trim();

// ---------------------------------------------------------------------------
// Colunas
// ---------------------------------------------------------------------------

export type Coluna =
  | "sacado" | "nossoNumero" | "seuNumero" | "valor" | "dataLiquidacao" | "dataCredito"
  | "valorMora" | "valorDesconto" | "valorAcrescimos" | "vencimento" | "valorCobrado" | "dataLimite";

/** Reconhece o título de uma coluna do relatório, tolerante a abreviações e acentos. */
export function reconhecerColuna(titulo: string): Coluna | null {
  const t = normalizar(titulo).replace(/\bVLR\b\.?/g, "VALOR").replace(/\bDT\b\.?/g, "DATA").replace(/[.()$:/]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;
  if (/SACADO|PAGADOR/.test(t)) return "sacado";
  if (/NOSSO/.test(t)) return "nossoNumero";
  if (/SEU N/.test(t)) return "seuNumero";
  if (/PREVISAO|CREDITO/.test(t)) return "dataCredito";
  if (/LIMITE/.test(t)) return "dataLimite";
  if (/VENCIMENTO|^VENC\b/.test(t)) return "vencimento";
  if (/LIQUID|DATA BAIXA|^BAIXA$/.test(t) && !/VALOR/.test(t)) return "dataLiquidacao";
  if (/MORA|JUROS/.test(t)) return "valorMora";
  if (/DESC/.test(t)) return "valorDesconto";
  if (/ACRESC|OUTROS/.test(t)) return "valorAcrescimos";
  if (/COBRADO|BAIXADO|PAGO/.test(t)) return "valorCobrado";
  if (/^VALOR( R)?$|^VALOR DO TITULO|^VALOR NOMINAL/.test(t)) return "valor";
  return null;
}

function novoBoleto(linha: number, grupo: GrupoLido): BoletoLido {
  return {
    linha, grupoCodigo: grupo.codigo, grupoTitulo: grupo.titulo, classificacao: grupo.classificacao,
    sacado: "", nossoNumero: "", seuNumero: null, valor: null, valorCobrado: null, valorMora: null, valorDesconto: null,
    valorAcrescimos: null, vencimento: null, dataLiquidacao: null, dataCredito: null, dataLimite: null,
  };
}

function preencher(b: BoletoLido, col: Coluna, valor: unknown) {
  const t = texto(valor);
  switch (col) {
    case "sacado": b.sacado = b.sacado ? `${b.sacado} ${t}`.trim() : t; break;
    case "nossoNumero": b.nossoNumero = t.replace(/\s/g, ""); break;
    case "seuNumero": b.seuNumero = t || null; break;
    case "vencimento": case "dataLiquidacao": case "dataCredito": case "dataLimite":
      b[col] = lerDataRelatorio(valor); break;
    default: {
      const n = lerDinheiro(valor);
      b[col] = n === null || Number.isNaN(n) ? null : n;
    }
  }
}

/** Motivo pelo qual o boleto não pode ser gravado (ou null se está completo). */
export function problemaDoBoleto(b: BoletoLido): string | null {
  if (!b.nossoNumero) return "sem Nosso Número";
  if (!b.sacado) return "sem Sacado";
  if (b.valor === null && b.valorCobrado === null) return "sem valor";
  if (!b.dataLiquidacao) return "sem data de liquidação ou baixa";
  if (b.classificacao === "pago" && !b.vencimento) return "sem vencimento (o vencimento define o mês pago)";
  return null;
}

function novoGrupo(codigo: number | null, titulo: string): GrupoLido {
  return { codigo, titulo, classificacao: classificarGrupo(codigo, titulo), boletos: [], totalValor: null, totalRegistros: null };
}

const RE_ROTULOS = /(Cedente|Tipo (?:de )?Consulta|Data Inicial|Data Final|Conta Corrente|C[óo]d(?:igo)?\.? (?:do )?Contrato|Per[íi]odo)\s*:/gi;
const NOMES_ROTULOS: [RegExp, string][] = [
  [/^CEDENTE/, "Cedente"], [/^TIPO/, "Tipo de consulta"], [/^CONTA/, "Conta corrente"], [/CONTRATO/, "Contrato"],
];

/** Lê o cabeçalho ("Cedente: …", "Data Inicial: 30/11/2026", "Data Final: …", "Período: … a …"). */
function lerCabecalho(linhaTexto: string, rel: RelatorioLido) {
  const partes = linhaTexto.split(RE_ROTULOS);
  for (let i = 1; i < partes.length; i += 2) {
    const rotulo = normalizar(partes[i]);
    const valor = (partes[i + 1] ?? "").trim();
    const datas = valor.match(/\d{2}\/\d{2}\/\d{4}/g) ?? [];
    if (rotulo === "DATA INICIAL" && datas[0]) rel.periodoIni ??= lerDataRelatorio(datas[0]);
    else if (rotulo === "DATA FINAL" && datas[0]) rel.periodoFim ??= lerDataRelatorio(datas[0]);
    else if (/^PERIODO/.test(rotulo) && datas.length >= 2) { rel.periodoIni ??= lerDataRelatorio(datas[0]); rel.periodoFim ??= lerDataRelatorio(datas[1]); }
    else {
      const nome = NOMES_ROTULOS.find(([re]) => re.test(rotulo))?.[1];
      if (nome && valor && !rel.cabecalho[nome]) rel.cabecalho[nome] = valor;
    }
  }
}

/** Linha de total do grupo: "Total: 3.450,00  Registros: 25" (em qualquer ordem). */
function lerTotal(celulas: string[], grupo: GrupoLido) {
  const partes = celulas.join(" ");
  const dinheiro = partes.match(/(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}/g);
  if (dinheiro?.length) grupo.totalValor = lerDinheiro(dinheiro[0]);
  const semDinheiro = partes.replace(/(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}/g, " ");
  const inteiros = semDinheiro.match(/\b\d{1,5}\b/g);
  if (inteiros?.length) grupo.totalRegistros = Number(inteiros[inteiros.length - 1]);
}

const ehLinhaTotal = (t: string) => /^TOTA(L|IS)\b|\bTOTAL DE (REGISTROS|TITULOS|VALOR)|QTDE?\.? (DE )?(REGISTROS|TITULOS)/.test(normalizar(t));

// ---------------------------------------------------------------------------
// Planilha (Excel ou CSV)
// ---------------------------------------------------------------------------

/**
 * Lê as linhas da planilha exportada do Sicoobnet.
 * Procura a linha de títulos (Sacado, Nosso Número...), acompanha os títulos dos grupos
 * ("58 - LIQUIDAÇÃO - VIA COMPENSAÇÃO") e os totais. Também aceita o grupo numa coluna própria.
 */
export function lerPlanilhaSicoob(linhas: unknown[][]): RelatorioLido {
  const rel: RelatorioLido = { formato: "planilha", periodoIni: null, periodoFim: null, cabecalho: {}, grupos: [], problemas: [] };
  let colunas: (Coluna | "grupo" | null)[] | null = null;
  let grupo: GrupoLido | null = null;

  linhas.forEach((linhaBruta, i) => {
    const celulas = linhaBruta.map(texto);
    const preenchidas = celulas.filter(Boolean);
    if (!preenchidas.length) return;
    const junto = preenchidas.join(" ");

    if (!colunas) {
      const reconhecidas = celulas.map((c) => (/^(SITUACAO|MOVIMENTO|OCORRENCIA|GRUPO|TIPO)\b/.test(normalizar(c)) ? "grupo" : reconhecerColuna(c)));
      if (reconhecidas.includes("sacado") && reconhecidas.includes("nossoNumero")) { colunas = reconhecidas; return; }
      lerCabecalho(junto, rel);
      const g = RE_GRUPO.exec(preenchidas[0]);
      if (g) { grupo = novoGrupo(Number(g[1]), g[2].trim()); rel.grupos.push(grupo); }
      return;
    }

    // título de grupo numa linha só
    const g = preenchidas.length <= 2 ? RE_GRUPO.exec(preenchidas[0]) : null;
    if (g && !RE_NOSSO.test(preenchidas[0])) { grupo = novoGrupo(Number(g[1]), g[2].trim()); rel.grupos.push(grupo); return; }
    if (ehLinhaTotal(junto)) { if (grupo) lerTotal(preenchidas, grupo); return; }
    // títulos repetidos (planilha com vários blocos)
    if (celulas.some((c) => reconhecerColuna(c) === "nossoNumero") && celulas.some((c) => reconhecerColuna(c) === "sacado")) return;

    // grupo vindo de uma coluna própria
    const iGrupo = colunas.indexOf("grupo");
    if (iGrupo >= 0 && celulas[iGrupo]) {
      const gc = RE_GRUPO.exec(celulas[iGrupo]);
      const codigo = gc ? Number(gc[1]) : null;
      const titulo = gc ? gc[2].trim() : celulas[iGrupo];
      if (!grupo || grupo.titulo !== titulo) {
        grupo = rel.grupos.find((x) => x.titulo === titulo) ?? null;
        if (!grupo) { grupo = novoGrupo(codigo, titulo); rel.grupos.push(grupo); }
      }
    }
    if (!grupo) { grupo = novoGrupo(null, "Sem grupo no relatório"); rel.grupos.push(grupo); }

    const b = novoBoleto(i + 1, grupo);
    colunas.forEach((col, c) => { if (col && col !== "grupo") preencher(b, col, linhaBruta[c]); });
    if (!b.nossoNumero && !b.sacado) return; // linha de texto solta
    const problema = problemaDoBoleto(b);
    if (problema) rel.problemas.push({ linha: i + 1, texto: junto.slice(0, 160), motivo: problema });
    else grupo.boletos.push(b);
  });

  if (!colunas) rel.problemas.push({ linha: 0, texto: "", motivo: "Não encontrei a linha de títulos (Sacado, Nosso Número…). Confira se é o relatório “Títulos por Período – Liquidação e baixa”." });
  rel.grupos = rel.grupos.filter((g) => g.boletos.length || g.totalRegistros);
  return rel;
}

// ---------------------------------------------------------------------------
// PDF (formato de reserva)
// ---------------------------------------------------------------------------

export type ItemPdf = { x: number; y: number; largura: number; texto: string };
export type LinhaPdf = { pagina: number; y: number; itens: ItemPdf[] };

/** Junta os pedaços de texto do PDF em linhas, pela altura (y). */
export function agruparLinhasPdf(paginas: ItemPdf[][], tolerancia = 2.5): LinhaPdf[] {
  const saida: LinhaPdf[] = [];
  paginas.forEach((itens, p) => {
    const ordenados = itens.filter((i) => i.texto.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
    const linhas: LinhaPdf[] = [];
    for (const item of ordenados) {
      const l = linhas.find((x) => Math.abs(x.y - item.y) <= tolerancia);
      if (l) l.itens.push(item); else linhas.push({ pagina: p + 1, y: item.y, itens: [item] });
    }
    linhas.forEach((l) => l.itens.sort((a, b) => a.x - b.x));
    saida.push(...linhas);
  });
  return saida;
}

type Tipo = "nosso" | "data" | "dinheiro" | "seu" | "texto";
function tipoDoItem(t: string): Tipo {
  const s = t.trim();
  if (RE_NOSSO.test(s)) return "nosso";
  if (RE_DATA.test(s)) return "data";
  if (RE_DINHEIRO.test(s)) return "dinheiro";
  if (/^[A-Z]{3,}[-\s]?\d{1,3}$/i.test(s)) return "seu";
  return "texto";
}

/**
 * Lê o relatório em PDF. A ordem dos pedaços de texto muda de uma linha para outra,
 * então cada valor é ligado à coluna pela posição na página (x), usando a linha de títulos
 * (que se repete em cada grupo e pode ocupar duas ou três alturas: "Dt. Limite / Pgto").
 * O sacado longo quebra em duas linhas, acima e abaixo da altura dos números: esses pedaços
 * são juntados ao boleto mais próximo.
 * Sem linha de títulos, usa o tipo do valor (data, dinheiro, número) e a ordem da esquerda para a direita.
 */
export function lerPdfSicoob(linhas: LinhaPdf[]): RelatorioLido {
  const rel: RelatorioLido = { formato: "pdf", periodoIni: null, periodoFim: null, cabecalho: {}, grupos: [], problemas: [] };
  let titulos: { col: Coluna; centro: number }[] = [];
  let grupo: GrupoLido | null = null;
  let anterior: { itens: ItemPdf[]; cols: { col: Coluna | null; centro: number }[] } | null = null;
  const candidatos: { b: BoletoLido; grupo: GrupoLido; pagina: number; y: number; limiteSacado: number; junto: string }[] = [];
  const soltas: { pagina: number; y: number; itens: ItemPdf[] }[] = [];
  const adicionarTitulos = (cols: { col: Coluna | null; centro: number }[]) => {
    for (const c of cols) if (c.col && !titulos.some((t) => t.col === c.col)) titulos.push(c as { col: Coluna; centro: number });
  };

  for (const l of linhas) {
    // quebra itens que juntaram vários valores ("135,00   10/12/2026")
    const itens: ItemPdf[] = l.itens.flatMap((it) => {
      const partes = it.texto.trim().split(/\s{2,}/);
      if (partes.length === 1) return [it];
      const passo = it.largura / partes.length;
      return partes.map((p, k) => ({ ...it, x: it.x + passo * k, largura: passo, texto: p }));
    });
    const junto = itens.map((i) => i.texto.trim()).join(" ").trim();
    if (!junto) continue;
    const n = normalizar(junto);
    const cols = itens.map((i) => ({ col: reconhecerColuna(i.texto), centro: i.x + i.largura / 2 }));
    const soTexto = itens.every((i) => tipoDoItem(i.texto) === "texto");

    // linha de títulos (repete em cada grupo); a linha logo acima pode ter a parte de cima dos títulos
    if (/SACADO|PAGADOR/.test(n) && /NOSSO/.test(n)) {
      titulos = cols.filter((c): c is { col: Coluna; centro: number } => c.col !== null);
      if (anterior) adicionarTitulos(anterior.cols);
      anterior = null;
      continue;
    }
    const g = RE_GRUPO.exec(junto);
    if (g && soTexto) {
      grupo = novoGrupo(Number(g[1]), g[2].trim()); rel.grupos.push(grupo); anterior = null; continue;
    }
    if (ehLinhaTotal(junto)) { if (grupo) lerTotal([junto], grupo); anterior = null; continue; }

    const temNosso = itens.some((i) => tipoDoItem(i.texto) === "nosso");
    if (!temNosso) {
      if (!rel.grupos.length) lerCabecalho(junto, rel);
      if (soTexto) {
        if (titulos.length && cols.some((c) => c.col)) adicionarTitulos(cols); // parte de baixo dos títulos ("Acresc.")
        soltas.push({ pagina: l.pagina, y: l.y, itens });
        anterior = { itens, cols };
      }
      continue;
    }
    anterior = null;
    if (!grupo) { grupo = novoGrupo(null, "Sem grupo no relatório"); rel.grupos.push(grupo); }

    const b = novoBoleto(l.pagina, grupo);
    const nosso = itens.find((i) => tipoDoItem(i.texto) === "nosso")!;
    const tSacado = titulos.find((t) => t.col === "sacado");
    const tNosso = titulos.find((t) => t.col === "nossoNumero");
    const limiteSacado = tSacado && tNosso ? (tSacado.centro + tNosso.centro) / 2 : nosso.x;
    if (titulos.length >= 4) {
      for (const it of itens) {
        const centro = it.x + it.largura / 2;
        const tipo = tipoDoItem(it.texto);
        if (tipo === "texto" && it.x < limiteSacado) { preencher(b, "sacado", it.texto); continue; }
        // só colunas compatíveis com o tipo do valor
        const aceita = titulos.filter((t) =>
          tipo === "nosso" ? t.col === "nossoNumero"
          : tipo === "data" ? ["vencimento", "dataLiquidacao", "dataCredito", "dataLimite"].includes(t.col)
          : tipo === "dinheiro" ? ["valor", "valorCobrado", "valorMora", "valorDesconto", "valorAcrescimos"].includes(t.col)
          : tipo === "seu" ? t.col === "seuNumero" || t.col === "sacado"
          : t.col === "sacado" || t.col === "seuNumero");
        const alvo = aceita.sort((a, z) => Math.abs(a.centro - centro) - Math.abs(z.centro - centro))[0];
        if (alvo) preencher(b, alvo.col, it.texto);
      }
    } else {
      const datas = itens.filter((i) => tipoDoItem(i.texto) === "data");
      const valores = itens.filter((i) => tipoDoItem(i.texto) === "dinheiro");
      for (const it of itens) {
        const tipo = tipoDoItem(it.texto);
        if (tipo === "nosso") preencher(b, "nossoNumero", it.texto);
        else if (tipo === "seu") preencher(b, "seuNumero", it.texto);
        else if (tipo === "texto") preencher(b, "sacado", it.texto);
      }
      // ordem das colunas no relatório: Dt. Previsão Crédito, Vencimento, Dt. Limite Pgto, …, Dt. Liquid./Baixa
      const ordemDatas: Coluna[] = datas.length >= 3 ? ["dataCredito", "vencimento", "dataLiquidacao"] : ["vencimento", "dataLiquidacao"];
      ordemDatas.forEach((c, k) => datas[k] && preencher(b, c, datas[k].texto));
      const ordemValores: Coluna[] = valores.length >= 5
        ? ["valor", "valorMora", "valorDesconto", "valorAcrescimos", "valorCobrado"]
        : ["valor", "valorCobrado"];
      ordemValores.forEach((c, k) => valores[k] && preencher(b, c, valores[k].texto));
    }
    candidatos.push({ b, grupo, pagina: l.pagina, y: l.y, limiteSacado, junto });
  }

  // pedaços do sacado que quebraram de linha: vão para o boleto mais próximo na mesma página
  const distanciaMax = (() => {
    const passos: number[] = [];
    for (let i = 1; i < candidatos.length; i++) {
      if (candidatos[i].pagina === candidatos[i - 1].pagina) passos.push(Math.abs(candidatos[i - 1].y - candidatos[i].y));
    }
    passos.sort((a, z) => a - z);
    const mediana = passos.length ? passos[Math.floor(passos.length / 2)] : 28;
    return Math.min(16, mediana * 0.45);
  })();
  const pedacos = new Map<(typeof candidatos)[number], { y: number; texto: string }[]>();
  for (const s of soltas) {
    const perto = candidatos.filter((c) => c.pagina === s.pagina && Math.abs(c.y - s.y) <= distanciaMax)
      .sort((a, z) => Math.abs(a.y - s.y) - Math.abs(z.y - s.y))[0];
    if (!perto) continue;
    const texto = s.itens.filter((i) => i.x < perto.limiteSacado).map((i) => i.texto.trim()).join(" ").trim();
    if (!texto) continue;
    pedacos.set(perto, [...(pedacos.get(perto) ?? []), { y: s.y, texto }]);
  }
  for (const c of candidatos) {
    const extra = pedacos.get(c);
    if (extra) {
      // de cima para baixo; o pedaço na altura dos números (se houver) fica na ordem certa
      const todos = [...extra, ...(c.b.sacado ? [{ y: c.y, texto: c.b.sacado }] : [])].sort((a, z) => z.y - a.y);
      c.b.sacado = todos.map((t) => t.texto).join(" ").replace(/\s+/g, " ").trim();
    }
    const problema = problemaDoBoleto(c.b);
    if (problema) rel.problemas.push({ linha: c.pagina, texto: c.junto.slice(0, 160), motivo: `${problema} (página ${c.pagina})` });
    else c.grupo.boletos.push(c.b);
  }

  if (!rel.grupos.some((x) => x.boletos.length)) {
    rel.problemas.push({ linha: 0, texto: "", motivo: "Não encontrei boletos neste PDF. Confira se é o relatório “Títulos por Período – Liquidação e baixa” (e não uma imagem escaneada)." });
  }
  rel.grupos = rel.grupos.filter((g) => g.boletos.length || g.totalRegistros);
  return rel;
}

// ---------------------------------------------------------------------------
// Conferência e resumo
// ---------------------------------------------------------------------------

export type ConferenciaGrupo = { lidos: number; valorLido: number; confere: boolean | null; motivo: string | null };

/** Compara o que foi lido com os totais impressos no relatório (quando há). */
export function conferirGrupo(g: GrupoLido): ConferenciaGrupo {
  const lidos = g.boletos.length;
  const somaValor = Math.round(g.boletos.reduce((t, b) => t + (b.valor ?? 0), 0) * 100) / 100;
  const somaCobrado = Math.round(g.boletos.reduce((t, b) => t + (b.valorCobrado ?? b.valor ?? 0), 0) * 100) / 100;
  if (g.totalRegistros === null && g.totalValor === null) return { lidos, valorLido: somaValor, confere: null, motivo: null };
  const motivos: string[] = [];
  if (g.totalRegistros !== null && g.totalRegistros !== lidos) motivos.push(`o relatório diz ${g.totalRegistros} registros e foram lidos ${lidos}`);
  if (g.totalValor !== null && Math.abs(g.totalValor - somaValor) > 0.009 && Math.abs(g.totalValor - somaCobrado) > 0.009) {
    motivos.push(`o total do relatório é ${g.totalValor.toFixed(2).replace(".", ",")} e a soma lida é ${somaValor.toFixed(2).replace(".", ",")}`);
  }
  return { lidos, valorLido: somaValor, confere: motivos.length === 0, motivo: motivos.join("; ") || null };
}

/** Todos os boletos do relatório, e quantos repetem o mesmo Nosso Número + data no próprio arquivo. */
export function boletosDoRelatorio(rel: RelatorioLido): BoletoLido[] {
  const vistos = new Set<string>();
  const saida: BoletoLido[] = [];
  for (const g of rel.grupos) for (const b of g.boletos) {
    const chave = chaveBoleto(b);
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push(b);
  }
  return saida;
}

export const chaveBoleto = (b: { nossoNumero: string; dataLiquidacao: string | null }) => `${b.nossoNumero}|${b.dataLiquidacao}`;
