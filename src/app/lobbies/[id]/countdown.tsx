"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Contagem regressiva (check-in e timer do veto). Quando zera, recarrega a
 * página: o servidor aplica o prazo (tira quem não confirmou, ou joga pelo
 * capitão no veto).
 *
 * - `serverNow`: hora do servidor quando a página foi gerada. Corrige relógio
 *   de celular adiantado/atrasado, que fazia a conta zerar cedo demais.
 * - Se depois de zerar o servidor ainda não aplicou (atraso de rede, relógio),
 *   tenta de novo a cada poucos segundos em vez de ficar parado em 0:00.
 */
export function Countdown({
  until,
  serverNow,
  warnBelow = 60,
}: {
  until: string;
  serverNow?: number;
  /** Fica na cor de alerta abaixo desses segundos. */
  warnBelow?: number;
}) {
  const router = useRouter();
  const end = new Date(until).getTime();
  const [offset] = useState(() => (serverNow ? serverNow - Date.now() : 0));
  const [left, setLeft] = useState(() => end - (Date.now() + offset));
  useEffect(() => {
    let lastRefresh = 0;
    const tick = setInterval(() => {
      const now = Date.now();
      const ms = end - (now + offset);
      setLeft(ms);
      if (ms <= -1000 && now - lastRefresh > 4000) {
        lastRefresh = now;
        router.refresh();
      }
    }, 500);
    return () => clearInterval(tick);
  }, [end, offset, router]);
  const s = Math.max(0, Math.ceil(left / 1000));
  const text = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  return (
    <span
      className={`font-bold tabular-nums ${s <= warnBelow ? "text-ruim" : "text-amber-300"}`}
      role="timer"
      aria-live={s <= 10 ? "polite" : "off"}
      suppressHydrationWarning
    >
      {/* Últimos 10 s: cada segundo bate. */}
      {warnBelow > 0 && s > 0 && s <= 10 ? (
        <span key={s} className="chega inline-block">
          {text}
        </span>
      ) : (
        text
      )}
    </span>
  );
}
