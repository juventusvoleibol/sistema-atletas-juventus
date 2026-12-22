import { ListasBuilder } from "@/components/ListasBuilder";
import type { MembroComissao } from "@/lib/comissao";
import { carregarAtletasLista, colunasDisponiveis } from "@/lib/listas";
import { ordenarTurmas } from "@/lib/ordem";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";

/** Listas em PDF: admin e treinadores. */
export default async function Listas() {
  const usuario = await exigirPapel(["admin", "treinador"]);
  const supabase = await criarClienteServidor();
  const [{ atletas, campos }, { data: nucleos }, { data: turmas }, { data: categorias }, { data: minhas }] = await Promise.all([
    carregarAtletasLista(supabase),
    supabase.from("nucleos").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("turmas").select("id, nome, nucleo_id").eq("ativo", true),
    supabase.from("regras_categoria").select("id, nome").order("idade_max", { ascending: false }),
    supabase.from("turma_comissao").select("turma_id, comissao_tecnica!inner(perfil_id)").eq("comissao_tecnica.perfil_id", usuario.id),
  ]);
  const [{ data: membros }, { data: ligacoes }] = await Promise.all([
    supabase.from("comissao_tecnica").select("id, nome, funcao, celular, cpf, data_nascimento, email").eq("ativo", true).order("nome"),
    supabase.from("turma_comissao").select("turma_id, membro_id"),
  ]);
  const comissao: MembroComissao[] = (membros ?? []).map((m) => ({
    ...(m as Omit<MembroComissao, "turmas">),
    turmas: (ligacoes ?? []).filter((l) => l.membro_id === m.id).map((l) => l.turma_id as string),
  }));

  return (
    <>
      <div className="topo">
        <div>
          <h1>Listas em PDF</h1>
          <p className="sub">Filtre, tire ou inclua atletas, escolha os campos e baixe a listagem. Toda lista gerada fica registrada.</p>
        </div>
      </div>
      <ListasBuilder
        atletas={atletas}
        colunas={colunasDisponiveis(campos)}
        nucleos={(nucleos ?? []) as { id: string; nome: string }[]}
        turmas={ordenarTurmas((turmas ?? []) as { id: string; nome: string; nucleo_id: string }[])}
        categorias={(categorias ?? []) as { id: string; nome: string }[]}
        minhasTurmas={(minhas ?? []).map((m) => m.turma_id as string)}
        nomeUsuario={usuario.nome}
        comissao={comissao}
      />
    </>
  );
}
