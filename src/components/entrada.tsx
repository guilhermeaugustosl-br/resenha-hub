import type { ReactNode } from "react";
import { FundoMapas } from "@/app/lobbies/fundo-mapas";
import { cenarioDaVez } from "@/app/lobbies/fundos";

/** Porta do site (entrar, convite, senha esquecida): o vídeo dos mapas atrás, a chamada e o formulário. */
export function Entrada({ chamada = "Bora pro mix?", children }: { chamada?: string; children: ReactNode }) {
  return (
    <div className="ambiente ambiente-mapas mx-auto grid max-w-md items-center gap-5 md:min-h-[62dvh] md:max-w-none md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] md:gap-12">
      <FundoMapas inicio={cenarioDaVez()} />
      <div className="flex flex-col gap-2 md:gap-4">
        <p className="font-display text-4xl leading-none font-bold text-balance text-cream uppercase drop-shadow-[0_2px_12px_rgb(0_0_0/0.8)] md:text-7xl">
          {chamada}
        </p>
        <p className="max-w-sm text-sm text-zinc-100 drop-shadow-[0_1px_6px_rgb(0_0_0/0.9)] md:text-lg">
          Lobby, times, veto e ranking da Resenha num lugar só.
        </p>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
