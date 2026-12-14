"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Atualiza a agenda quando alguém marca ou desmarca (Supabase Realtime) e ao
 * voltar para a aba (no celular a conexão cai ao trocar para o WhatsApp/CS).
 */
export function AgendaLive() {
  const router = useRouter();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stop = () => {};
    let cancelled = false;
    // Espalha um pouco: 50 pessoas na página não recarregam no mesmo milissegundo.
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 300 + Math.random() * 700);
    };
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", refresh);
    import("@/lib/supabase/client").then(({ createSupabaseBrowserClient }) => {
      if (cancelled) return;
      const supabase = createSupabaseBrowserClient();
      const channel = supabase
        .channel("agenda")
        .on("postgres_changes", { event: "*", schema: "public", table: "availability_votes" }, refresh)
        .subscribe();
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
  }, [router]);
  return null;
}
