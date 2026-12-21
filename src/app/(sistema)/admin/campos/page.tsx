import { exigirPapel } from "@/lib/usuario";

export default async function Pagina() {
  await exigirPapel(["admin"]);
  return (
    <div className="bloco">
      <h2>Campos do cadastro</h2>
      <p style={{ margin: 0 }}>Esta parte será construída na <b>etapa 4</b>.</p>
    </div>
  );
}
