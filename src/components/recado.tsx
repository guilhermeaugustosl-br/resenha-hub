"use client";

import { useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { RECADO_COOKIE, type Recado } from "@/lib/recado-texto";

const TOM: Record<Recado["tom"], { icon: IconName; borda: string; selo: string; ms: number }> = {
  ok: { icon: "ok", borda: "border-ok/50", selo: "bg-ok/15 text-ok", ms: 4500 },
  neutro: { icon: "ok", borda: "border-amber-500/50", selo: "bg-amber-500/15 text-amber-300", ms: 4500 },
  erro: { icon: "alerta", borda: "border-ruim/50", selo: "bg-ruim/15 text-ruim", ms: 9000 },
};

/**
 * Card de "realizado", acima do menu do celular. Some sozinho; com o mouse ou o
 * foco em cima ele espera. O recado vem do cookie gravado por `recado()`.
 */
export function RecadoCard({ recado }: { recado: Recado | null }) {
  const [atual, setAtual] = useState(recado);
  const [aberto, setAberto] = useState(!!recado);
  const [parado, setParado] = useState(false);
  // Recado novo entra; o cookie já apagado (null) não derruba o que está na tela.
  if (recado && recado.id !== atual?.id) {
    setAtual(recado);
    setAberto(true);
    setParado(false);
  }

  const id = atual?.id;
  const ms = atual ? TOM[atual.tom].ms : 0;
  useEffect(() => {
    if (id) document.cookie = `${RECADO_COOKIE}=; path=/; max-age=0`;
  }, [id]);
  useEffect(() => {
    if (!id || !aberto || parado) return;
    const t = setTimeout(() => setAberto(false), ms);
    return () => clearTimeout(t);
  }, [id, ms, aberto, parado]);

  const t = atual && TOM[atual.tom];
  return (
    // A região fica sempre na página: assim o leitor de tela anuncia quando o texto chega.
    <div
      role="status"
      className="[view-transition-name:recado] pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom)+var(--faixa,0px))] z-[60] flex justify-center px-4 md:bottom-[calc(2rem+var(--faixa,0px))]"
    >
      {atual && t && (
        <div
          key={atual.id}
          data-testid="recado"
          data-aberto={aberto || undefined}
          // Só quem mexe o mouse no card segura: o cursor parado onde ele surgiu não conta.
          onMouseMove={(e) => (e.movementX || e.movementY) && setParado(true)}
          onMouseLeave={() => setParado(false)}
          onFocus={() => setParado(true)}
          onBlur={() => setParado(false)}
          className={`recado pointer-events-auto flex w-full max-w-sm items-center gap-4 rounded-cartao border bg-zinc-950 py-3 pr-1 pl-4 shadow-2xl shadow-black ${t.borda}`}
        >
          <span className={`confirmado flex size-11 shrink-0 items-center justify-center rounded-full ${t.selo}`}>
            <Icon name={t.icon} className="size-6" />
          </span>
          <div className="min-w-0 flex-1 wrap-anywhere">
            <p className="font-display text-xl leading-tight font-bold text-cream uppercase">{atual.titulo}</p>
            {atual.texto && <p className="mt-0.5 text-sm text-zinc-300">{atual.texto}</p>}
          </div>
          <button
            type="button"
            onClick={() => setAberto(false)}
            aria-label="Fechar"
            className="flex size-11 shrink-0 items-center justify-center rounded-controle text-zinc-400 hover:text-zinc-100"
          >
            <Icon name="x" className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
}
