/** Número de cadastro (atletas e comissão técnica) com 4 dígitos: 42 → "0042". */
export function formatarCodigo(codigo: number | null | undefined): string {
  return codigo == null ? "—" : String(codigo).padStart(4, "0");
}
