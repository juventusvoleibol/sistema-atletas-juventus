import { EmConstrucao } from "@/components/EmConstrucao";
import { exigirPapel } from "@/lib/usuario";

export default async function Pagina() {
  await exigirPapel(["admin"]);
  return <EmConstrucao titulo="Importar formulários" etapa="etapa 5" descricao="Envie a planilha de respostas do Google Forms de um núcleo." />;
}
