"use client";
import { createSupabaseBrowserClient } from "./client";

/**
 * Cliente do Realtime já com o token de quem está logado (RH-BL-22).
 *
 * O Realtime confere o filtro (ex.: player_id=eq.…) com o papel do token:
 * se a assinatura sai antes de a sessão carregar (ou com o token vencido),
 * ela vai como "anon", que não lê nenhuma tabela (migração 0009), e o
 * Postgres responde "invalid column for filter player_id". Aqui a sessão é
 * lida (e renovada, se venceu) antes; sem sessão, não assina nada e a
 * página continua recarregando ao voltar para a aba.
 */
export async function realtimeClient() {
  const supabase = createSupabaseBrowserClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return null;
  await supabase.realtime.setAuth(token);
  return supabase;
}
