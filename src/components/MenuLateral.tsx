"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ItemMenu } from "@/lib/perfis";

export function MenuLateral({ itens }: { itens: ItemMenu[] }) {
  const caminho = usePathname();
  return (
    <nav aria-label="Seções">
      {itens.map((item) => {
        const ativo = caminho === item.href || caminho.startsWith(item.href + "/");
        return (
          <Link key={item.href} href={item.href} prefetch={false} aria-current={ativo ? "page" : undefined}>
            {item.rotulo}
          </Link>
        );
      })}
    </nav>
  );
}
