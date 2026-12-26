"use client";

import { useState } from "react";
import { VALORES } from "@/components/rogue";
import { Trilho } from "./trilho";

const NA_PRATICA: Record<string, string> = {
  R: "Na hora do round, call limpa. Entre um mapa e outro, papo, zoeira e um cafezinho... ou uma ceva gelada hahaha",
  Ø: "Errou a smoke? Acontece. Aqui ninguém xinga nem humilha, e quem insiste nisso fica de fora.",
  G: "Ganhando ou perdendo, a partida acaba com um gg. Amanhã o time pode ser outro.",
  U: "Você joga com gente que conhece pelo nick, e não com nove estranhos de uma fila.",
  E: "Todo mundo quer ganhar, mas ninguém está trabalhando. A ideia é fechar o dia rindo.",
};

/** As cinco letras da tag. Tocar em uma conta o que ela quer dizer na prática. */
export function Valores() {
  const [ativa, setAtiva] = useState<string>("R");
  const nome = VALORES.find(([letra]) => letra === ativa)![1];
  return (
    <div className="painel overflow-hidden">
      <ul className="relative grid grid-cols-5 divide-x divide-zinc-700 border-b border-zinc-700">
        {VALORES.map(([letra, valor]) => {
          const on = letra === ativa;
          return (
            <li key={letra}>
              <button
                type="button"
                aria-pressed={on}
                aria-label={`${letra}, ${valor}`}
                onClick={() => setAtiva(letra)}
                className={`group relative flex w-full cursor-pointer flex-col items-center gap-2 px-1 py-5 -outline-offset-4 transition-colors sm:py-8 ${on ? "bg-amber-500/12" : "hover:bg-zinc-100/4"}`}
              >
                <span
                  className={`font-brush text-5xl leading-none transition-transform duration-200 ease-mola group-active:scale-90 motion-reduce:transform-none sm:text-8xl ${
                    letra === "Ø" ? "text-[#b81d19]" : "text-cream"
                  } ${on ? "scale-110" : "group-hover:-translate-y-1"}`}
                >
                  {letra}
                </span>
                <span className={`font-display text-lg leading-tight font-bold uppercase transition-colors max-sm:hidden ${on ? "text-amber-300" : "text-zinc-300"}`}>{valor}</span>
              </button>
            </li>
          );
        })}
        <li aria-hidden className="contents">
          <Trilho opcoes={5} atual={VALORES.findIndex(([letra]) => letra === ativa)} />
        </li>
      </ul>
      <div aria-live="polite" className="min-h-34 p-4 sm:min-h-28 sm:p-6">
        <div key={ativa} className="rh-pop">
          <p className="font-display text-xl font-bold text-amber-300 uppercase">{nome}</p>
          <p className="mt-1 max-w-2xl text-base text-pretty text-zinc-100 sm:text-lg">{NA_PRATICA[ativa]}</p>
        </div>
      </div>
    </div>
  );
}
