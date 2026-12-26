import Link from "next/link";
import { CELL } from "@/components/data";
import { Icon } from "@/components/icons";
import { Skeleton } from "@/components/skeleton";
import { FaceitLevel } from "@/components/faceit-level";
import { externalRanks, premierColor, type ExternalRanks } from "@/lib/external-ranks";

function Box({ label, children, hint }: { label: string; children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className={`${CELL} flex min-w-0 flex-col gap-1 p-4`}>
      <dt className="text-sm text-zinc-300">{label}</dt>
      <dd className="flex min-h-10 items-center gap-2">{children}</dd>
      {hint && <dd className="text-meta text-zinc-300">{hint}</dd>}
    </div>
  );
}

function Ext({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-zinc-100">
      {children}
    </a>
  );
}

const dash = <span className="font-display text-2xl font-bold text-zinc-100">–</span>;

type Props = { steamId: string | null; own: boolean };

/** Faceit e Premier do jogador, pelo SteamID público. */
export async function ExternalRanksSection({ steamId, own }: Props) {
  const r: ExternalRanks | null = steamId ? await externalRanks(steamId) : null;
  const f = r?.faceit ?? null;
  // Texto em inglês exigido pelas regras da API do Leetify, assim como o crédito no rodapé.
  const viewOnLeetify = <Ext href={`https://leetify.com/app/profile/${steamId}`}>View on Leetify</Ext>;
  const editar = (
    <Link href="/perfil" className="text-amber-300 underline">
      preencha no perfil
    </Link>
  );

  return (
    <div className="painel overflow-hidden">
      <dl className="grid grid-cols-2">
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
              <FaceitLevel level={f.level} size={40} />
              {f.elo !== null && (
                <span className="font-display text-xl font-bold tabular-nums text-cream">
                  {f.elo.toLocaleString("pt-BR")}
                  <span className="ml-1 text-xs font-normal text-zinc-300">elo</span>
                </span>
              )}
            </>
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
              viewOnLeetify
            ) : (
              <>
                {r?.leetify === "ok" ? (
                  <span className="block">Sem pontuação no Premier agora. {viewOnLeetify}</span>
                ) : r?.leetify === "indisponivel" ? (
                  <span className="block">Não deu para consultar o Premier agora.</span>
                ) : own ? (
                  <span className="block">
                    Falta ligar sua conta do Leetify.{" "}
                    <Link href="/perfil#premier" className="text-amber-300 underline">
                      Veja como
                    </Link>
                  </span>
                ) : (
                  <span className="block">Sem conta no Leetify.</span>
                )}
                <Ext href={`https://csstats.gg/player/${steamId}`}>ver no csstats.gg</Ext>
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
      </dl>

      {r?.leetify === "ok" && (
        <p className="border-t border-zinc-700 px-4 py-2 text-meta text-zinc-300">
          <Ext href="https://leetify.com">Data Provided by Leetify</Ext>
        </p>
      )}

      {steamId && (
        <a
          href={`https://csrep.gg/player/${steamId}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-12 items-center justify-between gap-2 border-t border-zinc-700 px-4 py-2 text-sm hover:bg-superficie-alta"
        >
          <span>
            <span className="font-medium text-zinc-100">Ver no CSRep</span>
            <span className="text-zinc-300">, com Trust Score, Gamers Club e histórico completo</span>
          </span>
          <Icon name="externo" className="size-5 text-amber-300" />
        </a>
      )}
    </div>
  );
}

export function ExternalRanksSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-2">
      <Skeleton className="h-36" />
      <Skeleton className="h-36" />
    </div>
  );
}
