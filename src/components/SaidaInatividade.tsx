"use client";

import { useEffect } from "react";
import { sairPorInatividade } from "@/app/acesso-actions";

const LIMITE_MS = 8 * 60 * 60 * 1000; // 8 horas sem usar o sistema (decisão da etapa 9)
const CHAVE = "juventus_ultima_atividade";

/**
 * Sai automaticamente depois de 8 horas sem usar o sistema. A última atividade fica guardada
 * no navegador e vale para todas as abas; se o computador ficou ligado (ou o navegador
 * fechado) por mais de 8 horas, ao voltar a pessoa precisa entrar de novo.
 */
export function SaidaInatividade() {
  useEffect(() => {
    let ultimoRegistro = 0;
    const agora = () => Date.now();
    const ler = () => Number(localStorage.getItem(CHAVE) || 0);
    const registrar = () => {
      if (agora() - ultimoRegistro < 30000) return; // no máximo a cada 30 segundos
      ultimoRegistro = agora();
      localStorage.setItem(CHAVE, String(ultimoRegistro));
    };
    const conferir = () => {
      const ultima = ler();
      if (ultima && agora() - ultima > LIMITE_MS) {
        localStorage.removeItem(CHAVE);
        void sairPorInatividade();
        return true;
      }
      return false;
    };
    if (!conferir()) { ultimoRegistro = 0; registrar(); }
    const eventos = ["mousedown", "keydown", "scroll", "touchstart"] as const;
    eventos.forEach((e) => window.addEventListener(e, registrar, { passive: true }));
    const relogio = window.setInterval(conferir, 60000);
    const aoVoltar = () => { if (document.visibilityState === "visible") conferir(); };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      eventos.forEach((e) => window.removeEventListener(e, registrar));
      window.clearInterval(relogio);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, []);
  return null;
}
