"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const MIN_DELAY_MS = 300;
const JITTER_MS = 700;
const MIN_GAP_MS = 1500;

/**
 * Atualiza a agenda quando alguém marca ou desmarca, ou quando um lobby abre,
 * enche ou muda (Supabase Realtime), e ao voltar para a aba (no celular a
 * conexão cai ao trocar para o WhatsApp/CS).
 */
export function AgendaLive() {
  const router = useRouter();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = 0;
    let stop = () => {};
    let cancelled = false;
    // Várias mudanças seguidas (marcar todos) viram uma recarga só, e 50 pessoas
    // na página não recarregam no mesmo milissegundo.
    const refresh = () => {
      if (timer) return;
      const wait = Math.max(MIN_DELAY_MS + Math.random() * JITTER_MS, last + MIN_GAP_MS - Date.now());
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
        const channel = supabase.channel("agenda");
        for (const table of ["availability_votes", "lobbies", "lobby_players"])
          channel.on("postgres_changes", { event: "*", schema: "public", table }, refresh);
        // Assinatura no ar (abertura e reconexão): busca o que mudou antes disso.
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
  }, [router]);
  return null;
}
