"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { chipClass, Delta } from "@/components/data";
import { Icon, type IconName } from "@/components/icons";
import { SlotsBar } from "@/components/lobby-card";
import { Medal, type Metal } from "@/components/medal";
import { RP_BASE } from "@/lib/balance";
import { faixaRating } from "@/lib/rating-faixas";
import { rpDelta } from "@/lib/rp-fixo";

function Cartao({ titulo, texto, className = "", children }: { titulo: string; texto: string; className?: string; children: ReactNode }) {
  return (
    <section className={`painel flex flex-col gap-5 p-4 sm:p-6 ${className}`}>
      <div>
        <h3 className="font-display text-2xl leading-tight font-bold text-cream uppercase">{titulo}</h3>
        <p className="mt-1 max-w-prose text-sm text-pretty text-zinc-300">{texto}</p>
      </div>
      {children}
    </section>
  );
}

const numero = (n: number) => n.toLocaleString("pt-BR");
const rating2 = (n: number) => n.toFixed(2).replace(".", ",");

/** Quanto RP a partida renderia, com a regra de verdade (`rp-fixo.ts`). */
export function CartaoRp({ className }: { className?: string }) {
  const [venceu, setVenceu] = useState(true);
  const [rating, setRating] = useState(1.2);
  const ganho = rpDelta(venceu, rating);
  const faixa = faixaRating(rating);
  return (
    <Cartao
      titulo="Seu RP sobe com o que você joga"
      texto="Vencer é o que mais pesa. Jogar bem rende um pouco mais na vitória e segura a queda na derrota."
      className={className}
    >
      <div className="flex gap-2" role="group" aria-label="Resultado da partida">
        {[true, false].map((v) => (
          <button key={String(v)} type="button" aria-pressed={venceu === v} onClick={() => setVenceu(v)} className={`${chipClass(venceu === v)} cursor-pointer`}>
            {v ? "Vitória" : "Derrota"}
          </button>
        ))}
      </div>
      <label className="block">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm text-zinc-300">
          Seu Rating na partida
          <span className={`font-display text-xl font-bold tabular-nums ${faixa.texto}`}>
            {rating2(rating)} · {faixa.nome}
          </span>
        </span>
        <input
          type="range"
          min={0.5}
          max={1.5}
          step={0.05}
          value={rating}
          aria-valuetext={`${rating2(rating)}, ${faixa.nome}`}
          onChange={(e) => setRating(Number(e.target.value))}
          style={{ "--f": rating - 0.5 } as CSSProperties}
          className="regua mt-1 h-11 w-full cursor-pointer"
        />
      </label>
      <p aria-live="polite" className="mt-auto flex flex-wrap items-baseline gap-x-4 border-t border-zinc-700 pt-4">
        {/* Pula ao trocar o resultado. Arrastando a régua só o número muda: animar cada passo faria ele piscar. */}
        <span key={String(venceu)} className="chega inline-block font-display text-6xl leading-none font-extrabold">
          <Delta value={ganho} />
        </span>
        <span className="text-zinc-300 tabular-nums">
          de {numero(RP_BASE)} para <strong className="text-cream">{numero(RP_BASE + ganho)} RP</strong>
        </span>
      </p>
    </Cartao>
  );
}

const HORARIOS = [
  ["19h", 5],
  ["20h", 9],
  ["21h", 8],
  ["22h", 6],
] as const;

/** Marcar o horário em que dá para jogar, como na Agenda. */
export function CartaoAgenda({ className }: { className?: string }) {
  const [meus, setMeus] = useState<readonly string[]>([]);
  const fechou = HORARIOS.find(([h, n]) => meus.includes(h) && n + 1 >= 10)?.[0];
  return (
    <Cartao titulo="Marque quando dá" texto="Toque nos horários em que você joga. Bateu 10, tem mix." className={className}>
      <ul className="flex flex-col gap-2">
        {HORARIOS.map(([hora, outros]) => {
          const vou = meus.includes(hora);
          const total = outros + (vou ? 1 : 0);
          return (
            <li key={hora}>
              <button
                type="button"
                aria-pressed={vou}
                aria-label={`${hora}, ${total} de 10 jogadores`}
                onClick={() => setMeus((m) => (vou ? m.filter((x) => x !== hora) : [...m, hora]))}
                className={`aperta grid min-h-12 w-full cursor-pointer grid-cols-[2.5rem_1fr_4rem] items-center gap-3 rounded-controle border px-3 text-left ${
                  vou ? "border-amber-500 bg-amber-500/15" : "border-zinc-700 bg-zinc-900 hover:border-linha-campo"
                }`}
              >
                <span className="font-display text-lg font-bold text-cream">{hora}</span>
                <SlotsBar filled={total} max={10} />
                <span className={`flex items-center justify-end gap-1 font-display text-lg font-bold tabular-nums transition-colors ${total >= 10 ? "text-ok" : "text-zinc-100"}`}>
                  {total >= 10 && <Icon name="ok" className="chega size-4" />}
                  {total}/10
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p aria-live="polite" className="mt-auto min-h-10 text-sm text-zinc-300">
        {fechou ? (
          <strong className="chega inline-block font-medium text-ok">Fechou 10 às {fechou}! O organizador já pode abrir o lobby.</strong>
        ) : meus.length ? (
          "Marcado. Agora é esperar a galera, ou tente outro horário."
        ) : (
          "Dica: às 20h só falta um."
        )}
      </p>
    </Cartao>
  );
}

type Medalha = { code: string; title: string; description: string; icon: IconName; metal: Metal };

/** Tocar na medalha conta como se ganha. */
export function CartaoMedalhas({ medalhas, className }: { medalhas: Medalha[]; className?: string }) {
  const [code, setCode] = useState(medalhas[0].code);
  const atual = medalhas.find((m) => m.code === code)!;
  return (
    <Cartao titulo="Medalha para contar história" texto="Toque para ver como se ganha cada uma. São 13 no total." className={className}>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {medalhas.map((m) => {
          const on = m.code === code;
          return (
            <li key={m.code}>
              <button
                type="button"
                aria-pressed={on}
                aria-label={m.title}
                onClick={() => setCode(m.code)}
                className={`aperta group flex w-full cursor-pointer justify-center rounded-controle border py-3 ${on ? "border-amber-500 bg-amber-500/12" : "border-transparent hover:border-zinc-700"}`}
              >
                <span className={`transition-transform duration-200 ease-mola motion-reduce:transform-none ${on ? "scale-110" : "group-hover:-translate-y-1 group-hover:-rotate-3"}`}>
                  <Medal icon={m.icon} metal={m.metal} got />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div aria-live="polite" className="mt-auto border-t border-zinc-700 pt-4">
        <div key={code} className="rh-pop">
          <p className="font-display text-2xl leading-tight font-bold text-amber-300">{atual.title}</p>
          <p className="mt-1 text-zinc-300">{atual.description}</p>
        </div>
      </div>
    </Cartao>
  );
}
