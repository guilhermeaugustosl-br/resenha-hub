import { and, asc, desc, eq, gt, isNull, lte, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import Link from "next/link";
import { revokePenalty } from "@/app/actions/discipline";
import { Card } from "@/components/ui";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { hoursLabel, reasonLabel } from "@/lib/discipline";
import { dateTimeBR } from "@/lib/format";
import { getSettings } from "@/lib/penalties-db";
import type { AnyDb } from "@/lib/lobby-db";
import { hasRole } from "@/lib/permissions";
import { PenaltyForm } from "./penalty-form";
import { SettingsForm } from "./settings-form";

export const metadata = { title: "Punições · RESENHA HUB" };

export default async function PenaltiesPage() {
  const me = await requirePlayer("organizer");
  const db = getDb();
  const settings = await getSettings(db as AnyDb);
  const now = new Date();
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
      startsAt: p.startsAt,
      endsAt: p.endsAt,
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

  const suspended = await db
    .select({ nickname: schema.players.nickname, endsAt: sql<Date>`max(${p.endsAt})`.mapWith(p.endsAt) })
    .from(p)
    .innerJoin(schema.players, eq(schema.players.id, p.playerId))
    .where(and(eq(p.kind, "suspension"), isNull(p.revokedAt), lte(p.startsAt, now), gt(p.endsAt, now)))
    .groupBy(schema.players.nickname)
    .orderBy(asc(schema.players.nickname));

  const players = await db
    .select({ id: schema.players.id, nickname: schema.players.nickname })
    .from(schema.players)
    .where(and(eq(schema.players.status, "active"), eq(schema.players.isTest, false)))
    .orderBy(asc(sql`lower(${schema.players.nickname})`));

  const ladderText = settings.ladderHours.map(hoursLabel).join(" → ");

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Punições</h1>
        <p className="text-sm text-zinc-400">
          Quem não confirma presença no check-in a tempo leva falta sozinho. Abandono você registra na página do
          lobby ou aqui. Escada atual por falta nos últimos {settings.strikeWindowDays} dias: {ladderText}.
        </p>
      </div>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Suspensos agora</h2>
        {suspended.length === 0 ? (
          <p className="text-sm text-zinc-500">Ninguém suspenso.</p>
        ) : (
          <ul className="flex flex-wrap gap-2 text-sm">
            {suspended.map((s) => (
              <li key={s.nickname} className="rounded-full border border-red-800 bg-red-950/40 px-3 py-1 text-red-200">
                {s.nickname} · até {dateTimeBR.format(s.endsAt)}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Card title="Registrar punição">
        <PenaltyForm players={players.filter((x) => x.id !== me.id)} ladderText={ladderText} />
      </Card>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Histórico</h2>
        {history.length === 0 ? (
          <p className="text-sm text-zinc-500">Nenhuma punição registrada.</p>
        ) : (
          <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
            {history.map((h) => {
              const active = !h.revokedAt && (h.kind === "warning" || (h.endsAt && h.endsAt > now));
              return (
                <li key={h.id} className="flex flex-col gap-1 px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-semibold">{h.player}</span>
                    <span
                      className={`rounded px-2 py-0.5 text-xs ${h.kind === "suspension" ? "bg-red-500/15 text-red-300" : "bg-amber-500/15 text-amber-300"}`}
                    >
                      {h.kind === "suspension" && h.endsAt
                        ? `Suspensão ${hoursLabel(Math.round((h.endsAt.getTime() - h.startsAt.getTime()) / 3_600_000))}`
                        : "Advertência"}
                    </span>
                    <span className="text-zinc-400">{reasonLabel[h.reason]}</span>
                    {h.revokedAt ? (
                      <span className="text-xs text-emerald-400">perdoada</span>
                    ) : (
                      !active && <span className="text-xs text-zinc-500">cumprida</span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-500">
                    {dateTimeBR.format(h.createdAt)} · por {h.author ?? "sistema (check-in)"}
                    {h.kind === "suspension" && h.endsAt && <> · até {dateTimeBR.format(h.endsAt)}</>}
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
                      Perdoada por {h.reviser ?? "?"} em {dateTimeBR.format(h.revokedAt)}
                      {h.revokeNote ? `: “${h.revokeNote}”` : ""}
                    </p>
                  )}
                  {!h.revokedAt && (
                    <form action={revokePenalty} className="mt-1 flex flex-wrap items-center gap-2">
                      <input type="hidden" name="penaltyId" value={h.id} />
                      <input
                        name="note"
                        maxLength={300}
                        placeholder="Motivo do perdão (opcional)"
                        className="min-w-0 flex-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs"
                        aria-label={`Motivo do perdão para ${h.player}`}
                      />
                      <button className="text-xs text-zinc-400 hover:text-emerald-300">Perdoar</button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Card title="Regras">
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
