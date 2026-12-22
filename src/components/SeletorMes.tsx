"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Menu para escolher o mês do painel (as setas ‹ › continuam ao lado). */
export function SeletorMes({ atual, opcoes }: { atual: string; opcoes: { valor: string; rotulo: string; href: string }[] }) {
  const router = useRouter();
  return (
    <select className="seletor-mes" aria-label="Mês" value={atual}
      onChange={(e) => { const o = opcoes.find((x) => x.valor === e.target.value); if (o) router.push(o.href); }}>
      {opcoes.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
    </select>
  );
}

/** Guarda neste navegador o mês e os filtros do painel, para voltar a eles ao trocar de aba. */
export function LembrarFiltroPainel({ competencia, nucleo, turma }: { competencia: string; nucleo: string; turma: string }) {
  useEffect(() => {
    const valor = encodeURIComponent(JSON.stringify({ competencia, nucleo, turma }));
    document.cookie = `mensalidades_filtro=${valor}; path=/; max-age=${60 * 60 * 24 * 90}; samesite=lax`;
  }, [competencia, nucleo, turma]);
  return null;
}
