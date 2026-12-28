import { describe, expect, it } from "vitest";
import { menuDoPapel, podeAcessar } from "./perfis";

describe("menu por perfil", () => {
  it("admin vê todos os itens", () => {
    expect(menuDoPapel("admin").map((i) => i.href)).toEqual([
      "/inicio",
      "/atletas", "/importar", "/listas", "/avaliacoes", "/mensalidades", "/admin",
    ]);
  });
  it("financeiro vê atletas e mensalidades", () => {
    expect(menuDoPapel("financeiro").map((i) => i.href)).toEqual(["/inicio", "/atletas", "/mensalidades"]);
  });
  it("treinador vê atletas e listas", () => {
    expect(menuDoPapel("treinador").map((i) => i.href)).toEqual(["/inicio", "/atletas", "/listas", "/avaliacoes"]);
  });
  it("bloqueia rotas fora do perfil, inclusive subpáginas", () => {
    expect(podeAcessar("treinador", "/mensalidades")).toBe(false);
    expect(podeAcessar("treinador", "/admin/usuarios")).toBe(false);
    expect(podeAcessar("financeiro", "/listas")).toBe(false);
    expect(podeAcessar("admin", "/admin/usuarios")).toBe(true);
  });
});
