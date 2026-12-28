import { describe, expect, it } from "vitest";
import { planejarLista } from "./listas-layout";

const largura = (p: ReturnType<typeof planejarLista>) =>
  p.larguraNumero + p.larguraAssinatura + p.larguras.reduce((a, b) => a + b, 0);
const util = (p: ReturnType<typeof planejarLista>) => (p.paisagem ? 841.89 : 595.28) - 64;

describe("diagramação das listas", () => {
  it("poucos campos: página em pé e letra normal", () => {
    const p = planejarLista(["Nome completo", "CPF"], [["Ana Júlia Kunz", "000.028.183-29"]]);
    expect(p.paisagem).toBe(false);
    expect(p.fonte).toBe(9);
    expect(largura(p)).toBeLessThanOrEqual(util(p) + 0.01);
  });

  it("muitos campos: página deitada, letra menor e nada passa da largura da página", () => {
    const rotulos = Array.from({ length: 24 }, (_, i) => `Campo número ${i}`);
    const linha = rotulos.map((_, i) => (i % 3 === 0 ? "rodrigo.2@exemplo.com" : i % 3 === 1 ? "000.028.183-29" : "(51) 99074-1542"));
    const p = planejarLista(rotulos, [linha]);
    expect(p.paisagem).toBe(true);
    expect(p.fonte).toBeLessThan(9);
    expect(largura(p)).toBeLessThanOrEqual(util(p) + 0.01);
  });

  it("cada coluna cabe a maior palavra dela (CPF e e-mail não são cortados)", () => {
    const rotulos = ["Nome", "CPF", "E-mail da mãe", "Celular", "Endereço", "Escola", "Série", "Turno", "Nome da mãe", "CPF da mãe"];
    const linha = ["Ana Júlia Kunz", "000.028.183-29", "marta.2@exemplo.com", "(51) 99074-1542", "Rua das Flores, 114, Centro", "Escola São José", "8º ano", "Manhã", "Marta Kunz", "007.947.183-88"];
    const p = planejarLista(rotulos, [linha]);
    expect(p.quebrarPalavras).toBe(false);
    linha.forEach((v, i) => {
      const maior = Math.max(...v.split(" ").map((x) => x.length));
      expect(p.larguras[i]).toBeGreaterThanOrEqual(maior * p.fonte * 0.54);
    });
  });

  it("coluna de assinatura reserva espaço e linhas mais altas", () => {
    const p = planejarLista(["Nome"], [["Ana"]], true);
    expect(p.larguraAssinatura).toBeGreaterThanOrEqual(100);
    expect(p.alturaMinimaLinha).toBeGreaterThanOrEqual(24);
  });
});

describe("bloco da comissão técnica", () => {
  it("cabe na página já escolhida (em pé), mesmo com muitos campos", () => {
    const rot = ["Nome", "Função", "Celular", "CPF", "Nascimento", "E-mail"];
    const l = ["Bruno Preparador Fictício", "Preparador(a) físico(a)", "(51) 99800-1003", "529.982.247-25", "20/01/1985", "aline.auxiliar@exemplo.com"];
    const p = planejarLista(rot, [l], true, 1, "barlow", "em_pe");
    expect(p.paisagem).toBe(false);
    expect(largura(p)).toBeLessThanOrEqual(595.28 - 64 + 0.01);
  });
});
