import Link from "next/link";
import { Skeleton } from "@/components/skeleton";
import { externalRanks, faceitLevelColor, premierColor, type ExternalRanks } from "@/lib/external-ranks";

function Box({ label, children, hint }: { label: string; children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="surface flex flex-col gap-1 px-3 py-2.5">
      <div className="eyebrow text-zinc-500">{label}</div>
      <div className="flex min-h-9 items-center gap-2">{children}</div>
      {hint && <div className="text-xs text-zinc-500">{hint}</div>}
    </div>
  );
}

function Ext({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline hover:text-zinc-300">
      {children}
    </a>
  );
}

const dash = <span className="text-sm text-zinc-500">–</span>;

type Props = { steamId: string | null; gcId: string | null; gcLevel: number | null; own: boolean };

/** Faceit, Gamers Club e Premier do jogador. */
export async function ExternalRanksSection({ steamId, gcId, gcLevel, own }: Props) {
  const r: ExternalRanks | null = steamId ? await externalRanks(steamId) : null;
  const f = r?.faceit ?? null;
  const editar = (
    <Link href="/perfil" className="text-amber-400 underline">
      preencha no perfil
    </Link>
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Box
          label="Faceit"
          hint={
            !steamId ? (
              own ? editar : "sem SteamID no perfil"
            ) : f ? (
              f.url ? <Ext href={f.url}>{f.nickname ?? "ver perfil"}</Ext> : "via Leetify"
            ) : r?.faceitConfigured ? (
              "conta não encontrada"
            ) : (
              "integração sendo ligada"
            )
          }
        >
          {f ? (
            <>
              <span
                className={`flex size-9 items-center justify-center rounded-full border-2 font-display text-lg font-bold tabular-nums ${faceitLevelColor(f.level)}`}
                title={`Level ${f.level} na Faceit`}
              >
                {f.level}
              </span>
              {f.elo !== null && (
                <span className="font-display text-xl font-bold tabular-nums text-cream">
                  {f.elo.toLocaleString("pt-BR")}
                  <span className="ml-1 text-xs font-normal text-zinc-500">elo</span>
                </span>
              )}
            </>
          ) : (
            dash
          )}
        </Box>

        <Box
          label="Gamers Club"
          hint={
            gcId ? (
              <Ext href={`https://gamersclub.com.br/player/${gcId}`}>ver perfil</Ext>
            ) : own ? (
              editar
            ) : (
              "não informado"
            )
          }
        >
          {gcLevel ? (
            <span
              className="flex size-9 items-center justify-center rounded-md border-2 border-sky-500 font-display text-lg font-bold tabular-nums text-sky-300"
              title={`Level ${gcLevel} na GC (informado pelo jogador)`}
            >
              {gcLevel}
            </span>
          ) : (
            dash
          )}
        </Box>

        <Box
          label="Premier"
          hint={
            !steamId ? (
              own ? editar : "sem SteamID no perfil"
            ) : r?.premier != null ? (
              "via Leetify"
            ) : (
              <>
                <Ext href={`https://csstats.gg/player/${steamId}`}>ver no csstats.gg</Ext>
                {own && (
                  <span className="block">
                    Para aparecer aqui, entre uma vez no <Ext href="https://leetify.com">leetify.com</Ext> com a Steam.
                  </span>
                )}
              </>
            )
          }
        >
          {r?.premier != null ? (
            <span
              className={`rounded-md border-2 px-2 py-0.5 font-display text-xl font-bold tabular-nums ${premierColor(r.premier)}`}
            >
              {r.premier.toLocaleString("pt-BR")}
            </span>
          ) : (
            dash
          )}
        </Box>
      </div>

      {steamId && (
        <a
          href={`https://csrep.gg/player/${steamId}`}
          target="_blank"
          rel="noopener noreferrer"
          className="surface flex items-center justify-between gap-2 px-3 py-2.5 text-sm hover:bg-zinc-900"
        >
          <span>
            <span className="font-semibold text-cream">Ver no CSRep</span>
            <span className="text-zinc-500"> · Trust Score e histórico completo</span>
          </span>
          <span aria-hidden className="text-amber-400">
            ↗
          </span>
        </a>
      )}
    </div>
  );
}

export function ExternalRanksSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <Skeleton className="h-[86px]" />
      <Skeleton className="h-[86px]" />
      <Skeleton className="h-[86px]" />
    </div>
  );
}
