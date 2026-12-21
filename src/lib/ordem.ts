/**
 * Ordem de exibição (pedido do dono): sempre do maior para o menor.
 * - Núcleos: pela mensalidade da temporada, da maior para a menor ("a definir" no fim).
 * - Turmas: pela categoria do nome, da mais velha para a mais nova (Infanto → Mini baby).
 */

const CATEGORIAS = ["infanto", "infantil", "mirim", "pre mirim", "mini", "mini baby"];

function semAcento(t: string) {
  return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Posição da turma pela categoria mais velha que aparece no nome (menor = mais velha). */
export function pesoTurma(nome: string): number {
  const n = semAcento(nome);
  if (/\bmini baby\b/.test(n)) return 5;
  if (/\bpre[ -]?mirim\b/.test(n)) return 3;
  for (const [i, c] of CATEGORIAS.entries()) {
    if (c === "pre mirim" || c === "mini baby") continue;
    if (new RegExp(`\\b${c}\\b`).test(n)) return i;
  }
  return CATEGORIAS.length;
}

export function ordenarTurmas<T extends { nome: string }>(turmas: T[]): T[] {
  return [...turmas].sort((a, b) => pesoTurma(a.nome) - pesoTurma(b.nome) || a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
}

export function ordenarNucleosPorPreco<T extends { nome: string }>(nucleos: T[], preco: (n: T) => number | null): T[] {
  return [...nucleos].sort((a, b) => {
    const pa = preco(a);
    const pb = preco(b);
    if (pa === null && pb !== null) return 1;
    if (pb === null && pa !== null) return -1;
    return (pb ?? 0) - (pa ?? 0) || a.nome.localeCompare(b.nome, "pt-BR");
  });
}
