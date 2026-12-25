import type { ReactNode } from "react";
import { mapArtStyle } from "@/components/map-art";
import { Dash } from "@/components/data";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";
import { MIN_MAPAS_DESTAQUE } from "@/lib/mapas";
import { raioXMapas } from "@/lib/mapas-db";

export const metadata = { title: "Mapas · RESENHA HUB" };

function Numero({ label, valor }: { label: string; valor: ReactNode }) {
  return (
    <div className="flex flex-col justify-between">
      <span className="text-meta text-zinc-400">{label}</span>
      <span className="font-display text-xl leading-tight font-bold text-zinc-100 tabular-nums">{valor}</span>
    </div>
  );
}

const num = (x: number, casas = 0) =>
  x.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: Math.max(casas, 1) });
const pct = (x: number | null) => (x === null ? <Dash /> : `${Math.round(x)}%`);

export default async function MapasPage() {
  const me = await requirePlayer();
  const mapas = await raioXMapas(getDb() as AnyDb, me.id);
  const total = mapas.reduce((s, m) => s + m.jogados, 0);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Mapas">
        <p>
          Raio-X de cada mapa nas partidas da Resenha: quanto é jogado, vetado, como costumam terminar e quem manda nele.
          {total === 0 && " Os números aparecem depois da primeira partida encerrada."}
        </p>
      </PageHeader>
      <ul className="grid gap-4 md:grid-cols-2">
        {mapas.map((m) => (
          <li key={m.mapId} className="flex flex-col gap-3 painel overflow-hidden p-4">
            <div
              style={mapArtStyle(m.name)}
              className="-mx-4 -mt-4 flex min-h-24 items-end justify-between gap-2 px-4 pb-3 shadow-[inset_0_-40px_40px_-10px_rgb(0_0_0/0.6)]"
            >
              <h2 className="font-display text-2xl leading-none font-bold tracking-wide text-cream uppercase">{m.name}</h2>
              <span className="flex items-center gap-2 text-sm text-zinc-100">
                {m.jogados} {m.jogados === 1 ? "vez" : "vezes"}
                {!m.inPool && <Badge>fora do pool</Badge>}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
              <Numero label="Escolhido" valor={String(m.picks)} />
              <Numero label="Banido" valor={String(m.bans)} />
              <Numero label="Rounds" valor={m.mediaRounds === null ? <Dash /> : num(m.mediaRounds)} />
              <Numero label="Começou CT e ganhou" valor={pct(m.vitoriaComecouCT)} />
              <Numero label="Quem escolheu ganhou" valor={pct(m.vitoriaQuemEscolheu)} />
              <Numero label="Você" valor={m.meu ? `${m.meu.v}V ${m.meu.d}D` : <Dash />} />
            </div>
            {m.maisApertado && (
              <p className="text-meta text-zinc-400">
                Mais apertado {m.maisApertado} · mais largo {m.maisLargo}
              </p>
            )}
            {m.destaques.length > 0 && (
              <div>
                <h3 className="mb-1 text-sm text-zinc-300">
                  Quem manda (K/D, mín. {MIN_MAPAS_DESTAQUE} mapas)
                </h3>
                <ol className="flex flex-col gap-0.5 text-sm">
                  {m.destaques.map((d, i) => (
                    <li key={d.playerId} className="flex justify-between gap-2">
                      <span className="truncate">
                        <span className="text-zinc-400">{i + 1}.</span> {d.nickname}
                      </span>
                      <span className="text-zinc-300 tabular-nums">
                        {num(d.kd, 2)} · ADR {d.adr === null ? "–" : num(d.adr)}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
