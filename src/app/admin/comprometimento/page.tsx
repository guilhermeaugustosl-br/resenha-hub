import { and, asc, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import Link from "next/link";
import { revokePenalty } from "@/app/actions/discipline";
import { Empty, LINK, LIST } from "@/components/data";
import { PageHeader } from "@/components/page-header";
import { Badge, Button, Card, Field } from "@/components/ui";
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
      <PageHeader title="Comprometimento">
        <p>
          Ninguém é suspenso. Quem não confirma presença no check-in perde {COMMITMENT.noShow} pontos sozinho;
          abandono (−{COMMITMENT.abandon}) você registra na página do lobby ou aqui. Cada partida valendo jogada até o
          fim devolve {COMMITMENT.recoverPerMatch}. Cada ponto abaixo de 100 tira {rpDiff(COMMITMENT.ratingPerPoint)}{" "}
          do RP mostrado (o balanceamento dos times não muda). Treino não conta.
        </p>
      </PageHeader>

      <section>
        <h2 className="section-title mb-3 text-xl">Abaixo de 100</h2>
        {below.length === 0 ? (
          <Empty>Todo mundo com 100.</Empty>
        ) : (
          <ul className={LIST}>
            {below.map((x) => (
              <li key={x.id} className="flex min-h-13 flex-wrap items-center gap-x-4 px-4 py-1 text-sm">
                <span className={`w-10 font-display text-2xl font-bold tabular-nums ${commitmentColor(x.c!.score)}`}>
                  {x.c!.score}
                </span>
                <Link
                  href={`/jogadores/${x.id}`}
                  className="flex min-h-11 items-center text-base font-semibold text-zinc-100 hover:text-amber-300"
                >
                  {x.nickname}
                </Link>
                <span className="text-zinc-300 sm:ml-auto">
                  −{rpDiff(ratingPenalty(x.c!.score))} RP · volta em {matchesToRecover(x.c!.score)}{" "}
                  {matchesToRecover(x.c!.score) === 1 ? "partida" : "partidas"}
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
        <h2 className="section-title mb-3 text-xl">Histórico de faltas</h2>
        {history.length === 0 ? (
          <Empty>Nenhuma falta registrada.</Empty>
        ) : (
          <ul className={LIST}>
            {history.map((h) => {
              const counts = h.reason === "no_show" || h.reason === "abandon";
              return (
                <li key={h.id} className="flex flex-col gap-1 px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-base font-semibold text-zinc-100">{h.player}</span>
                    {counts ? (
                      <Badge tone={h.revokedAt ? "neutro" : "ruim"}>
                        −{h.reason === "abandon" ? COMMITMENT.abandon : COMMITMENT.noShow}
                      </Badge>
                    ) : (
                      <Badge>registro antigo</Badge>
                    )}
                    <span className="text-zinc-300">{reasonLabel[h.reason]}</span>
                    {h.revokedAt && <Badge tone="ok">anulada</Badge>}
                  </div>
                  <p className="text-meta text-zinc-400">
                    {dateTimeBR.format(h.createdAt)} · por {h.author ?? "sistema (check-in)"}
                    {h.lobbyId && (
                      <>
                        {" · "}
                        <Link href={`/lobbies/${h.lobbyId}`} className={LINK}>
                          lobby
                        </Link>
                      </>
                    )}
                  </p>
                  {h.note && <p className="wrap-anywhere text-zinc-300">“{h.note}”</p>}
                  {h.revokedAt && (
                    <p className="text-zinc-300">
                      Anulada por {h.reviser ?? "?"} em {dateTimeBR.format(h.revokedAt)}
                      {h.revokeNote ? `: “${h.revokeNote}”` : ""}
                    </p>
                  )}
                  {!h.revokedAt && counts && (
                    <form action={revokePenalty} className="mt-2 flex flex-wrap items-end gap-3">
                      <input type="hidden" name="penaltyId" value={h.id} />
                      <div className="min-w-48 flex-1">
                        <Field
                          label="Por que anular? (opcional)"
                          name="note"
                          maxLength={300}
                          aria-label={`Por que anular a falta de ${h.player}?`}
                        />
                      </div>
                      <Button variant="secundario">Anular falta</Button>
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
          <p className="text-sm text-zinc-300">
            Check-in de {settings.checkinWindowMinutes} min (abre {settings.checkinLeadMinutes} min antes em lobby
            marcado). Só o admin muda as regras.
          </p>
        )}
      </Card>
    </div>
  );
}
