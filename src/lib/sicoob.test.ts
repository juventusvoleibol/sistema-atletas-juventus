import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { classificarGrupo, conferirGrupo, lerDataRelatorio, lerDinheiro, lerPlanilhaSicoob, reconhecerColuna, boletosDoRelatorio, type RelatorioLido } from "./sicoob";
import { lerArquivoSicoob } from "./sicoob-arquivo";

const abrir = (nome: string) => {
  const b = readFileSync(`testes/ficticios/${nome}`);
  return lerArquivoSicoob(nome, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
};

function conferirFicticio(rel: RelatorioLido) {
  expect(rel.problemas).toEqual([]);
  expect(rel.periodoIni).toBe("2027-02-01");
  expect(rel.periodoFim).toBe("2027-02-15");
  const porClasse = (c: string) => rel.grupos.filter((g) => g.classificacao === c).reduce((t, g) => t + g.boletos.length, 0);
  expect(porClasse("pago")).toBe(26);
  expect(porClasse("baixa_prazo")).toBe(4);
  expect(porClasse("cancelado")).toBe(1);
  expect(porClasse("nao_classificado")).toBe(1);
  for (const g of rel.grupos) expect(conferirGrupo(g).confere).toBe(true);
  const isadora = boletosDoRelatorio(rel).find((b) => b.nossoNumero === "704-6")!;
  expect(isadora).toMatchObject({ sacado: "PAULO / ISADORA WEBER", seuNumero: "VOLEIBOL-01", valor: 135, valorMora: 2.7, valorCobrado: 137.7,
    vencimento: "2027-01-10", dataLiquidacao: "2027-02-03", dataCredito: "2027-02-04", grupoCodigo: 58 });
  const bianca = boletosDoRelatorio(rel).find((b) => b.nossoNumero === "705-4")!;
  expect(bianca.sacado).toBe("CLAUDIO /BIANCA M. FONTANA");
  // sacado longo que quebra em duas linhas no PDF
  expect(boletosDoRelatorio(rel).find((b) => b.nossoNumero === "726-7")!.sacado).toBe("KELLY CRISTINA / MARIA EDUARDA SCHMITT DOS SANTOS");
  expect(boletosDoRelatorio(rel).find((b) => b.nossoNumero === "693-8")!).toMatchObject({ sacado: "DENISE / CAROLINA WAGNER E FAMILIA", classificacao: "baixa_prazo", vencimento: "2027-01-10" });
  expect(rel.cabecalho["Tipo de consulta"]).toBe("Liquidação e baixa");
}

describe("relatório do Sicoob", () => {
  it("classifica os grupos pelo código e pelo título", () => {
    expect(classificarGrupo(58, "LIQUIDAÇÃO - VIA COMPENSAÇÃO")).toBe("pago");
    expect(classificarGrupo(68, "")).toBe("pago");
    expect(classificarGrupo(215, "")).toBe("pago");
    expect(classificarGrupo(11, "BAIXA POR DECURSO DE PRAZO")).toBe("baixa_prazo");
    expect(classificarGrupo(82, "BAIXA - PEDIDO CEDENTE")).toBe("cancelado");
    expect(classificarGrupo(99, "OCORRÊNCIA DESCONHECIDA")).toBe("nao_classificado");
  });
  it("lê datas, valores e títulos de coluna", () => {
    expect(lerDataRelatorio("10/02/2027")).toBe("2027-02-10");
    expect(lerDataRelatorio(46428)).toBe("2027-02-10");
    expect(lerDataRelatorio("")).toBeNull();
    expect(lerDinheiro("1.234,56")).toBe(1234.56);
    expect(lerDinheiro("135,00")).toBe(135);
    expect(lerDinheiro("")).toBeNull();
    expect(reconhecerColuna("Dt. Liquid./Dt. Baixa")).toBe("dataLiquidacao");
    expect(reconhecerColuna("Vlr. Cobrado/Vlr. Baixado")).toBe("valorCobrado");
    expect(reconhecerColuna("Valor (R$)")).toBe("valor");
    expect(reconhecerColuna("Dt. Previsão Crédito")).toBe("dataCredito");
    expect(reconhecerColuna("Vlr. Desc.")).toBe("valorDesconto");
  });
  it("avisa quando a soma não bate com o total do relatório", () => {
    const rel = lerPlanilhaSicoob([
      ["Sacado", "Nosso Número", "Valor", "Dt. Liquid.", "Vencimento"],
      ["58 - LIQUIDAÇÃO - VIA COMPENSAÇÃO"],
      ["MARIA / ANA SILVA", "702-0", "185,00", "05/02/2027", "10/02/2027"],
      ["Total: 370,00", "Registros: 2"],
    ]);
    expect(conferirGrupo(rel.grupos[0]).confere).toBe(false);
  });
  it("separa linhas incompletas como problema", () => {
    const rel = lerPlanilhaSicoob([
      ["Sacado", "Nosso Número", "Valor", "Dt. Liquid.", "Vencimento"],
      ["58 - LIQUIDAÇÃO - VIA COMPENSAÇÃO"],
      ["MARIA / ANA SILVA", "702-0", "185,00", "05/02/2027", ""],
    ]);
    expect(rel.problemas[0].motivo).toMatch(/vencimento/);
  });
  it("lê o relatório fictício em planilha", async () => conferirFicticio(await abrir("sicoob-relatorio-ficticio.xlsx")));
  it("lê o relatório fictício em CSV", async () => conferirFicticio(await abrir("sicoob-relatorio-ficticio.csv")));
  it("lê o relatório fictício em PDF (layout do Sicoobnet, sacado em duas linhas)", async () => conferirFicticio(await abrir("sicoob-relatorio-ficticio.pdf")));
});
