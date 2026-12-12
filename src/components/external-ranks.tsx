import Link from "next/link";
import { Skeleton } from "@/components/skeleton";
import {
  externalRanks,
  faceitLevelColor,
  premierColor,
} from "@/lib/external-ranks";

function Box({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: React.ReactNode;
}) {
  return (
    <div className="surface flex flex-col gap-1 px-3 py-2.5">
      <div className="eyebrow text-zinc-500">{label}</div>
      <div className="flex min-h-9 items-center gap-2">{children}</div>
      {hint && <div className="text-xs text-zinc-500">{hint}</div>}
    </div>
  );
}

const missing = (text: string) => (
  <span className="text-sm text-zinc-500">{text}</span>
);

/** Level da Faceit e pontos do Premier, pelo SteamID público do jogador. */
export async function ExternalRanksSection({
  steamId,
  own,
}: {
  steamId: string | null;
  own: boolean;
}) {
  if (!steamId) {
    return (
      <p className="surface px-3 py-2.5 text-sm text-zinc-500">
        {own ? (
          <>
            Preencha seu SteamID no{" "}
            <Link href="/perfil" className="text-amber-400 underline">
              perfil
            </Link>{" "}
            para mostrar aqui seu level da Faceit e seus pontos do Premier.
          </>
        ) : (
          "Sem SteamID no perfil, então não dá para mostrar Faceit e Premier."
        )}
      </p>
    );
  }

  const r = await externalRanks(steamId);
  const f = r.faceit;

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        <Box
          label="Faceit"
          hint={
            f ? (
              f.url ? (
                <a
                  href={f.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:text-zinc-300"
                >
                  {f.nickname ?? "ver perfil"}
                </a>
              ) : (
                "via Leetify"
              )
            ) : r.faceitConfigured ? (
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
                  <span className="ml-1 text-xs font-normal text-zinc-500">
                    elo
                  </span>
                </span>
              )}
            </>
          ) : (
            missing("–")
          )}
        </Box>
        <Box
          label="Premier"
          hint={
            r.premier !== null ? (
              "via Leetify"
            ) : r.leetify ? (
              "sem Premier nesta temporada"
            ) : (
              <>
                precisa de conta no{" "}
                <a
                  href="https://leetify.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:text-zinc-300"
                >
                  Leetify
                </a>
              </>
            )
          }
        >
          {r.premier !== null ? (
            <span
              className={`rounded-md border-2 px-2 py-0.5 font-display text-xl font-bold tabular-nums ${premierColor(r.premier)}`}
            >
              {r.premier.toLocaleString("pt-BR")}
            </span>
          ) : (
            missing("–")
          )}
        </Box>
      </div>
      <a
        href={`https://csrep.gg/player/${steamId}`}
        target="_blank"
        rel="noopener noreferrer"
        className="surface flex items-center justify-between gap-2 px-3 py-2.5 text-sm hover:bg-zinc-900"
      >
        <span>
          <span className="font-semibold text-cream">Ver no CSRep</span>
          <span className="text-zinc-500">
            {" "}
            · Trust Score, Gamers Club e histórico do Premier
          </span>
        </span>
        <span aria-hidden className="text-amber-400">
          ↗
        </span>
      </a>
    </div>
  );
}

export function ExternalRanksSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-2">
      <Skeleton className="h-[86px]" />
      <Skeleton className="h-[86px]" />
    </div>
  );
}
