/**
 * Abre o arquivo do relatório do Sicoob (planilha .xlsx, .csv ou .pdf) e entrega ao leitor (sicoob.ts).
 * Roda no navegador: o arquivo não sai do computador até a pessoa confirmar a importação.
 */
import { agruparLinhasPdf, lerPdfSicoob, lerPlanilhaSicoob, type ItemPdf, type RelatorioLido } from "./sicoob";

export async function lerArquivoSicoob(nome: string, bytes: ArrayBuffer): Promise<RelatorioLido> {
  const ext = nome.toLowerCase().split(".").pop();
  if (ext === "xlsx") {
    const { readSheet } = await import("read-excel-file/universal-single-thread");
    return lerPlanilhaSicoob((await readSheet(bytes)) as unknown[][]);
  }
  if (ext === "csv") {
    const Papa = (await import("papaparse")).default;
    const texto = new TextDecoder(/\uFFFD/.test(new TextDecoder("utf-8").decode(bytes)) ? "windows-1252" : "utf-8").decode(bytes);
    const r = Papa.parse<string[]>(texto, { skipEmptyLines: "greedy" });
    return lerPlanilhaSicoob(r.data);
  }
  if (ext === "pdf") {
    const { getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const paginas: ItemPdf[][] = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const conteudo = await (await pdf.getPage(p)).getTextContent();
      paginas.push(conteudo.items
        .filter((i): i is typeof i & { str: string; transform: number[]; width: number } => "str" in i)
        .map((i) => ({ x: i.transform[4], y: i.transform[5], largura: i.width, texto: i.str })));
    }
    return lerPdfSicoob(agruparLinhasPdf(paginas));
  }
  throw new Error("Formato não aceito. Envie a planilha (.xlsx ou .csv) ou o PDF do relatório.");
}
