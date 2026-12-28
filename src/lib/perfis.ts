export type Papel = "admin" | "financeiro" | "treinador";

export const NOMES_PAPEIS: Record<Papel, string> = {
  admin: "Administração",
  financeiro: "Financeiro",
  treinador: "Treinador",
};

export type ItemMenu = { href: string; rotulo: string; papeis: Papel[] };

/** Menu lateral. Cada item aparece só para os perfis listados (seção 10 do CLAUDE.md). */
export const MENU: ItemMenu[] = [
  { href: "/inicio", rotulo: "Início", papeis: ["admin", "financeiro", "treinador"] },
  { href: "/atletas", rotulo: "Atletas", papeis: ["admin", "financeiro", "treinador"] },
  { href: "/importar", rotulo: "Importar formulários", papeis: ["admin"] },
  { href: "/listas", rotulo: "Listas em PDF", papeis: ["admin", "treinador"] },
  { href: "/avaliacoes", rotulo: "Avaliações", papeis: ["admin", "treinador"] },
  { href: "/mensalidades", rotulo: "Mensalidades", papeis: ["admin", "financeiro"] },
  { href: "/admin", rotulo: "Administração", papeis: ["admin"] },
];

export function menuDoPapel(papel: Papel): ItemMenu[] {
  return MENU.filter((item) => item.papeis.includes(papel));
}

/** O perfil pode abrir esta rota? Rotas fora do menu são liberadas para todos os perfis logados. */
export function podeAcessar(papel: Papel, caminho: string): boolean {
  const item = MENU.find((i) => caminho === i.href || caminho.startsWith(i.href + "/"));
  return item ? item.papeis.includes(papel) : true;
}
