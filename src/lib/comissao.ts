/** Comissão técnica: funções e campos que podem ir para a Listagem de Atletas em PDF. */
export const FUNCOES_COMISSAO: Record<string, string> = {
  treinador: "Treinador(a)", auxiliar: "Auxiliar técnico(a)", preparador_fisico: "Preparador(a) físico(a)", outro: "Outra função",
};

export type MembroComissao = {
  id: string; nome: string; funcao: string; celular: string | null; cpf: string | null;
  data_nascimento: string | null; email: string | null; turmas: string[];
};

export const CAMPOS_COMISSAO = [
  { chave: "funcao", rotulo: "Função" },
  { chave: "celular", rotulo: "Celular" },
  { chave: "cpf", rotulo: "CPF" },
  { chave: "data_nascimento", rotulo: "Nascimento" },
  { chave: "email", rotulo: "E-mail" },
] as const;
