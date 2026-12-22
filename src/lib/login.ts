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
  const { data: perfil } = await admin.from("perfis").select("id").eq("usuario", usuario).maybeSingle();
  if (!perfil) return null;
  const { data } = await admin.auth.admin.getUserById(perfil.id as string);
  return data.user?.email?.toLowerCase() ?? null;
}
