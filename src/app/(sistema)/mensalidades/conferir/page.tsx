import { exigirPapel } from "@/lib/usuario";

export default async function Pagina() {
  await exigirPapel(["admin", "financeiro"]);
  return (
    <div className="bloco">
      <h2>A conferir</h2>
      <p style={{ margin: 0 }}>Esta parte será construída na <b>etapa 7d (conciliação dos boletos)</b>.</p>
    </div>
  );
}
