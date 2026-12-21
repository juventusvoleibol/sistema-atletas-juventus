import { EmConstrucao } from "@/components/EmConstrucao";
import { exigirPapel } from "@/lib/usuario";

export default async function Pagina() {
  await exigirPapel(["admin"]);
  return <EmConstrucao titulo="Administração" etapa="etapa 3" descricao="Campos do cadastro, núcleos e preços, usuários e registro das listas geradas." />;
}
