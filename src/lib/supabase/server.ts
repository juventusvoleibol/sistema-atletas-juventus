import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";

/**
 * Cliente do Supabase para o servidor (páginas, Server Actions e Route Handlers).
 * Usa o login de quem está acessando, então as regras de RLS do banco valem sempre.
 */
export async function criarClienteServidor() {
  // Avisa o Next.js que daqui em diante os dados são do momento do acesso (sessão, hora atual)
  await io();
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Chamado a partir de um Server Component: não dá para gravar cookies aqui.
            // Sem problema, porque o proxy (src/proxy.ts) já renova a sessão.
          }
        },
      },
    },
  );
}
