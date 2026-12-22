import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Cliente com a CHAVE SECRETA do Supabase: só existe no servidor (o "server-only" impede
 * que vá para o navegador). Usado apenas para: criar e desativar logins, senha provisória,
 * e controlar tentativas de login.
 * Toda ação que usa este cliente confere antes, com o login de quem chama, que é admin.
 */
export function clienteAdmin() {
  const chave = process.env.SUPABASE_SECRET_KEY;
  if (!chave) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, chave, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export const SEM_CHAVE_SECRETA =
  "A chave secreta do Supabase não está configurada no servidor (SUPABASE_SECRET_KEY). Veja o passo a passo da etapa 9.";
