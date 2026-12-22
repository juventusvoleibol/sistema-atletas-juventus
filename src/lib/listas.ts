/**
 * Listas em PDF (CLAUDE.md, seção 8): colunas disponíveis e dados de cada atleta já formatados.
 * Usado pela tela (filtros e prévia) e pelo servidor que gera o PDF, para os dois mostrarem o mesmo.
 */
import { campoValeParaNucleo, SITUACOES, type CampoDefinicao } from "./campos";
import { anoAtual } from "./formato";
import { formatarCpf, formatarData } from "./normalizacao";
import type { criarClienteServidor } from "./supabase/server";

type Cliente = Awaited<ReturnType<typeof criarClienteServidor>>;

export type Coluna = { chave: string; rotulo: string; grupo: "Atleta" | "Responsáveis" };

export type AtletaLista = {
  id: string;
  nome: string;
  nucleoId: string | null;
  turmaId: string | null;
  categoriaId: string | null;
  situacao: string; // ativa, afastada, desligada ou "sem" (sem matrícula)
  idade: number | null;
  valores: Record<string, string>; // chave da coluna → texto já formatado
};

const COLUNAS_RESPONSAVEIS: Coluna[] = [
  { chave: "mae.nome", rotulo: "Nome da mãe", grupo: "Responsáveis" },
  { chave: "mae.cpf", rotulo: "CPF da mãe", grupo: "Responsáveis" },
  { chave: "mae.celular", rotulo: "Celular da mãe", grupo: "Responsáveis" },
  { chave: "mae.email", rotulo: "E-mail da mãe", grupo: "Responsáveis" },
  { chave: "pai.nome", rotulo: "Nome do pai", grupo: "Responsáveis" },
  { chave: "pai.cpf", rotulo: "CPF do pai", grupo: "Responsáveis" },
  { chave: "pai.celular", rotulo: "Celular do pai", grupo: "Responsáveis" },
  { chave: "pai.email", rotulo: "E-mail do pai", grupo: "Responsáveis" },
  { chave: "fin.nome", rotulo: "Responsável financeiro", grupo: "Responsáveis" },
  { chave: "fin.celular", rotulo: "Celular do responsável financeiro", grupo: "Responsáveis" },
];

/** Colunas que podem ir para a lista: todos os campos em uso da atleta + responsáveis. */
export function colunasDisponiveis(campos: CampoDefinicao[]): Coluna[] {
  const daAtleta: Coluna[] = [];
  for (const c of campos.filter((x) => x.ativo).sort((a, b) => a.ordem - b.ordem)) {
    if (c.tipo === "turma") {
      daAtleta.push({ chave: "nucleo", rotulo: "Núcleo", grupo: "Atleta" }, { chave: "turma", rotulo: "Turma", grupo: "Atleta" });
    } else {
      daAtleta.push({ chave: c.chave, rotulo: c.rotulo, grupo: "Atleta" });
    }
    if (c.chave === "data_nascimento") {
      daAtleta.push({ chave: "idade", rotulo: "Idade (no ano)", grupo: "Atleta" }, { chave: "categoria", rotulo: "Categoria", grupo: "Atleta" });
    }
  }
  return [...daAtleta, ...COLUNAS_RESPONSAVEIS];
}

function texto(chave: string, valor: unknown): string {
  if (valor === null || valor === undefined || valor === "") return "";
  if (chave === "cpf") return formatarCpf(String(valor));
  if (chave === "altura") return Number(valor).toFixed(2).replace(".", ",");
  if (typeof valor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valor)) return formatarData(valor);
  if (typeof valor === "boolean") return valor ? "Sim" : "Não";
  return String(valor);
}

/** Busca e formata os dados das atletas (todas, ou só as dos ids). Respeita o RLS de quem pede. */
export async function carregarAtletasLista(supabase: Cliente, ids?: string[]): Promise<{ atletas: AtletaLista[]; campos: CampoDefinicao[] }> {
  const { data: camposBanco } = await supabase.from("campos_definicao").select("*").eq("ativo", true).order("ordem");
  const campos = (camposBanco ?? []) as CampoDefinicao[];

  type Linha = Record<string, unknown>;
  const buscar = async (tabela: string, colunas: string, campoId: string): Promise<Linha[]> => {
    if (!ids) {
      const { data } = await supabase.from(tabela).select(colunas).limit(5000);
      return (data ?? []) as unknown as Linha[];
    }
    const saida: Linha[] = [];
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await supabase.from(tabela).select(colunas).in(campoId, ids.slice(i, i + 200));
      saida.push(...((data ?? []) as unknown as Linha[]));
    }
    return saida;
  };

  const [resumos, atletas, matriculas, ligacoes] = await Promise.all([
    buscar("vw_atletas", "id, nome, nucleo_id, nucleo_nome, turma_id, turma_nome, categoria_id, categoria_nome, situacao, temporada, matricula_id", "id"),
    buscar("atletas", "*", "id"),
    buscar("matriculas", "atleta_id, temporada, situacao, data_entrada", "atleta_id"),
    buscar("atleta_responsaveis", "atleta_id, parentesco, financeiro, responsaveis(nome, cpf, celular, email)", "atleta_id"),
  ]);

  const porId = new Map(atletas.map((a) => [a.id as string, a]));
  const ano = anoAtual();
  const lista: AtletaLista[] = resumos.map((r) => {
    const a = porId.get(r.id as string) ?? {};
    const m = matriculas.filter((x) => x.atleta_id === r.id).sort((x, y) => (y.temporada as number) - (x.temporada as number))[0];
    const extras = (a.dados_extras ?? {}) as Record<string, unknown>;
    const valores: Record<string, string> = {};
    for (const c of campos) {
      if (c.tipo === "turma") continue;
      if (!campoValeParaNucleo(c, r.nucleo_id as string | null) && c.nucleos_ids?.length) { valores[c.chave] = ""; continue; }
      if (c.chave === "situacao") valores[c.chave] = SITUACOES.find((s) => s.valor === r.situacao)?.rotulo ?? "Sem matrícula";
      else if (c.local === "matricula") valores[c.chave] = texto(c.chave, m?.[c.chave]);
      else if (c.local === "extra") valores[c.chave] = texto(c.chave, extras[c.chave]);
      else valores[c.chave] = texto(c.chave, a[c.chave]);
    }
    const nascimento = a.data_nascimento as string | undefined;
    const idade = nascimento ? ((r.temporada as number | null) ?? ano) - Number(nascimento.slice(0, 4)) : null;
    valores.nucleo = (r.nucleo_nome as string) ?? "";
    valores.turma = (r.turma_nome as string) ?? "";
    valores.categoria = (r.categoria_nome as string) ?? "";
    valores.idade = idade === null ? "" : String(idade);

    type Resp = { nome: string; cpf: string | null; celular: string | null; email: string | null };
    const daAtleta = ligacoes.filter((l) => l.atleta_id === r.id);
    const resp = (filtro: (l: Linha) => boolean) => daAtleta.find(filtro)?.responsaveis as Resp | undefined;
    for (const [prefixo, achar] of [["mae", (l: Linha) => l.parentesco === "mae"], ["pai", (l: Linha) => l.parentesco === "pai"], ["fin", (l: Linha) => !!l.financeiro]] as const) {
      const p = resp(achar);
      valores[`${prefixo}.nome`] = p?.nome ?? "";
      valores[`${prefixo}.cpf`] = p?.cpf ? formatarCpf(p.cpf) : "";
      valores[`${prefixo}.celular`] = p?.celular ?? "";
      valores[`${prefixo}.email`] = p?.email ?? "";
    }

    return {
      id: r.id as string,
      nome: r.nome as string,
      nucleoId: (r.nucleo_id as string) ?? null,
      turmaId: (r.turma_id as string) ?? null,
      categoriaId: (r.categoria_id as string) ?? null,
      situacao: (r.situacao as string) ?? "sem",
      idade,
      valores,
    };
  });
  lista.sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR"));
  return { atletas: lista, campos };
}

/** Ordem da lista: alfabética (padrão) ou por turma e depois nome. */
export function ordenarLista(atletas: AtletaLista[], ordem: "nome" | "turma"): AtletaLista[] {
  const porNome = (a: AtletaLista, b: AtletaLista) => a.nome.localeCompare(b.nome, "pt-BR");
  if (ordem === "nome") return [...atletas].sort(porNome);
  return [...atletas].sort((a, b) =>
    (a.valores.nucleo ?? "").localeCompare(b.valores.nucleo ?? "", "pt-BR") ||
    (a.valores.turma ?? "").localeCompare(b.valores.turma ?? "", "pt-BR") || porNome(a, b));
}

/** Paisagem quando a tabela não cabe em pé (muitas colunas ou colunas largas). */
export function usarPaisagem(colunas: string[]): boolean {
  const larguras: Record<string, number> = { nome: 3, endereco: 3, "mae.nome": 2.5, "pai.nome": 2.5, "fin.nome": 2.5, "mae.email": 2.5, "pai.email": 2.5, escola: 2, cpf: 2, "mae.cpf": 2, "pai.cpf": 2 };
  const total = colunas.reduce((s, c) => s + (larguras[c] ?? 1.5), 0.6);
  return colunas.length > 5 || total > 11;
}
