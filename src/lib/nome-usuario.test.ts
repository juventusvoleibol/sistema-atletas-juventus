import { describe, expect, it } from "vitest";
import { normalizarUsuario, sugerirUsuario, USUARIO_VALIDO } from "./nome-usuario";

describe("nome de usuário", () => {
  it("sugere nome.sobrenome a partir do nome completo", () => {
    expect(sugerirUsuario("Carlos Leandro Tiggemann")).toBe("carlos.tiggemann");
    expect(sugerirUsuario("Ana Júlia da Silva")).toBe("ana.silva");
    expect(sugerirUsuario("Mônica")).toBe("monica");
  });
  it("normaliza o que a pessoa digita", () => {
    expect(normalizarUsuario(" Carlos.Tiggemann ")).toBe("carlos.tiggemann");
    expect(normalizarUsuario("joão  pedro")).toBe("joao.pedro");
    expect(USUARIO_VALIDO.test("ana.silva2")).toBe(true);
    expect(USUARIO_VALIDO.test("ana..silva")).toBe(false);
  });
});
