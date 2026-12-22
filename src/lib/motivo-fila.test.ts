import { describe, expect, it } from "vitest";
import { motivoCurto } from "./motivo-fila";

describe("motivo curto da fila", () => {
  it("resume os motivos do banco", () => {
    expect(motivoCurto("Isadora Weber não tem cobrança de 01/2027 (matrícula afastada)")).toBe("Mês sem cobrança");
    expect(motivoCurto("valor pago (R$ 85,50) diferente da mensalidade (R$ 95,00)")).toBe("Valor diferente");
    expect(motivoCurto("a mensalidade de 02/2027 já está paga, isenta ou cancelada (pagamento em dobro?)")).toBe("Mês já pago");
    expect(motivoCurto('nenhuma atleta parecida com "ESTELA"')).toBe("Atleta não encontrada");
    expect(motivoCurto("nome no boleto incompleto ou diferente do cadastro")).toBe("Nome incompleto");
    expect(motivoCurto(null)).toBe("Conferir");
  });
});
