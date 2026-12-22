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

/**
 * Guarda neste navegador o mês e os filtros do painel, para voltar a eles ao trocar de aba.
 * Se o painel abriu sem mês no endereço (ex.: pela aba) e o que está na tela não é o guardado
 * (o navegador pode ter reaproveitado uma cópia antiga da página), leva direto ao guardado.
 */
export function LembrarFiltroPainel({ competencia, nucleo, turma }: { competencia: string; nucleo: string; turma: string }) {
  const router = useRouter();
  useEffect(() => {
    const semParametros = !new URLSearchParams(window.location.search).toString();
    if (semParametros) {
      const bruto = document.cookie.split("; ").find((c) => c.startsWith("mensalidades_filtro="))?.slice("mensalidades_filtro=".length);
      try {
        const g = bruto ? JSON.parse(decodeURIComponent(bruto)) as { competencia?: string; nucleo?: string; turma?: string } : null;
        if (g?.competencia && (g.competencia !== competencia || (g.nucleo ?? "") !== nucleo || (g.turma ?? "") !== turma)) {
          const p = new URLSearchParams({ competencia: g.competencia, ...(g.nucleo ? { nucleo: g.nucleo } : {}), ...(g.turma ? { turma: g.turma } : {}) });
          router.replace(`/mensalidades?${p}`);
          return;
        }
      } catch { /* valor guardado inválido: segue com o que está na tela */ }
    }
    const valor = encodeURIComponent(JSON.stringify({ competencia, nucleo, turma }));
    document.cookie = `mensalidades_filtro=${valor}; path=/; max-age=${60 * 60 * 24 * 90}; samesite=lax`;
  }, [competencia, nucleo, turma, router]);
  return null;
}
