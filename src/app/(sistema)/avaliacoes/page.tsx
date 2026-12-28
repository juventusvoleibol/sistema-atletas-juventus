import { EmConstrucao } from "@/components/EmConstrucao";
import { exigirPapel } from "@/lib/usuario";

/** Avaliações e testes físicos: fica para uma versão futura (CLAUDE.md, seção 2). */
export default async function Avaliacoes() {
  await exigirPapel(["admin", "treinador"]);
  return (
    <EmConstrucao
      titulo="Avaliações"
      descricao="Avaliações e testes físicos das atletas, com a evolução de cada atleta ao longo das temporadas."
      aviso={<>Esta tela será construída <b>numa próxima versão</b> do sistema.</>}
    />
  );
}
