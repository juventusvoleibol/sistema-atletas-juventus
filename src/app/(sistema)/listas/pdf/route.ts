import { NextResponse, type NextRequest } from "next/server";
import { colunasDisponiveis, carregarAtletasLista, ordenarLista } from "@/lib/listas";
import { gerarPdfListagem } from "@/lib/pdf/listagem";
import { gerarWordListagem } from "@/lib/word/listagem";
import { CAMPOS_COMISSAO, FUNCOES_COMISSAO } from "@/lib/comissao";
import { formatarCpf, formatarData } from "@/lib/normalizacao";
import { criarClienteServidor } from "@/lib/supabase/server";

type Pedido = {
  ids: string[];
  colunas: string[];
  titulo: string;
  ordem: "nome" | "turma";
  descricaoFiltros: string;
  filtros: Record<string, unknown>;
  comissao?: string[];
  camposComissao?: string[];
  /** coluna em branco para assinatura */
  assinatura?: boolean;
  /** "pdf" (padrão) ou "word" (documento editável .docx) */
  formato?: "pdf" | "word";
};

const erro = (mensagem: string, status: number) => NextResponse.json({ erro: mensagem }, { status });

/** Gera a listagem (PDF ou Word) e grava o registro (quem, quando, título, filtros, campos e atletas). */
export async function POST(request: NextRequest) {
  const supabase = await criarClienteServidor();
  const { data: sessao } = await supabase.auth.getClaims();
  const usuarioId = sessao?.claims?.sub;
  if (!usuarioId) return erro("Sua sessão expirou. Entre de novo.", 401);
  const { data: perfil } = await supabase.from("perfis").select("nome, papel, ativo").eq("id", usuarioId).maybeSingle();
  if (!perfil?.ativo || !["admin", "treinador"].includes(perfil.papel)) return erro("Seu perfil não pode gerar listas.", 403);

  let pedido: Pedido;
  try {
    pedido = await request.json();
  } catch {
    return erro("Pedido inválido.", 400);
  }
  const ids = [...new Set((pedido.ids ?? []).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))];
  if (!ids.length) return erro("Inclua pelo menos uma atleta.", 400);
  if (ids.length > 3000) return erro("Lista grande demais.", 400);
  const titulo = String(pedido.titulo ?? "").trim().slice(0, 120) || "Listagem de Atletas";
  const word = pedido.formato === "word";
  const assinatura = pedido.assinatura === true;

  const { atletas, campos } = await carregarAtletasLista(supabase, ids);
  const disponiveis = colunasDisponiveis(campos);
  const colunas = (pedido.colunas ?? []).map((c) => disponiveis.find((d) => d.chave === c)).filter((c) => !!c);
  if (!colunas.length) return erro("Escolha pelo menos um campo.", 400);
  const lista = ordenarLista(atletas, pedido.ordem === "turma" ? "turma" : "nome");
  if (!lista.length) return erro("Nenhuma das atletas escolhidas foi encontrada.", 400);

  // Comissão técnica (bloco separado no fim do PDF)
  const idsComissao = [...new Set((pedido.comissao ?? []).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 100);
  const camposComissao = CAMPOS_COMISSAO.filter((c) => (pedido.camposComissao ?? []).includes(c.chave));
  const { data: membros } = idsComissao.length
    ? await supabase.from("comissao_tecnica").select("id, nome, funcao, celular, cpf, data_nascimento, email").in("id", idsComissao).order("nome")
    : { data: [] };
  const comissao = (membros ?? []).length ? {
    colunas: [{ chave: "nome", rotulo: "Nome" }, ...camposComissao.map((c) => ({ chave: c.chave, rotulo: c.rotulo }))],
    linhas: (membros ?? []).map((m) => [m.nome as string, ...camposComissao.map((c) => {
      const v = m[c.chave as keyof typeof m] as string | null;
      if (!v) return "";
      return c.chave === "funcao" ? FUNCOES_COMISSAO[v] ?? v : c.chave === "cpf" ? formatarCpf(v) : c.chave === "data_nascimento" ? formatarData(v) : v;
    })]),
  } : undefined;

  // Registro obrigatório: sem registro, não há PDF
  const { error } = await supabase.from("listas_geradas").insert({
    gerado_por: usuarioId,
    titulo,
    filtros: {
      ...(pedido.filtros ?? {}), descricao: pedido.descricaoFiltros, ordem: pedido.ordem, formato: word ? "word" : "pdf",
      ...(comissao ? { comissao: { ids: (membros ?? []).map((m) => m.id), campos: comissao.colunas.map((c) => c.rotulo) } } : {}),
    },
    campos: [...colunas.map((c) => c.rotulo), ...(assinatura ? ["Assinatura"] : [])],
    qtd_atletas: lista.length,
    atleta_ids: lista.map((a) => a.id),
  });
  if (error) return erro("Não foi possível registrar a lista, por isso o arquivo não foi gerado. Tente de novo.", 500);

  const dados = {
    titulo,
    descricaoFiltros: String(pedido.descricaoFiltros ?? "").slice(0, 200) || "Todas as atletas",
    colunas,
    linhas: lista.map((a) => colunas.map((c) => (c.chave === "nome" ? a.nome : a.valores[c.chave] ?? ""))),
    assinatura,
    grupos: pedido.ordem === "turma" ? lista.map((a) => [a.valores.nucleo, a.valores.turma].filter(Boolean).join(" · ") || "Sem matrícula") : undefined,
    geradoPor: perfil.nome,
    geradoEm: new Date(),
    comissao,
  };
  const conteudo = word ? await gerarWordListagem(dados) : await gerarPdfListagem(dados);

  const arquivo = titulo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "listagem";
  return new NextResponse(new Uint8Array(conteudo), {
    headers: {
      "Content-Type": word ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/pdf",
      "Content-Disposition": `attachment; filename="${arquivo}.${word ? "docx" : "pdf"}"`,
      "Cache-Control": "no-store",
    },
  });
}
