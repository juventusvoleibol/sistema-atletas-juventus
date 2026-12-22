/** Competência = mês de referência da mensalidade, guardada como o dia 1º do mês (aaaa-mm-01). */

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** "2027-03-01" → "março de 2027" */
export function nomeCompetencia(iso: string): string {
  const [a, m] = iso.split("-").map(Number);
  return `${MESES[m - 1]} de ${a}`;
}

/** "2027-03-01" → "mar/27" */
export function competenciaCurta(iso: string): string {
  const [a, m] = iso.split("-").map(Number);
  return `${MESES[m - 1].slice(0, 3)}/${String(a).slice(2)}`;
}

/** Lê "2027-03" ou "2027-03-01" → "2027-03-01"; inválido → null. */
export function lerCompetencia(texto: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})/.exec(String(texto ?? ""));
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return null;
  return `${m[1]}-${m[2]}-01`;
}

/** Hoje no fuso do clube, como "aaaa-mm-dd". */
export function hojeIso(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

/**
 * Competência que o painel abre: o mês atual, se houver temporada cadastrada para este ano;
 * senão, o primeiro mês cobrado da próxima temporada.
 */
export function competenciaPadrao(temporadas: { ano: number; meses_cobrados: number[] }[], hoje = hojeIso()): string {
  const [ano, mes] = hoje.split("-").map(Number);
  const atual = temporadas.find((t) => t.ano === ano);
  if (atual) return `${ano}-${String(mes).padStart(2, "0")}-01`;
  const proxima = [...temporadas].filter((t) => t.ano > ano).sort((a, b) => a.ano - b.ano)[0];
  if (proxima) return `${proxima.ano}-${String(Math.min(...proxima.meses_cobrados)).padStart(2, "0")}-01`;
  return `${ano}-${String(mes).padStart(2, "0")}-01`;
}

/** Todos os meses cobrados das temporadas, em ordem. */
export function competenciasDisponiveis(temporadas: { ano: number; meses_cobrados: number[] }[]): string[] {
  return temporadas
    .flatMap((t) => [...t.meses_cobrados].sort((a, b) => a - b).map((m) => `${t.ano}-${String(m).padStart(2, "0")}-01`))
    .sort();
}

export const SITUACOES_COBRANCA: Record<string, { rotulo: string; classe: string }> = {
  paga: { rotulo: "Paga", classe: "pago" },
  em_aberto: { rotulo: "Em aberto", classe: "neutro" },
  em_atraso: { rotulo: "Em atraso", classe: "atraso" },
  a_conferir: { rotulo: "A conferir", classe: "conferir" },
  isenta: { rotulo: "Isenta", classe: "neutro" },
  cancelada: { rotulo: "Cancelada", classe: "neutro" },
};

export const FORMAS_PAGAMENTO: Record<string, string> = {
  pix: "Pix",
  dinheiro: "Dinheiro",
  transferencia: "Transferência",
  outro: "Outro",
  boleto: "Boleto",
};
