import { NextResponse, type NextRequest } from "next/server";
import { colunasDisponiveis, carregarAtletasLista, ordenarLista, usarPaisagem } from "@/lib/listas";
import { gerarPdfListagem } from "@/lib/pdf/listagem";
import { criarClienteServidor } from "@/lib/supabase/server";

type Pedido = {
  ids: string[];
  colunas: string[];
  titulo: string;
  ordem: "nome" | "turma";
  descricaoFiltros: string;
  filtros: Record<string, unknown>;
};

const erro = (mensagem: string, status: number) => NextResponse.json({ erro: mensagem }, { status });

/** Gera o PDF da listagem e grava o registro (quem, quando, título, filtros, campos e atletas). */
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

  const { atletas, campos } = await carregarAtletasLista(supabase, ids);
  const disponiveis = colunasDisponiveis(campos);
  const colunas = (pedido.colunas ?? []).map((c) => disponiveis.find((d) => d.chave === c)).filter((c) => !!c);
  if (!colunas.length) return erro("Escolha pelo menos um campo.", 400);
  const lista = ordenarLista(atletas, pedido.ordem === "turma" ? "turma" : "nome");
  if (!lista.length) return erro("Nenhuma das atletas escolhidas foi encontrada.", 400);

  // Registro obrigatório: sem registro, não há PDF
  const { error } = await supabase.from("listas_geradas").insert({
    gerado_por: usuarioId,
    titulo,
    filtros: { ...(pedido.filtros ?? {}), descricao: pedido.descricaoFiltros, ordem: pedido.ordem },
    campos: colunas.map((c) => c.rotulo),
    qtd_atletas: lista.length,
    atleta_ids: lista.map((a) => a.id),
  });
  if (error) return erro("Não foi possível registrar a lista, por isso o PDF não foi gerado. Tente de novo.", 500);

  const pdf = await gerarPdfListagem({
    titulo,
    descricaoFiltros: String(pedido.descricaoFiltros ?? "").slice(0, 200) || "Todas as atletas",
    colunas,
    linhas: lista.map((a) => colunas.map((c) => (c.chave === "nome" ? a.nome : a.valores[c.chave] ?? ""))),
    paisagem: usarPaisagem(colunas.map((c) => c.chave)),
    grupos: pedido.ordem === "turma" ? lista.map((a) => [a.valores.nucleo, a.valores.turma].filter(Boolean).join(" · ") || "Sem matrícula") : undefined,
    geradoPor: perfil.nome,
    geradoEm: new Date(),
  });

  const arquivo = titulo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "listagem";
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${arquivo}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
