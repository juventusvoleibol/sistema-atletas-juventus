import { describe, expect, it } from "vitest";
import { competenciaPadrao, competenciasDisponiveis, lerCompetencia, nomeCompetencia } from "./competencia";

const T = [{ ano: 2027, meses_cobrados: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] }];

describe("competência", () => {
  it("nomes e leitura", () => {
    expect(nomeCompetencia("2027-03-01")).toBe("março de 2027");
    expect(lerCompetencia("2027-03")).toBe("2027-03-01");
    expect(lerCompetencia("2027-13")).toBeNull();
  });
  it("abre no mês atual, ou no primeiro mês da próxima temporada", () => {
    expect(competenciaPadrao(T, "2027-05-20")).toBe("2027-05-01");
    expect(competenciaPadrao(T, "2026-12-22")).toBe("2027-01-01");
  });
  it("lista os meses cobrados", () => {
    expect(competenciasDisponiveis([{ ano: 2027, meses_cobrados: [3, 2] }])).toEqual(["2027-02-01", "2027-03-01"]);
  });
});
