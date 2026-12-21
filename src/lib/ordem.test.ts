import { describe, expect, it } from "vitest";
import { ordenarNucleosPorPreco, ordenarTurmas } from "./ordem";

describe("ordem das turmas", () => {
  it("da mais velha para a mais nova", () => {
    const nomes = ["Mini manhã", "Mini baby", "Mini tarde 1", "Mini tarde 2", "Pré mirim", "Mirim", "Infantil"];
    expect(ordenarTurmas(nomes.map((nome) => ({ nome }))).map((t) => t.nome)).toEqual([
      "Infantil", "Mirim", "Pré mirim", "Mini manhã", "Mini tarde 1", "Mini tarde 2", "Mini baby",
    ]);
  });
  it("turmas mistas usam a categoria mais velha do nome", () => {
    const nomes = ["Mini", "Mirim feminino", "Mirim/infantil masculino", "Infantil/infanto feminino"];
    expect(ordenarTurmas(nomes.map((nome) => ({ nome }))).map((t) => t.nome)).toEqual([
      "Infantil/infanto feminino", "Mirim/infantil masculino", "Mirim feminino", "Mini",
    ]);
  });
});

describe("ordem dos núcleos", () => {
  it("da mensalidade maior para a menor, 'a definir' no fim", () => {
    const n = [{ nome: "A", v: 95 }, { nome: "B", v: null }, { nome: "C", v: 185 }, { nome: "D", v: 95 }];
    expect(ordenarNucleosPorPreco(n, (x) => x.v).map((x) => x.nome)).toEqual(["C", "A", "D", "B"]);
  });
});
