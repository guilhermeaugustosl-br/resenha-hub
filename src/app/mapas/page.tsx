import { PageHero } from "@/components/page-hero";
import { mapArtStyle } from "@/components/map-art";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";
import { MIN_MAPAS_DESTAQUE } from "@/lib/mapas";
import { raioXMapas } from "@/lib/mapas-db";

export const metadata = { title: "Mapas · RESENHA HUB" };

function Numero({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-sm text-zinc-400">{label}</span>
      <span className="font-display text-2xl leading-tight font-bold tabular-nums text-cream">{valor}</span>
    </div>
  );
}

const pct = (x: number | null) => (x === null ? "—" : `${Math.round(x)}%`);

export default async function MapasPage() {
  const me = await requirePlayer();
  const mapas = await raioXMapas(getDb() as AnyDb, me.id);
  const total = mapas.reduce((s, m) => s + m.jogados, 0);

  return (
    <div className="flex flex-col gap-4">
      <PageHero map="dust2" kicker="Raio-X do pool" title="Mapas">
        Raio-X de cada mapa nas partidas da Resenha: quanto é jogado, vetado, como costumam terminar e quem manda nele.
          {total === 0 && " Os números aparecem depois da primeira partida encerrada."}
      </PageHero>
      <ul className="grid gap-4 sm:grid-cols-2">
        {mapas.map((m) => (
          <li key={m.mapId} className="flex flex-col gap-3 overflow-hidden surface p-4">
            <div
              style={mapArtStyle(m.name)}
              className="-mx-4 -mt-4 flex min-h-48 items-end sm:min-h-56 justify-between gap-2 px-4 pb-3 shadow-[inset_0_-40px_40px_-10px_rgb(0_0_0/0.6)]"
            >
              <h2 className="font-display text-5xl leading-none font-extrabold tracking-normal text-cream uppercase">{m.name}</h2>
              <span className="text-sm text-zinc-200">
                {m.jogados} {m.jogados === 1 ? "vez" : "vezes"}
                {!m.inPool && " · fora do pool"}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-sm">
              <Numero label="Escolhido" valor={String(m.picks)} />
              <Numero label="Banido" valor={String(m.bans)} />
              <Numero label="Rounds" valor={m.mediaRounds === null ? "—" : String(m.mediaRounds)} />
              <Numero label="Começou CT e ganhou" valor={pct(m.vitoriaComecouCT)} />
              <Numero label="Quem escolheu ganhou" valor={pct(m.vitoriaQuemEscolheu)} />
              <Numero label="Você" valor={m.meu ? `${m.meu.v}V ${m.meu.d}D` : "—"} />
            </div>
            {m.maisApertado && (
              <p className="text-xs text-zinc-500">
                Mais apertado {m.maisApertado} · mais largo {m.maisLargo}
              </p>
            )}
            {m.destaques.length > 0 && (
              <div>
                <h3 className="mb-1 text-xs uppercase tracking-wide text-zinc-500">
                  Quem manda (K/D, mín. {MIN_MAPAS_DESTAQUE} mapas)
                </h3>
                <ol className="flex flex-col gap-0.5 text-sm">
                  {m.destaques.map((d, i) => (
                    <li key={d.playerId} className="flex justify-between gap-2">
                      <span className="truncate">
                        <span className="text-zinc-500">{i + 1}.</span> {d.nickname}
                      </span>
                      <span className="tabular-nums text-zinc-400">
                        {d.kd.toFixed(2)} · ADR {d.adr ?? "—"}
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
