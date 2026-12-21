import type { CampoDefinicao } from "./campos";
import { anoAtual } from "./formato";
import { formatarCpf, formatarData } from "./normalizacao";
import { ordenarTurmas } from "./ordem";
import type { criarClienteServidor } from "./supabase/server";

type Cliente = Awaited<ReturnType<typeof criarClienteServidor>>;

/** Listas que o formulário da atleta precisa: campos, núcleos, turmas, categorias e temporadas. */
export async function carregarApoioFormulario(supabase: Cliente) {
  const [{ data: campos }, { data: nucleos }, { data: turmas }, { data: categorias }, { data: temporadas }] = await Promise.all([
    supabase.from("campos_definicao").select("*").order("ordem").order("rotulo"),
    supabase.from("nucleos").select("id, nome, ativo").order("nome"),
    supabase.from("turmas").select("id, nome, nucleo_id, ativo"),
    supabase.from("regras_categoria").select("id, nome, idade_max").order("idade_max", { ascending: false }),
    supabase.from("temporadas").select("ano").gte("ano", anoAtual()).order("ano"),
  ]);
  return {
    campos: (campos ?? []) as CampoDefinicao[],
    nucleos: (nucleos ?? []).filter((n) => n.ativo).map((n) => ({ id: n.id as string, nome: n.nome as string })),
    todosNucleos: (nucleos ?? []) as { id: string; nome: string; ativo: boolean }[],
    turmas: ordenarTurmas((turmas ?? []) as { id: string; nome: string; nucleo_id: string; ativo: boolean }[]),
    categorias: (categorias ?? []) as { id: string; nome: string; idade_max: number }[],
    temporadas: (temporadas ?? []).map((t) => t.ano as number),
  };
}

/** Valor de uma coluna da atleta para preencher o campo do formulário. */
export function valorParaFormulario(chave: string, valor: unknown): string {
  if (valor === null || valor === undefined) return "";
  if (chave === "cpf") return formatarCpf(String(valor));
  if (chave === "altura") return Number(valor).toFixed(2).replace(".", ",");
  if (chave === "situacao") return String(valor)[0].toUpperCase() + String(valor).slice(1);
  return String(valor);
}

// ---------------------------------------------------------------------------
// Histórico de alterações (auditoria) em texto legível
// ---------------------------------------------------------------------------

const ROTULOS_FIXOS: Record<string, string> = {
  nome: "Nome", cpf: "CPF", data_nascimento: "Data de nascimento", categoria_manual_id: "Categoria escolhida à mão",
  turma_id: "Turma", temporada: "Temporada", situacao: "Situação", data_entrada: "Data de entrada",
  celular: "Celular", email: "E-mail", parentesco: "Parentesco", financeiro: "Responsável financeiro",
  desconto_tipo: "Tipo de desconto", desconto_valor: "Valor do desconto", desconto_motivo: "Motivo do desconto",
  responsavel_id: "Pessoa responsável", dados_extras: "Campos extras",
};
const IGNORAR = new Set(["id", "atleta_id", "criado_em", "atualizado_em", "criado_por", "nome_normalizado", "importacao_id"]);
const TABELAS: Record<string, string> = {
  atletas: "Cadastro", matriculas: "Matrícula", responsaveis: "Pessoa responsável",
  atleta_responsaveis: "Ligação com responsável", atleta_financeiro: "Desconto",
};

export type ItemHistorico = { quando: string; quem: string; oQue: string; detalhes: string[] };

export function descreverHistorico(
  linhas: { tabela: string; acao: string; antes: Record<string, unknown> | null; depois: Record<string, unknown> | null; usuario_id: string | null; criado_em: string }[],
  apoio: { campos: CampoDefinicao[]; turmas: { id: string; nome: string }[]; categorias: { id: string; nome: string }[]; perfis: Record<string, string>; responsaveis: Record<string, string> },
): ItemHistorico[] {
  const rotulo = (k: string) => apoio.campos.find((c) => c.chave === k)?.rotulo ?? ROTULOS_FIXOS[k] ?? k;
  const mostrar = (k: string, v: unknown): string => {
    if (v === null || v === undefined || v === "") return "vazio";
    if (typeof v === "boolean") return v ? "sim" : "não";
    if (typeof v === "number") return String(v).replace(".", ",");
    if (k === "turma_id") return apoio.turmas.find((t) => t.id === v)?.nome ?? "turma removida";
    if (k === "categoria_manual_id") return apoio.categorias.find((c) => c.id === v)?.nome ?? "—";
    if (k === "responsavel_id") return apoio.responsaveis[String(v)] ?? "pessoa responsável";
    if (k === "cpf") return formatarCpf(String(v));
    if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return formatarData(v);
    if (typeof v === "object") return Object.entries(v as object).map(([a, b]) => `${rotulo(a)}: ${b ?? "vazio"}`).join("; ") || "vazio";
    return String(v);
  };
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

  return linhas.map((l) => {
    const tabela = TABELAS[l.tabela] ?? l.tabela;
    let oQue = "";
    const detalhes: string[] = [];
    if (l.acao === "exclusao_lgpd") oQue = "Exclusão definitiva (LGPD)";
    else if (!l.antes && !l.depois) oQue = `${tabela}: dados apagados (LGPD)`;
    else if (l.acao === "insert") {
      oQue = `${tabela}: criado`;
      if (l.tabela === "atleta_responsaveis") detalhes.push(`${mostrar("responsavel_id", l.depois?.responsavel_id)} (${mostrar("parentesco", l.depois?.parentesco)})`);
    } else if (l.acao === "delete") {
      oQue = `${tabela}: removido`;
      if (l.tabela === "atleta_responsaveis") detalhes.push(mostrar("responsavel_id", l.antes?.responsavel_id));
    } else {
      oQue = `${tabela}: alterado`;
      for (const k of Object.keys(l.depois ?? {})) {
        if (IGNORAR.has(k)) continue;
        detalhes.push(`${rotulo(k)}: ${mostrar(k, l.antes?.[k])} → ${mostrar(k, l.depois?.[k])}`);
      }
    }
    return {
      quando: hora.format(new Date(l.criado_em)),
      quem: l.usuario_id ? apoio.perfis[l.usuario_id] ?? "usuário removido" : "sistema (importação ou carga inicial)",
      oQue,
      detalhes,
    };
  });
}
