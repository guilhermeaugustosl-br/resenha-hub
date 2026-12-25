import type { ReactNode } from "react";
import { FundoMapas } from "@/app/lobbies/fundo-mapas";
import { cenarioDaVez } from "@/app/lobbies/fundos";
import { CartazRogue } from "@/components/rogue";

/** Porta do site (entrar, convite, senha esquecida): o vídeo dos mapas atrás, o cartaz da RØGUE, a chamada e o formulário. */
export function Entrada({ chamada = "Bora pro mix?", children }: { chamada?: string; children: ReactNode }) {
  return (
    <div className="ambiente ambiente-mapas mx-auto grid max-w-md items-center gap-5 md:min-h-[62dvh] md:max-w-none md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] md:gap-12">
      <FundoMapas inicio={cenarioDaVez()} />
      <div className="flex flex-col items-center gap-2 text-center md:gap-4">
        <CartazRogue sizes="(min-width: 768px) 440px, 60vw" className="w-[60vw] max-w-[250px] md:w-full md:max-w-[440px]" />
        <p className="font-display text-2xl leading-none font-bold text-balance text-cream uppercase drop-shadow-[0_2px_12px_rgb(0_0_0/0.8)] md:text-4xl">
          {chamada}
        </p>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
