import { redirect } from "next/navigation";
import { proximoPasso } from "@/lib/acesso";
import { criarClienteServidor } from "@/lib/supabase/server";

/** Decide qual passo de segurança falta (o sistema manda para cá quando falta algum). */
export default async function Seguranca() {
  const supabase = await criarClienteServidor();
  redirect(await proximoPasso(supabase));
}
