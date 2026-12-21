import { EmConstrucao } from "@/components/EmConstrucao";
import { exigirPapel } from "@/lib/usuario";

export default async function Pagina() {
  await exigirPapel(["admin", "treinador"]);
  return <EmConstrucao titulo="Listas em PDF" etapa="etapa 6" descricao="Filtre, tire ou inclua atletas, escolha os campos e gere a listagem." />;
}
