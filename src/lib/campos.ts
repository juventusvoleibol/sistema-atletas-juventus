/**
 * Campos do cadastro (tabela campos_definicao): tipos, rótulos e leitura dos valores.
 * Usado pelo formulário da ficha, pela importação e pelas listas.
 */
import { lerValor } from "./formato";
import { lerAltura, lerCpf, lerData, limparTexto, normalizar, normalizarCelular } from "./normalizacao";

export type TipoCampo = "texto" | "numero" | "data" | "escolha" | "simnao" | "cpf" | "telefone" | "turma";
export type LocalCampo = "atleta" | "matricula" | "extra";

export type CampoDefinicao = {
  id: string;
  chave: string;
  rotulo: string;
  tipo: TipoCampo;
  opcoes: string[] | null;
  obrigatorio: boolean;
  ativo: boolean;
  essencial: boolean;
  local: LocalCampo;
  ordem: number;
  nucleos_ids: string[] | null;
};

export const TIPOS_CAMPO: { valor: TipoCampo; rotulo: string; criavel: boolean }[] = [
  { valor: "texto", rotulo: "Texto", criavel: true },
  { valor: "numero", rotulo: "Número", criavel: true },
  { valor: "data", rotulo: "Data", criavel: true },
  { valor: "escolha", rotulo: "Múltipla escolha", criavel: true },
  { valor: "simnao", rotulo: "Sim ou não", criavel: true },
  { valor: "telefone", rotulo: "Telefone", criavel: false },
  { valor: "cpf", rotulo: "CPF", criavel: false },
  { valor: "turma", rotulo: "Núcleo e turma", criavel: false },
];

export function rotuloTipo(tipo: TipoCampo): string {
  return TIPOS_CAMPO.find((t) => t.valor === tipo)?.rotulo ?? tipo;
}

export const PARENTESCOS = [
  { valor: "mae", rotulo: "Mãe" },
  { valor: "pai", rotulo: "Pai" },
  { valor: "avó", rotulo: "Avó" },
  { valor: "avô", rotulo: "Avô" },
  { valor: "tia", rotulo: "Tia" },
  { valor: "tio", rotulo: "Tio" },
  { valor: "madrasta", rotulo: "Madrasta" },
  { valor: "padrasto", rotulo: "Padrasto" },
  { valor: "tutor", rotulo: "Tutor(a)" },
  { valor: "outro", rotulo: "Outro" },
];

export function rotuloParentesco(p: string | null | undefined): string {
  return PARENTESCOS.find((x) => x.valor === p)?.rotulo ?? (p ? p[0].toUpperCase() + p.slice(1) : "");
}

export const SITUACOES = [
  { valor: "ativa", rotulo: "Ativa" },
  { valor: "afastada", rotulo: "Afastada" },
  { valor: "desligada", rotulo: "Desligada" },
];

/** O campo vale para este núcleo? (vazio = todos) */
export function campoValeParaNucleo(campo: Pick<CampoDefinicao, "nucleos_ids">, nucleoId: string | null | undefined): boolean {
  return !campo.nucleos_ids?.length || (!!nucleoId && campo.nucleos_ids.includes(nucleoId));
}

/** Gera a chave interna de um campo novo a partir do nome ("Tamanho do uniforme" → "tamanho_do_uniforme"). */
export function chaveDoRotulo(rotulo: string, existentes: string[]): string {
  const base = normalizar(rotulo).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "campo";
  let chave = /^[a-z]/.test(base) ? base : `campo_${base}`;
  // não pode coincidir com colunas reais da atleta nem com outro campo
  const reservadas = ["id", "nome", "cpf", "data_nascimento", "turma", "situacao", "data_entrada", "altura", "celular", "escola",
    "serie", "turno", "endereco", "clube_anterior", "posicao", "mao_dominante", "dados_extras", "categoria"];
  let n = 2;
  const original = chave;
  while (existentes.includes(chave) || reservadas.includes(chave)) chave = `${original}_${n++}`;
  return chave;
}

export type Leitura = { valor: string | number | null; erro?: string };

/** Lê e valida o valor digitado para um campo, conforme o tipo. Vazio → null. */
export function lerValorCampo(campo: Pick<CampoDefinicao, "chave" | "tipo" | "opcoes" | "rotulo">, bruto: unknown): Leitura {
  const texto = limparTexto(bruto === null || bruto === undefined ? "" : String(bruto));
  if (!texto) return { valor: null };

  if (campo.chave === "altura") {
    const r = lerAltura(texto);
    return r.erro ? { valor: null, erro: r.erro } : { valor: r.valor ?? null };
  }
  switch (campo.tipo) {
    case "numero": {
      const n = lerValor(texto.replace(/[^\d.,-]/g, ""));
      return n === null || Number.isNaN(n) ? { valor: null, erro: `"${campo.rotulo}" precisa ser um número.` } : { valor: n };
    }
    case "data": {
      const r = lerData(texto);
      return r.erro ? { valor: null, erro: `${campo.rotulo}: ${r.erro}` } : { valor: r.valor ?? null };
    }
    case "cpf": {
      const r = lerCpf(texto);
      return r.erro ? { valor: null, erro: r.erro.startsWith("CPF") ? r.erro : `${campo.rotulo}: ${r.erro}` } : { valor: r.valor ?? null };
    }
    case "telefone":
      return { valor: normalizarCelular(texto) };
    case "simnao": {
      const n = normalizar(texto);
      if (["SIM", "S", "TRUE"].includes(n)) return { valor: "Sim" };
      if (["NAO", "N", "FALSE"].includes(n)) return { valor: "Não" };
      return { valor: null, erro: `"${campo.rotulo}" deve ser Sim ou Não.` };
    }
    case "escolha": {
      const opcao = (campo.opcoes ?? []).find((o) => normalizar(o) === normalizar(texto));
      return opcao ? { valor: opcao } : { valor: null, erro: `"${texto}" não é uma opção de "${campo.rotulo}".` };
    }
    default:
      return { valor: texto };
  }
}

/** Categoria pela idade que a atleta completa no ano da temporada (mesma regra do banco). */
export function categoriaPelaIdade<T extends { id: string; idade_max: number }>(
  nascimentoIso: string | null | undefined,
  temporada: number | null | undefined,
  categorias: T[],
): T | null {
  if (!nascimentoIso || !/^\d{4}-/.test(nascimentoIso) || !temporada) return null;
  const idade = temporada - Number(nascimentoIso.slice(0, 4));
  return [...categorias].sort((a, b) => a.idade_max - b.idade_max).find((c) => idade <= c.idade_max) ?? null;
}
