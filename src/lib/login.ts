import "server-only";
import { normalizarUsuario } from "./nome-usuario";
import { clienteAdmin } from "./supabase/admin";

/**
 * Login por usuário ("nome.sobrenome") ou e-mail. O Supabase entra pelo e-mail: aqui, no servidor,
 * o usuário é trocado pelo e-mail guardado por trás. Devolve null se não existir.
 */
export async function emailDoLogin(login: string): Promise<string | null> {
  const t = login.trim();
  if (t.includes("@")) return t.toLowerCase();
  const admin = clienteAdmin();
  if (!admin) return null;
  const usuario = normalizarUsuario(t);
  if (!usuario) return null;
  const { data: perfil, error } = await admin.from("perfis").select("id").eq("usuario", usuario).maybeSingle();
  // falha de configuração (ex.: permissão no banco) fica registrada no log do servidor (Vercel → Logs)
  if (error) console.error("Login por usuário: não foi possível consultar os perfis:", error.message);
  if (!perfil) return null;
  const { data, error: e2 } = await admin.auth.admin.getUserById(perfil.id as string);
  if (e2) console.error("Login por usuário: não foi possível achar o e-mail:", e2.message);
  return data.user?.email?.toLowerCase() ?? null;
}
