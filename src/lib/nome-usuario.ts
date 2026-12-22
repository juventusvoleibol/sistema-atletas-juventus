/** Nome de usuário para entrar no sistema: "nome.sobrenome" (minúsculas, sem acento, sem espaços). */

const LIGACOES = new Set(["de", "da", "do", "das", "dos", "e"]);

/** Deixa no formato aceito: "Carlos Tiggemann" → "carlos.tiggemann"; "ANA  Júlia" → "ana.julia". */
export function normalizarUsuario(texto: string): string {
  return texto
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, ".")
    .replace(/\.{2,}/g, ".")
    .replace(/^\.|\.$/g, "");
}

/** Sugestão a partir do nome completo: primeiro nome + último sobrenome ("Carlos Leandro Tiggemann" → "carlos.tiggemann"). */
export function sugerirUsuario(nome: string): string {
  const partes = normalizarUsuario(nome).split(".").filter((p) => p && !LIGACOES.has(p));
  if (!partes.length) return "";
  return partes.length === 1 ? partes[0] : `${partes[0]}.${partes[partes.length - 1]}`;
}

export const USUARIO_VALIDO = /^[a-z0-9]+(\.[a-z0-9]+)*$/;
