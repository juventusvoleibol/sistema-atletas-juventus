export type TipoDesconto = "percentual" | "reais_a_menos" | "valor_combinado";

export const TIPOS_DESCONTO: { valor: TipoDesconto; rotulo: string }[] = [
  { valor: "percentual", rotulo: "Percentual (%)" },
  { valor: "reais_a_menos", rotulo: "Reais a menos (R$)" },
  { valor: "valor_combinado", rotulo: "Valor combinado (R$)" },
];

/** Mensalidade da atleta = preço da tabela com o desconto aplicado. Sem preço → null ("a definir"). */
export function calcularMensalidade(
  preco: number | null,
  tipo?: TipoDesconto | null,
  desconto?: number | null,
): number | null {
  if (preco === null || preco === undefined) return null;
  const d = Number(desconto ?? 0);
  let valor = Number(preco);
  if (tipo === "percentual") valor = valor * (1 - Math.min(Math.max(d, 0), 100) / 100);
  else if (tipo === "reais_a_menos") valor = valor - d;
  else if (tipo === "valor_combinado") valor = d;
  return Math.max(0, Math.round(valor * 100) / 100);
}

/** "10% de desconto", "R$ 20,00 a menos", "valor combinado de R$ 50,00" */
export function descreverDesconto(tipo: TipoDesconto | null | undefined, valor: number | null | undefined): string {
  if (!tipo || valor === null || valor === undefined) return "";
  const reais = `R$ ${Number(valor).toFixed(2).replace(".", ",")}`;
  if (tipo === "percentual") return `${String(Number(valor)).replace(".", ",")}% de desconto`;
  if (tipo === "reais_a_menos") return `${reais} a menos`;
  return `valor combinado de ${reais}`;
}
