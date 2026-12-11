"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Contagem regressiva do check-in. Quando zera, recarrega a página: o servidor
 * aplica o prazo (tira quem não confirmou e sobe a fila).
 */
export function Countdown({ until }: { until: string }) {
  const router = useRouter();
  const end = new Date(until).getTime();
  const [left, setLeft] = useState(() => end - Date.now());
  useEffect(() => {
    let refreshed = false;
    const tick = setInterval(() => {
      const ms = end - Date.now();
      setLeft(ms);
      if (ms <= -1500 && !refreshed) {
        refreshed = true;
        router.refresh();
      }
    }, 500);
    return () => clearInterval(tick);
  }, [end, router]);
  const s = Math.max(0, Math.ceil(left / 1000));
  const text = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  return (
    <span className={`font-bold tabular-nums ${s <= 60 ? "text-red-400" : "text-amber-300"}`} aria-live="polite" suppressHydrationWarning>
      {text}
    </span>
  );
}
