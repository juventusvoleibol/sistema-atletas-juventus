import { describe, expect, it } from "vitest";
import { calcularMensalidade, descreverDesconto } from "./mensalidade";

describe("mensalidade com desconto", () => {
  it("sem desconto é o preço da tabela", () => expect(calcularMensalidade(135)).toBe(135));
  it("percentual", () => {
    expect(calcularMensalidade(135, "percentual", 10)).toBe(121.5);
    expect(calcularMensalidade(135, "percentual", 100)).toBe(0);
  });
  it("reais a menos, sem ficar negativo", () => {
    expect(calcularMensalidade(95, "reais_a_menos", 20)).toBe(75);
    expect(calcularMensalidade(95, "reais_a_menos", 200)).toBe(0);
  });
  it("valor combinado", () => expect(calcularMensalidade(185, "valor_combinado", 50)).toBe(50));
  it("sem preço é 'a definir'", () => expect(calcularMensalidade(null, "percentual", 10)).toBeNull());
  it("descreve o desconto", () => {
    expect(descreverDesconto("percentual", 10)).toBe("10% de desconto");
    expect(descreverDesconto("reais_a_menos", 20)).toBe("R$ 20,00 a menos");
    expect(descreverDesconto(null, null)).toBe("");
  });
});
