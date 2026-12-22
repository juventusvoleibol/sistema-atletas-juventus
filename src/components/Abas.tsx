"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type Aba = { href: string; rotulo: string; exata?: boolean; tambem?: string[] };

/** Abas que são links (cada aba é uma página). */
export function Abas({ abas }: { abas: Aba[] }) {
  const caminho = usePathname();
  return (
    <nav className="abas" aria-label="Abas da administração">
      {abas.map((a) => {
        const dentro = (h: string) => caminho === h || caminho.startsWith(h + "/");
        const ativa = (a.exata ? caminho === a.href : dentro(a.href)) || (a.tambem ?? []).some(dentro);
        return (
          <Link key={a.href} href={a.href} prefetch={false} aria-current={ativa ? "page" : undefined}>
            {a.rotulo}
          </Link>
        );
      })}
    </nav>
  );
}
