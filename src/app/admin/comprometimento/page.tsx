import { and, asc, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import Link from "next/link";
import { revokePenalty } from "@/app/actions/discipline";
import { Card } from "@/components/ui";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { COMMITMENT, commitmentColor, matchesToRecover, ratingPenalty } from "@/lib/commitment";
import { commitmentOf } from "@/lib/commitment-db";
import { reasonLabel } from "@/lib/discipline";
import { dateTimeBR } from "@/lib/format";
import { getSettings } from "@/lib/penalties-db";
import type { AnyDb } from "@/lib/lobby-db";
import { hasRole } from "@/lib/permissions";
import { FaltaForm } from "./falta-form";
import { SettingsForm } from "./settings-form";
import { rpDiff } from "@/lib/balance";

export const metadata = { title: "Comprometimento · RESENHA HUB" };

const oneDecimal = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export default async function CommitmentAdminPage() {
  const me = await requirePlayer("organizer");
  const db = getDb();
  const settings = await getSettings(db as AnyDb);
  const p = schema.penalties;
  const player = alias(schema.players, "player");
  const author = alias(schema.players, "author");
  const reviser = alias(schema.players, "reviser");

  const history = await db
    .select({
      id: p.id,
      kind: p.kind,
      reason: p.reason,
      note: p.note,
      lobbyId: p.lobbyId,
      createdAt: p.createdAt,
      revokedAt: p.revokedAt,
      revokeNote: p.revokeNote,
      player: player.nickname,
      author: author.nickname,
      reviser: reviser.nickname,
    })
    .from(p)
    .innerJoin(player, eq(player.id, p.playerId))
    .leftJoin(author, eq(author.id, p.createdBy))
    .leftJoin(reviser, eq(reviser.id, p.revokedBy))
    .orderBy(desc(p.createdAt))
    .limit(100);

  const players = await db
    .select({ id: schema.players.id, nickname: schema.players.nickname })
    .from(schema.players)
    .where(and(eq(schema.players.status, "active"), eq(schema.players.isTest, false)))
    .orderBy(asc(sql`lower(${schema.players.nickname})`));

  const commitment = await commitmentOf(db as AnyDb, players.map((x) => x.id));
  const below = players
    .map((x) => ({ ...x, c: commitment.get(x.id) }))
    .filter((x) => x.c && x.c.score < COMMITMENT.max)
    .sort((a, b) => a.c!.score - b.c!.score);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Comprometimento</h1>
        <p className="text-sm text-zinc-400">
          Ninguém é suspenso. Quem não confirma presença no check-in perde {COMMITMENT.noShow} pontos sozinho;
          abandono (−{COMMITMENT.abandon}) você registra na página do lobby ou aqui. Cada partida valendo jogada até o
          fim devolve {COMMITMENT.recoverPerMatch}. Cada ponto abaixo de 100 tira {oneDecimal(COMMITMENT.ratingPerPoint)}{" "}
          do RP mostrado (o balanceamento dos times não muda). Treino não conta.
        </p>
      </div>

      <section>
        <h2 className="section-title mb-2 text-lg">Abaixo de 100</h2>
        {below.length === 0 ? (
          <p className="text-sm text-zinc-500">Todo mundo com 100. 🤝</p>
        ) : (
          <ul className="flex flex-wrap gap-2 text-sm">
            {below.map((x) => (
              <li key={x.id} className="rounded-full border border-zinc-700 px-3 py-1">
                <Link href={`/jogadores/${x.id}`} className="hover:underline">
                  {x.nickname}
                </Link>{" "}
                · <span className={commitmentColor(x.c!.score)}>{x.c!.score}</span>
                <span className="text-zinc-500">
                  {" "}
                  (−{rpDiff(ratingPenalty(x.c!.score))} RP · volta em {matchesToRecover(x.c!.score)} partidas)
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Card title="Registrar falta">
        <FaltaForm players={players.filter((x) => x.id !== me.id)} />
      </Card>

      <section>
        <h2 className="section-title mb-2 text-lg">Histórico de faltas</h2>
        {history.length === 0 ? (
          <p className="text-sm text-zinc-500">Nenhuma falta registrada.</p>
        ) : (
          <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
            {history.map((h) => {
              const counts = h.reason === "no_show" || h.reason === "abandon";
              return (
                <li key={h.id} className="flex flex-col gap-1 px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-semibold">{h.player}</span>
                    {counts ? (
                      <span className="rounded bg-amber-500/15 px-2 py-0.5 text-xs text-amber-300">
                        −{h.reason === "abandon" ? COMMITMENT.abandon : COMMITMENT.noShow}
                      </span>
                    ) : (
                      <span className="rounded bg-zinc-700/40 px-2 py-0.5 text-xs text-zinc-400">registro antigo</span>
                    )}
                    <span className="text-zinc-400">{reasonLabel[h.reason]}</span>
                    {h.revokedAt && <span className="text-xs text-emerald-400">anulada</span>}
                  </div>
                  <p className="text-xs text-zinc-500">
                    {dateTimeBR.format(h.createdAt)} · por {h.author ?? "sistema (check-in)"}
                    {h.lobbyId && (
                      <>
                        {" · "}
                        <Link href={`/lobbies/${h.lobbyId}`} className="underline hover:text-zinc-300">
                          lobby
                        </Link>
                      </>
                    )}
                  </p>
                  {h.note && <p className="text-xs text-zinc-300">“{h.note}”</p>}
                  {h.revokedAt && (
                    <p className="text-xs text-emerald-300/80">
                      Anulada por {h.reviser ?? "?"} em {dateTimeBR.format(h.revokedAt)}
                      {h.revokeNote ? `: “${h.revokeNote}”` : ""}
                    </p>
                  )}
                  {!h.revokedAt && counts && (
                    <form action={revokePenalty} className="mt-1 flex flex-wrap items-center gap-2">
                      <input type="hidden" name="penaltyId" value={h.id} />
                      <input
                        name="note"
                        maxLength={300}
                        placeholder="Por que anular? (opcional)"
                        className="min-w-0 flex-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs"
                        aria-label={`Motivo para anular a falta de ${h.player}`}
                      />
                      <button className="text-xs text-zinc-400 hover:text-emerald-300">Anular falta</button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Card title="Check-in">
        {hasRole(me.role, "admin") ? (
          <SettingsForm settings={settings} />
        ) : (
          <p className="text-sm text-zinc-400">
            Check-in de {settings.checkinWindowMinutes} min (abre {settings.checkinLeadMinutes} min antes em lobby
            marcado). Só o admin muda as regras.
          </p>
        )}
      </Card>
    </div>
  );
}
