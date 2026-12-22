import { cookies } from "next/headers";

/** Visual das telas de Mensalidades: "novo" (padrão) ou "antigo" (o anterior, guardado para poder voltar). */
export async function visualMensalidades(): Promise<"novo" | "antigo"> {
  return (await cookies()).get("visual_mensalidades")?.value === "antigo" ? "antigo" : "novo";
}
