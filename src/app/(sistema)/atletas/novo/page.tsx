import Link from "next/link";
import { FormAtleta } from "@/components/FormAtleta";
import { carregarApoioFormulario } from "@/lib/ficha";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirPapel } from "@/lib/usuario";
import { salvarAtleta } from "../actions";

/** Cadastro manual (casos avulsos). O caminho principal é a importação dos formulários. */
export default async function NovaAtleta() {
  await exigirPapel(["admin"]);
  const supabase = await criarClienteServidor();
  const apoio = await carregarApoioFormulario(supabase);

  return (
    <>
      <Link href="/atletas" className="link voltar">Voltar para atletas</Link>
      <div className="ficha-topo">
        <div className="faixa" aria-hidden="true" />
        <div className="ficha-dados">
          <h1>Cadastrar atleta</h1>
          <p className="sub">Use para casos avulsos. O caminho principal é a importação dos formulários.</p>
        </div>
      </div>
      <FormAtleta
        acao={salvarAtleta}
        novo
        podeEditar
        verFinanceiro
        campos={apoio.campos}
        nucleos={apoio.nucleos}
        turmas={apoio.turmas}
        categorias={apoio.categorias}
        categoriaCalculada=""
        temporadas={apoio.temporadas}
        valores={{
          id: null,
          campos: { situacao: "Ativa" },
          nucleoId: "",
          turmaId: "",
          temporada: apoio.temporadas[0] ?? null,
          categoriaManualId: "",
          responsaveis: [],
          desconto: { tipo: "", valor: "", motivo: "" },
        }}
      />
    </>
  );
}
