"use client";

import { useSearchParams } from "next/navigation";

/** Mostra a mensagem de sucesso que uma ação deixou no endereço (?aviso=...). */
export function AvisoDaUrl() {
  const aviso = useSearchParams().get("aviso");
  if (!aviso) return null;
  return <div className="aviso" role="status">{aviso}</div>;
}
