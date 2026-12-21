import { describe, expect, it } from "vitest";
import { cpfValido, formatarCpf, formatarData, lerAltura, lerCpf, lerData, normalizar, normalizarCelular } from "./normalizacao";

describe("CPF", () => {
  it("valida dígitos verificadores", () => {
    expect(cpfValido("52998224725")).toBe(true);
    expect(cpfValido("52998224724")).toBe(false);
    expect(cpfValido("11111111111")).toBe(false);
  });
  it("lê com pontuação e acusa problemas", () => {
    expect(lerCpf("529.982.247-25")).toEqual({ valor: "52998224725" });
    expect(lerCpf("")).toEqual({ valor: null });
    expect(lerCpf("5299822472").erro).toMatch(/10 dígitos/);
    expect(lerCpf("529.982.247-24").erro).toMatch(/verificador/);
  });
  it("formata", () => expect(formatarCpf("52998224725")).toBe("529.982.247-25"));
});

describe("celular", () => {
  it("normaliza para (DD) 9XXXX-XXXX", () => {
    expect(normalizarCelular("51 99888-1122")).toBe("(51) 99888-1122");
    expect(normalizarCelular("51997776655")).toBe("(51) 99777-6655");
    expect(normalizarCelular("+55 (51) 99777-6655")).toBe("(51) 99777-6655");
    expect(normalizarCelular("99777-6655")).toBe("(51) 99777-6655");
    expect(normalizarCelular("(51) 9777-6655")).toBe("(51) 99777-6655");
    expect(normalizarCelular("")).toBeNull();
  });
  it("telefone fixo fica com 8 dígitos", () => expect(normalizarCelular("5137621234")).toBe("(51) 3762-1234"));
});

describe("data", () => {
  it("aceita os formatos comuns", () => {
    expect(lerData("14/05/2013")).toEqual({ valor: "2013-05-14" });
    expect(lerData("4/5/2013")).toEqual({ valor: "2013-05-04" });
    expect(lerData("14-05-13")).toEqual({ valor: "2013-05-14" });
    expect(lerData("2013-05-14")).toEqual({ valor: "2013-05-14" });
  });
  it("aceita a data do Excel", () => {
    expect(lerData(41408)).toEqual({ valor: "2013-05-14" });
    expect(lerData("41408")).toEqual({ valor: "2013-05-14" });
  });
  it("recusa datas impossíveis", () => {
    expect(lerData("31/02/2013").erro).toMatch(/não existe/);
    expect(lerData("ontem").erro).toMatch(/não reconhecida/);
  });
  it("formata para dd/mm/aaaa", () => expect(formatarData("2013-05-14")).toBe("14/05/2013"));
});

describe("altura", () => {
  it("converte para metros", () => {
    expect(lerAltura("1,52")).toEqual({ valor: 1.52 });
    expect(lerAltura("1.52")).toEqual({ valor: 1.52 });
    expect(lerAltura("152")).toEqual({ valor: 1.52 });
    expect(lerAltura("1,52m")).toEqual({ valor: 1.52 });
    expect(lerAltura("152 cm")).toEqual({ valor: 1.52 });
    expect(lerAltura("")).toEqual({ valor: null });
  });
  it("recusa valores estranhos", () => {
    expect(lerAltura("alta").erro).toBeTruthy();
    expect(lerAltura("3,5").erro).toMatch(/fora do esperado/);
  });
});

describe("normalizar", () => {
  it("tira acento, espaços e põe em maiúsculas", () => expect(normalizar("  Ana  Júlia   Kunz ")).toBe("ANA JULIA KUNZ"));
});
