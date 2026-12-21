import { describe, expect, it } from "vitest";
import { campoValeParaNucleo, chaveDoRotulo, lerValorCampo, type TipoCampo } from "./campos";

const campo = (tipo: TipoCampo, extra: object = {}) => ({ chave: "x", rotulo: "Campo", tipo, opcoes: null, ...extra });

describe("leitura dos campos", () => {
  it("escolha aceita a opção sem diferença de acento ou maiúsculas", () => {
    expect(lerValorCampo(campo("escolha", { opcoes: ["Manhã", "Tarde"] }), "manha")).toEqual({ valor: "Manhã" });
    expect(lerValorCampo(campo("escolha", { opcoes: ["Manhã"] }), "Noite").erro).toBeTruthy();
  });
  it("sim ou não", () => {
    expect(lerValorCampo(campo("simnao"), "nao")).toEqual({ valor: "Não" });
    expect(lerValorCampo(campo("simnao"), "talvez").erro).toBeTruthy();
  });
  it("altura usa a regra de metros", () => expect(lerValorCampo(campo("numero", { chave: "altura" }), "152")).toEqual({ valor: 1.52 }));
  it("data e telefone", () => {
    expect(lerValorCampo(campo("data"), "14/05/2013")).toEqual({ valor: "2013-05-14" });
    expect(lerValorCampo(campo("telefone"), "51 99888 1122")).toEqual({ valor: "(51) 99888-1122" });
  });
  it("vazio é null, sem erro", () => expect(lerValorCampo(campo("numero"), "  ")).toEqual({ valor: null }));
});

describe("chave de campo novo", () => {
  it("vira texto simples e não repete", () => {
    expect(chaveDoRotulo("Tamanho do uniforme", [])).toBe("tamanho_do_uniforme");
    expect(chaveDoRotulo("Tamanho do uniforme", ["tamanho_do_uniforme"])).toBe("tamanho_do_uniforme_2");
    expect(chaveDoRotulo("Altura", [])).toBe("altura_2");
    expect(chaveDoRotulo("1ª camiseta", [])).toBe("campo_1_camiseta");
  });
});

describe("escopo por núcleo", () => {
  it("vazio vale para todos", () => {
    expect(campoValeParaNucleo({ nucleos_ids: null }, "a")).toBe(true);
    expect(campoValeParaNucleo({ nucleos_ids: ["b"] }, "a")).toBe(false);
    expect(campoValeParaNucleo({ nucleos_ids: ["a"] }, "a")).toBe(true);
  });
});
