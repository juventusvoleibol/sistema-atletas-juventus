import { describe, expect, it } from "vitest";
import type { CampoDefinicao } from "./campos";
import { interpretarFinanceiro, perguntaProibida, processarLinhas, sugerirDestino } from "./importacao";

const campo = (chave: string, rotulo: string, tipo: CampoDefinicao["tipo"] = "texto", extra: Partial<CampoDefinicao> = {}): CampoDefinicao => ({
  id: chave, chave, rotulo, tipo, opcoes: null, obrigatorio: false, ativo: true, essencial: false,
  local: chave === "turma" ? "matricula" : "atleta", ordem: 0, nucleos_ids: null, ...extra,
});
const CAMPOS = [
  campo("nome", "Nome completo"), campo("data_nascimento", "Data de nascimento", "data"), campo("cpf", "CPF", "cpf"),
  campo("turma", "Núcleo e turma", "turma"), campo("altura", "Altura (m)", "numero"), campo("celular", "Celular da atleta", "telefone"),
  campo("escola", "Escola em que estuda"), campo("serie", "Série"), campo("turno", "Turno escolar", "escolha", { opcoes: ["Manhã", "Tarde", "Noite"] }),
  campo("endereco", "Endereço"), campo("clube_anterior", "Escolinha ou clube anterior"),
];

// Perguntas exatamente como no formulário real (seção 7.2)
const PERGUNTAS = [
  "Carimbo de data/hora", "Selecione a turma:", "Nome completo do aluno:", "Data de nascimento:", "Altura:", "CPF:",
  "Celular do aluno:", "Escola que estuda:", "Série:", "Turno em que estuda:", "Endereço:", "Tem problema de saúde? Se sim, qual?",
  "Já frequentou outra escolinha ou outro clube? Se sim, qual?", "Nome do pai:", "CPF do pai:", "Celular do pai:", "Email do pai:",
  "Nome da mãe:", "CPF da mãe:", "Celular da mãe:", "Email da mãe", "Responsável financeiro:", "Foto do documento de identidade do aluno:",
];

describe("ligação das colunas", () => {
  it("reconhece todas as perguntas do formulário", () => {
    expect(PERGUNTAS.map((p) => sugerirDestino(p, CAMPOS))).toEqual([
      "ignorar", "campo:turma", "campo:nome", "campo:data_nascimento", "campo:altura", "campo:cpf",
      "campo:celular", "campo:escola", "campo:serie", "campo:turno", "campo:endereco", "ignorar",
      "campo:clube_anterior", "pai.nome", "pai.cpf", "pai.celular", "pai.email",
      "mae.nome", "mae.cpf", "mae.celular", "mae.email", "financeiro", "ignorar",
    ]);
  });
  it("tolera variações de pontuação e acento", () => {
    expect(sugerirDestino("NOME DA MAE", CAMPOS)).toBe("mae.nome");
    expect(sugerirDestino("E-mail do pai", CAMPOS)).toBe("pai.email");
    expect(sugerirDestino("Selecione a turma", CAMPOS)).toBe("campo:turma");
  });
  it("saúde e foto do documento nunca são importadas, nem com ligação salva", () => {
    expect(perguntaProibida("Tem problema de saúde? Se sim, qual?")).toBe(true);
    expect(perguntaProibida("Foto do documento de identidade do aluno:")).toBe(true);
    expect(sugerirDestino("Tem problema de saúde?", CAMPOS, { "TEM PROBLEMA DE SAUDE": "campo:escola" })).toBe("ignorar");
  });
  it("usa a ligação salva do núcleo", () => {
    expect(sugerirDestino("Colégio:", CAMPOS, { COLEGIO: "campo:escola" })).toBe("campo:escola");
  });
});

describe("responsável financeiro", () => {
  const pai = { nome: "Paulo Weber" };
  const mae = { nome: "Simone Weber" };
  it("entende pai e mãe com variações", () => {
    for (const t of ["pai", "O pai", "PAI", "papai"]) expect(interpretarFinanceiro(t, pai, mae)).toBe("pai");
    for (const t of ["mãe", "A mãe", "mae", "Mamãe"]) expect(interpretarFinanceiro(t, pai, mae)).toBe("mae");
  });
  it("entende pelo nome", () => {
    expect(interpretarFinanceiro("Simone", pai, mae)).toBe("mae");
    expect(interpretarFinanceiro("Paulo Weber", pai, mae)).toBe("pai");
  });
  it("deixa pendente quando não dá para decidir", () => {
    expect(interpretarFinanceiro("os dois", pai, mae)).toBeNull();
    expect(interpretarFinanceiro("pai e mãe", pai, mae)).toBeNull();
    expect(interpretarFinanceiro("vó Irma", pai, mae)).toBeNull();
    expect(interpretarFinanceiro("", pai, mae)).toBeNull();
  });
});

describe("processamento das linhas", () => {
  const mapeamento = PERGUNTAS.map((p) => sugerirDestino(p, CAMPOS));
  const ctx = {
    cabecalho: PERGUNTAS, mapeamento, campos: CAMPOS,
    turmas: [{ id: "t-mirim-a", nome: "Mirim A" }], nucleoNome: "Competitivo feminino", temporada: 2027,
    cpfsExistentes: new Set(["52998224725"]),
  };
  const linha = (alt: Record<number, unknown> = {}) => {
    const base: unknown[] = [
      "20/12/2026 19:42:10", "Mirim A", "  Marina   Kerber ", "14/05/2013", "1,52", "529.982.247-25",
      "51 99888-1122", "Escola Estadual", "8º ano", "manhã", "Rua das Flores, 210", "Asma", "Não",
      "Leandro Kerber", "", "(51) 99777-3344", "LEANDRO@EMAIL.COM", "Joana Kerber", "111.444.777-35", "51997776655", "joana@email.com", "a mãe", "https://drive...",
    ];
    for (const [i, v] of Object.entries(alt)) base[Number(i)] = v;
    return base as (string | null)[];
  };

  it("limpa os dados e monta o que será gravado", () => {
    const { itens, problemas } = processarLinhas([linha()], ctx);
    expect(problemas).toEqual([]);
    const [it1] = itens;
    expect(it1.acao).toBe("atualizar");
    expect(it1.payload.atleta).toMatchObject({ nome: "Marina Kerber", cpf: "52998224725", data_nascimento: "2013-05-14", altura: 1.52, celular: "(51) 99888-1122", turno: "Manhã" });
    expect(JSON.stringify(it1.payload)).not.toMatch(/Asma|drive/); // saúde e foto não entram
    const resps = it1.payload.responsaveis as { parentesco: string; financeiro: boolean; cpf: string; email: string }[];
    expect(resps.find((r) => r.parentesco === "mae")).toMatchObject({ financeiro: true, cpf: "11144477735" });
    expect(resps.find((r) => r.parentesco === "pai")).toMatchObject({ financeiro: false, cpf: "", email: "leandro@email.com" });
    expect(it1.avisos.some((a) => /Pai sem CPF/.test(a))).toBe(true);
  });

  it("aponta as linhas com problema, com o motivo", () => {
    const { itens, problemas } = processarLinhas([
      linha({ 5: "123.456.789-00", 2: "Gabriel Arnt" }),
      linha({ 1: "Mirim C", 5: "", 2: "Lara Petry" }),
      linha({ 13: "", 17: "" }),
    ], ctx);
    expect(itens).toHaveLength(0);
    expect(problemas[0].motivos.join()).toMatch(/verificador/);
    expect(problemas[1].motivos.join()).toMatch(/Turma "Mirim C" não existe no Competitivo feminino/);
    expect(problemas[2].motivos.join()).toMatch(/Nenhuma pessoa responsável/);
    expect(problemas[0].linha).toBe(2);
  });

  it("não aceita o mesmo CPF duas vezes na planilha", () => {
    const { itens, problemas } = processarLinhas([linha(), linha()], ctx);
    expect(itens).toHaveLength(1);
    expect(problemas[0].motivos[0]).toMatch(/linha 2/);
  });

  it("responsável financeiro indefinido vira aviso, não erro", () => {
    const { itens } = processarLinhas([linha({ 21: "os dois" })], ctx);
    expect(itens).toHaveLength(1);
    expect(itens[0].avisos.join()).toMatch(/não identificado/);
  });

  it("aceita a data no formato do Excel", () => {
    const { itens } = processarLinhas([linha({ 3: new Date(Date.UTC(2013, 4, 14)) })], ctx);
    expect((itens[0].payload.atleta as { data_nascimento: string }).data_nascimento).toBe("2013-05-14");
  });
});
