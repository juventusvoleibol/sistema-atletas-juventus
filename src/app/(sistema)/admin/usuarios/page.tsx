import { exigirPapel } from "@/lib/usuario";

export default async function Pagina() {
  await exigirPapel(["admin"]);
  return (
    <div className="bloco">
      <h2>Usuários</h2>
      <p style={{ margin: 0 }}>Esta parte será construída na <b>próximas etapas</b>.</p>
    </div>
  );
}
