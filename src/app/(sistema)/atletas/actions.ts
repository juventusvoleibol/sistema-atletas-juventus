"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { campoValeParaNucleo, lerValorCampo, type CampoDefinicao } from "@/lib/campos";
import { erro, type EstadoAcao } from "@/lib/estado-acao";
import { lerValor } from "@/lib/formato";
import { lerCpf, limparTexto, normalizarCelular } from "@/lib/normalizacao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { usuarioAtual } from "@/lib/usuario";

const COLUNAS_ATLETA = new Set([
  "nome", "cpf", "data_nascimento", "altura", "celular", "escola", "serie", "turno", "endereco",
  "clube_anterior", "posicao", "mao_dominante",
]);

function txt(dados: FormData, campo: string) {
  return limparTexto(String(dados.get(campo) ?? ""));
}

/** Grava a ficha (nova ou existente). Valida tudo aqui no servidor; o banco confere as permissões. */
export async function salvarAtleta(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const usuario = await usuarioAtual();
  if (usuario.papel !== "admin") return erro("Só a administração pode editar o cadastro.");
  const supabase = await criarClienteServidor();

  const id = txt(dados, "id") || null;
  const problemas: string[] = [];
  const marcados: string[] = [];
  const falha = (campo: string, msg: string) => { problemas.push(msg); marcados.push(campo); };

  // Turma e núcleo (essenciais)
  const turmaId = txt(dados, "campo_turma");
  const { data: turma } = turmaId
    ? await supabase.from("turmas").select("id, nucleo_id").eq("id", turmaId).maybeSingle()
    : { data: null };
  if (!turma) falha("campo_turma", "Escolha o núcleo e a turma.");
  const nucleoId = turma?.nucleo_id ?? null;

  const { data: camposBanco } = await supabase.from("campos_definicao").select("*").eq("ativo", true).order("ordem");
  const campos = ((camposBanco ?? []) as CampoDefinicao[]).filter((c) => campoValeParaNucleo(c, nucleoId));

  const atleta: Record<string, unknown> = {};
  const extras: Record<string, unknown> = {};
  const matricula: Record<string, unknown> = { turma_id: turmaId };

  for (const c of campos) {
    if (c.tipo === "turma") continue;
    const nome = `campo_${c.chave}`;
    const lido = lerValorCampo(c, dados.get(nome));
    if (lido.erro) { falha(nome, lido.erro); continue; }
    if (c.obrigatorio && (lido.valor === null || lido.valor === "")) { falha(nome, `Preencha "${c.rotulo}".`); continue; }
    if (c.local === "atleta" && COLUNAS_ATLETA.has(c.chave)) atleta[c.chave] = lido.valor;
    else if (c.local === "matricula") {
      if (c.chave === "situacao") matricula.situacao = lido.valor ? String(lido.valor).toLowerCase() : "ativa";
      else matricula[c.chave] = lido.valor;
    } else extras[c.chave] = lido.valor;
  }
  for (const [chave, msg] of [["nome", 'Preencha "Nome completo".'], ["cpf", "Preencha um CPF válido."], ["data_nascimento", 'Preencha "Data de nascimento".']]) {
    if (!atleta[chave] && !marcados.includes(`campo_${chave}`)) falha(`campo_${chave}`, msg);
  }
  atleta.dados_extras = extras;
  atleta.categoria_manual_id = txt(dados, "categoria_manual") || null;

  const temporada = Number(txt(dados, "temporada"));
  if (!Number.isInteger(temporada)) falha("temporada", "Escolha a temporada da matrícula.");
  matricula.temporada = temporada;

  // Responsáveis
  const total = Number(txt(dados, "resp_total")) || 0;
  const financeiro = txt(dados, "resp_financeiro");
  const responsaveis: Record<string, unknown>[] = [];
  const parentescos: string[] = [];
  for (let i = 0; i < total; i++) {
    const nome = txt(dados, `resp_${i}_nome`);
    const cpfBruto = txt(dados, `resp_${i}_cpf`);
    const celular = txt(dados, `resp_${i}_celular`);
    const email = txt(dados, `resp_${i}_email`).toLowerCase();
    const parentesco = txt(dados, `resp_${i}_parentesco`) || "outro";
    if (!nome && !cpfBruto && !celular && !email) continue; // bloco vazio: ignora
    if (!nome) { falha(`resp_${i}_nome`, "Toda pessoa responsável precisa de nome."); continue; }
    const cpf = lerCpf(cpfBruto);
    if (cpf.erro) { falha(`resp_${i}_cpf`, `CPF de ${nome}: ${cpf.erro}`); continue; }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { falha(`resp_${i}_email`, `E-mail de ${nome} não parece válido.`); continue; }
    if ((parentesco === "pai" || parentesco === "mae") && parentescos.includes(parentesco)) {
      falha(`resp_${i}_parentesco`, `Há mais de ${parentesco === "pai" ? "um pai" : "uma mãe"}. Use outro parentesco.`);
      continue;
    }
    parentescos.push(parentesco);
    responsaveis.push({
      id: txt(dados, `resp_${i}_id`) || null,
      nome, cpf: cpf.valor ?? "", celular: normalizarCelular(celular) ?? "", email, parentesco,
      financeiro: financeiro === String(i),
    });
  }
  if (!responsaveis.length) falha("resp_0_nome", "Cadastre pelo menos uma pessoa responsável, com nome.");
  if (responsaveis.length && !responsaveis.some((r) => r.financeiro)) {
    if (responsaveis.length === 1) responsaveis[0].financeiro = true;
    else falha("resp_financeiro", "Marque quem é a pessoa responsável financeira.");
  }

  // Desconto
  const tipoDesconto = txt(dados, "desconto_tipo");
  let financeiroDados: Record<string, unknown> = { desconto_tipo: null };
  if (tipoDesconto) {
    const valor = lerValor(txt(dados, "desconto_valor"));
    if (valor === null || Number.isNaN(valor)) falha("desconto_valor", "Informe o valor do desconto, por exemplo 10 ou 50,00.");
    else if (tipoDesconto === "percentual" && valor > 100) falha("desconto_valor", "O percentual de desconto vai até 100.");
    financeiroDados = { desconto_tipo: tipoDesconto, desconto_valor: valor, desconto_motivo: txt(dados, "desconto_motivo") };
  }

  if (problemas.length) {
    return { erro: problemas.length === 1 ? problemas[0] : `Corrija ${problemas.length} itens: ${problemas.join(" ")}`, campos: marcados, vez: Date.now() };
  }

  const { data: novoId, error } = await supabase.rpc("salvar_atleta", {
    dados: { id, atleta, matricula, responsaveis, financeiro: financeiroDados },
  });
  if (error) {
    if (error.code === "23505" && /cpf/i.test(error.message + (error.details ?? ""))) {
      return { erro: "Já existe outra atleta com este CPF. Procure por ele na lista de atletas.", campos: ["campo_cpf"], vez: Date.now() };
    }
    if (error.code === "23505") return erro("Algum dado repete o de outro cadastro (por exemplo, o CPF de uma pessoa responsável). Confira.");
    if (error.code === "P0001" || error.code === "P0002") return erro(error.message);
    return erro("Não foi possível salvar. Confira os dados e tente de novo; se continuar, avise quem cuida do sistema.");
  }

  revalidatePath("/atletas", "layout");
  redirect(`/atletas/${novoId}?${id ? "salvo" : "criada"}=1`);
}

export async function excluirAtletaDefinitivo(_: EstadoAcao, dados: FormData): Promise<EstadoAcao> {
  const usuario = await usuarioAtual();
  if (usuario.papel !== "admin") return erro("Só a administração pode fazer a exclusão definitiva.");
  const id = txt(dados, "id");
  const motivo = txt(dados, "motivo");
  const confirmacao = txt(dados, "confirmacao");
  const nome = txt(dados, "nome");
  if (!motivo) return erro("Informe o motivo (ex.: pedido da família em dd/mm/aaaa).");
  if (confirmacao.toUpperCase() !== nome.toUpperCase()) return erro("Para confirmar, digite o nome completo da atleta exatamente como aparece no cadastro.");

  const supabase = await criarClienteServidor();
  const { error } = await supabase.rpc("excluir_atleta_lgpd", { p_atleta: id, p_motivo: motivo });
  if (error) return erro(error.code === "P0001" || error.code === "42501" ? error.message : "Não foi possível excluir. Tente de novo.");
  revalidatePath("/atletas", "layout");
  redirect("/atletas?excluida=1");
}
