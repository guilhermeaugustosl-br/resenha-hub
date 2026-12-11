"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * Escuta o Supabase Realtime: quando alguém entra, sai ou o status muda,
 * recarrega os dados da página (sem recarregar o navegador).
 * No celular a conexão cai quando a pessoa troca de app (CS, WhatsApp), então
 * também recarrega ao voltar para a aba e quando a internet volta.
 */
export function LiveRefresh({
  lobbyId,
  matchId,
}: {
  lobbyId: string;
  matchId?: string;
}) {
  const router = useRouter();
  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 250);
    };
    const channel = supabase
      .channel(`lobby-${lobbyId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "lobby_players",
          filter: `lobby_id=eq.${lobbyId}`,
        },
        refresh,
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "lobbies",
          filter: `id=eq.${lobbyId}`,
        },
        refresh,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "matches",
          filter: `lobby_id=eq.${lobbyId}`,
        },
        refresh,
      );
    if (matchId) {
      channel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "veto_actions",
          filter: `match_id=eq.${matchId}`,
        },
        refresh,
      );
    }
    channel.subscribe();
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", refresh);
      supabase.removeChannel(channel);
    };
  }, [lobbyId, matchId, router]);
  return null;
}
