/** Formatação no padrão brasileiro (CLAUDE.md, seção 12.5). */

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** 185 → "R$ 185,00". Vazio → "a definir". */
export function formatarReal(valor: number | string | null | undefined): string {
  if (valor === null || valor === undefined || valor === "") return "a definir";
  return moeda.format(Number(valor)).replace(/\u00a0/g, " ");
}

/** 185 → "185,00" (para preencher campos de formulário). Vazio → "". */
export function valorParaCampo(valor: number | string | null | undefined): string {
  if (valor === null || valor === undefined || valor === "") return "";
  return Number(valor).toFixed(2).replace(".", ",");
}

/**
 * Lê um valor em reais digitado pela pessoa: "185", "185,00", "1.234,56", "R$ 95,5".
 * Devolve o número, null se estiver vazio, ou NaN se não for um valor válido.
 */
export function lerValor(texto: string | null | undefined): number | null {
  const limpo = String(texto ?? "").replace(/R\$/gi, "").replace(/\s/g, "");
  if (!limpo) return null;
  let normal = limpo;
  if (normal.includes(",")) {
    // padrão brasileiro: ponto separa milhar, vírgula separa centavos
    normal = normal.replace(/\./g, "").replace(",", ".");
  }
  if (!/^\d+(\.\d{1,2})?$/.test(normal)) return NaN;
  return Math.round(Number(normal) * 100) / 100;
}

const NOMES_MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** [1,2,3,12] → "jan a mar, dez"; todos → "janeiro a dezembro". */
export function descreverMeses(meses: number[]): string {
  const ordenados = [...new Set(meses)].sort((a, b) => a - b);
  if (ordenados.length === 12) return "janeiro a dezembro";
  const faixas: string[] = [];
  let inicio = ordenados[0];
  let anterior = ordenados[0];
  for (const m of [...ordenados.slice(1), Infinity]) {
    if (m === anterior + 1) {
      anterior = m;
      continue;
    }
    if (inicio !== undefined) {
      faixas.push(inicio === anterior ? NOMES_MESES[inicio - 1] : `${NOMES_MESES[inicio - 1]} a ${NOMES_MESES[anterior - 1]}`);
    }
    inicio = m;
    anterior = m;
  }
  return faixas.join(", ");
}

export const MESES_CURTOS = NOMES_MESES;

/** Ano corrente no fuso do clube (America/Sao_Paulo). */
export function anoAtual(): number {
  return Number(new Intl.DateTimeFormat("en", { timeZone: "America/Sao_Paulo", year: "numeric" }).format(new Date()));
}
