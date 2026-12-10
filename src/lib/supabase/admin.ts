import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Cliente com a chave service_role: ignora RLS e acessa a API admin do Auth.
 * Usar SÓ no servidor e só depois de checar permissão.
 */
export function createSupabaseAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY não configurada");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
