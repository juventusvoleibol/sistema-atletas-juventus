import { describe, expect, it } from "vitest";
import { descreverMeses, formatarReal, lerValor, valorParaCampo } from "./formato";

describe("formatarReal", () => {
  it("formata em reais", () => {
    expect(formatarReal(185)).toBe("R$ 185,00");
    expect(formatarReal("1234.5")).toBe("R$ 1.234,50");
  });
  it("vazio vira 'a definir'", () => {
    expect(formatarReal(null)).toBe("a definir");
  });
});

describe("lerValor", () => {
  it("aceita os jeitos comuns de digitar", () => {
    expect(lerValor("185")).toBe(185);
    expect(lerValor("185,00")).toBe(185);
    expect(lerValor("95,5")).toBe(95.5);
    expect(lerValor("R$ 1.234,56")).toBe(1234.56);
    expect(lerValor("85.00")).toBe(85);
  });
  it("vazio é null (a definir)", () => {
    expect(lerValor("")).toBeNull();
    expect(lerValor("  ")).toBeNull();
  });
  it("texto inválido é NaN", () => {
    expect(lerValor("abc")).toBeNaN();
    expect(lerValor("-10")).toBeNaN();
    expect(lerValor("10,123")).toBeNaN();
  });
  it("volta para o campo do formulário", () => {
    expect(valorParaCampo(95)).toBe("95,00");
    expect(valorParaCampo(null)).toBe("");
  });
});

describe("descreverMeses", () => {
  it("resume os meses cobrados", () => {
    expect(descreverMeses([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])).toBe("janeiro a dezembro");
    expect(descreverMeses([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])).toBe("fev a dez");
    expect(descreverMeses([3, 4, 5, 7, 12])).toBe("mar a mai, jul, dez");
  });
});
