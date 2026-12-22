import { describe, expect, it } from "vitest";
import type { CampoDefinicao } from "./campos";
import { colunasDisponiveis, ordenarLista, usarPaisagem, type AtletaLista } from "./listas";

const campo = (chave: string, rotulo: string, ordem: number, extra: Partial<CampoDefinicao> = {}): CampoDefinicao => ({
  id: chave, chave, rotulo, tipo: "texto", opcoes: null, obrigatorio: false, ativo: true, essencial: false,
  local: "atleta", ordem, nucleos_ids: null, ...extra,
});

describe("colunas das listas", () => {
  it("todos os campos em uso + núcleo, turma, idade, categoria e responsáveis", () => {
    const cols = colunasDisponiveis([
      campo("nome", "Nome completo", 1), campo("data_nascimento", "Data de nascimento", 2), campo("turma", "Núcleo e turma", 3, { tipo: "turma" }),
      campo("posicao", "Posição", 4, { ativo: false }), campo("uniforme", "Tamanho do uniforme", 5, { local: "extra" }),
    ]).map((c) => c.chave);
    expect(cols.slice(0, 7)).toEqual(["nome", "data_nascimento", "idade", "categoria", "nucleo", "turma", "uniforme"]);
    expect(cols).not.toContain("posicao"); // arquivado não aparece
    expect(cols).toContain("mae.cpf");
    expect(cols).toContain("fin.nome");
  });
});

describe("ordem e orientação", () => {
  const a = (nome: string, nucleo: string, turma: string): AtletaLista => ({
    id: nome, nome, nucleoId: null, turmaId: null, categoriaId: null, situacao: "ativa", idade: 13, valores: { nucleo, turma },
  });
  const lista = [a("Sofia", "CF", "Mirim B"), a("Ana", "CF", "Mirim B"), a("Laura", "CF", "Mirim A")];
  it("alfabética ou por turma", () => {
    expect(ordenarLista(lista, "nome").map((x) => x.nome)).toEqual(["Ana", "Laura", "Sofia"]);
    expect(ordenarLista(lista, "turma").map((x) => x.nome)).toEqual(["Laura", "Ana", "Sofia"]);
  });
  it("paisagem quando há muitas colunas", () => {
    expect(usarPaisagem(["nome", "cpf", "turma"])).toBe(false);
    expect(usarPaisagem(["nome", "cpf", "mae.nome", "mae.cpf", "pai.nome", "pai.cpf"])).toBe(true);
  });
});
