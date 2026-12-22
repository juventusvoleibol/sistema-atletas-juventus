import { cookies } from "next/headers";

/** Último mês e filtros usados no painel de Mensalidades (guardados no navegador). */
export async function filtroPainelGuardado(): Promise<{ competencia?: string; nucleo?: string; turma?: string }> {
  try {
    const bruto = (await cookies()).get("mensalidades_filtro")?.value;
    if (!bruto) return {};
    const v = JSON.parse(decodeURIComponent(bruto));
    const id = (x: unknown) => (typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x) ? x : "");
    return { competencia: typeof v.competencia === "string" ? v.competencia : undefined, nucleo: id(v.nucleo), turma: id(v.turma) };
  } catch {
    return {};
  }
}
