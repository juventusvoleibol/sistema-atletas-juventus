import { EmConstrucao } from "@/components/EmConstrucao";
import { exigirPapel } from "@/lib/usuario";

export default async function Pagina() {
  await exigirPapel(["admin", "financeiro"]);
  return <EmConstrucao titulo="Mensalidades" etapa="etapa 7" descricao="Situação pelos boletos do Sicoob e pelas baixas manuais." />;
}
