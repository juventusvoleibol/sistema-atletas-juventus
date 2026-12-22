import { Abas } from "@/components/Abas";
import { exigirPapel } from "@/lib/usuario";

const ABAS = [
  { href: "/admin", rotulo: "Núcleos e preços", exata: true, tambem: ["/admin/nucleos"] },
  { href: "/admin/temporadas", rotulo: "Temporadas" },
  { href: "/admin/categorias", rotulo: "Categorias" },
  { href: "/admin/campos", rotulo: "Campos do cadastro" },
  { href: "/admin/comissao", rotulo: "Comissão técnica" },
  { href: "/admin/usuarios", rotulo: "Usuários" },
  { href: "/admin/listas", rotulo: "Listas geradas" },
];

export default async function LayoutAdmin({ children }: { children: React.ReactNode }) {
  await exigirPapel(["admin"]);
  return (
    <>
      <div className="topo">
        <div>
          <h1>Administração</h1>
          <p className="sub">Núcleos, turmas e preços, temporadas, categorias, campos do cadastro, comissão técnica, usuários e registro das listas geradas.</p>
        </div>
      </div>
      <Abas abas={ABAS} />
      {children}
    </>
  );
}
