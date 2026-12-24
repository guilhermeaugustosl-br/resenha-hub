"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Escuta o Supabase Realtime: quando alguém entra, sai, o status muda ou o placar é salvo,
 * recarrega os dados da página (sem recarregar o navegador).
 * No celular a conexão cai quando a pessoa troca de app (CS, WhatsApp), então
 * também recarrega ao voltar para a aba e quando a internet volta.
 * O cliente do Supabase (~50 KB) é carregado depois da página aparecer.
 *
 * Com 10 pessoas no lobby, cada mudança chega para os 10 ao mesmo tempo.
 * Para não bater no servidor todo mundo junto (RH-BL-1): várias mudanças
 * seguidas viram uma recarga só, cada cliente espera um tempo aleatório e
 * há um intervalo mínimo entre recargas.
 */
const MIN_DELAY_MS = 400;
const JITTER_MS = 800;
const MIN_GAP_MS = 1500;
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
    let last = 0;
    let stop = () => {};
    let cancelled = false;
    const refresh = () => {
      if (timer) return; // já tem recarga marcada: ela pega esta mudança também
      const wait = Math.max(
        MIN_DELAY_MS + Math.random() * JITTER_MS,
        last + MIN_GAP_MS - Date.now(),
      );
      timer = setTimeout(() => {
        timer = undefined;
        last = Date.now();
        router.refresh();
      }, wait);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", refresh);

    import("@/lib/supabase/realtime")
      .then(({ realtimeClient }) => realtimeClient())
      .then((supabase) => {
        if (cancelled || !supabase) return;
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
          // Draft dos capitães e linha do tempo da partida.
          for (const table of ["match_drafts", "match_draft_picks", "match_events"])
            channel.on(
              "postgres_changes",
              { event: "*", schema: "public", table, filter: `match_id=eq.${matchId}` },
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
        // O Realtime só avisa do que muda com a assinatura já no ar. Ao ficar
        // pronta (na abertura e a cada reconexão), busca o que mudou antes disso.
        channel.on("system", {}, (m) => {
          if (m.extension === "postgres_changes" && m.status === "ok") refresh();
        });
        channel.subscribe();
        stop = () => {
          supabase.removeChannel(channel);
        };
      })
      .catch(() => {});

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
