"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Escuta o Supabase Realtime: quando alguém entra, sai, o status muda ou o placar é salvo,
 * recarrega os dados da página (sem recarregar o navegador).
 * No celular a conexão cai quando a pessoa troca de app (CS, WhatsApp), então
 * também recarrega ao voltar para a aba e quando a internet volta.
 * O cliente do Supabase (~50 KB) é carregado depois da página aparecer.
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
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stop = () => {};
    let cancelled = false;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 250);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", refresh);

    import("@/lib/supabase/client").then(({ createSupabaseBrowserClient }) => {
      if (cancelled) return;
      const supabase = createSupabaseBrowserClient();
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
        // Placar de cada mapa: quem salvou não é o único a ver na hora.
        channel.on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "match_maps",
            filter: `match_id=eq.${matchId}`,
          },
          refresh,
        );
      }
      channel.subscribe();
      stop = () => {
        supabase.removeChannel(channel);
      };
    });

    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", refresh);
      stop();
    };
  }, [lobbyId, matchId, router]);
  return null;
}
