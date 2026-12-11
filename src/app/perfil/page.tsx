import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { hoursLabel, reasonLabel } from "@/lib/discipline";
import { dateTimeBR } from "@/lib/format";
import { roleLabel } from "@/lib/permissions";
import { Alert, Card } from "@/components/ui";
import { ProfileForm } from "./profile-form";

export const metadata = { title: "Meu perfil · RESENHA HUB" };

export default async function ProfilePage({ searchParams }: PageProps<"/perfil">) {
  const me = await requirePlayer();
  const { bemvindo } = await searchParams;
  const p = schema.penalties;
  const mine = await getDb()
    .select({
      id: p.id,
      kind: p.kind,
      reason: p.reason,
      note: p.note,
      startsAt: p.startsAt,
      endsAt: p.endsAt,
      createdAt: p.createdAt,
      revokedAt: p.revokedAt,
    })
    .from(p)
    .where(eq(p.playerId, me.id))
    .orderBy(desc(p.createdAt))
    .limit(20);
  const now = new Date();
  const suspendedUntil = mine
    .filter((x) => x.kind === "suspension" && !x.revokedAt && x.endsAt && x.endsAt > now && x.startsAt <= now)
    .map((x) => x.endsAt!)
    .sort((a, b) => b.getTime() - a.getTime())[0];

  return (
    <div className="mx-auto flex max-w-md flex-col gap-4">
      {bemvindo && <Alert kind="ok">Conta criada! Bem-vindo à Resenha.</Alert>}
      {suspendedUntil && (
        <Alert kind="error">Você está suspenso até {dateTimeBR.format(suspendedUntil)} e não pode entrar em lobbies.</Alert>
      )}
      <Card title="Meu perfil">
        <p className="mb-4 text-sm text-zinc-400">
          Papel: <strong className="text-zinc-200">{roleLabel[me.role]}</strong>
        </p>
        <ProfileForm nickname={me.nickname} steamId={me.steamId64 ?? ""} />
        <p className="mt-4 text-sm">
          <Link href={`/jogadores/${me.id}`} className="text-amber-400 underline">
            Ver minhas estatísticas e histórico
          </Link>
        </p>
      </Card>
      {mine.length > 0 && (
        <section className="rounded-xl border border-zinc-800 p-4">
          <h2 className="mb-2 font-semibold">Advertências e suspensões</h2>
          <ul className="flex flex-col gap-2 text-sm">
            {mine.map((x) => (
              <li key={x.id} className={x.revokedAt ? "text-zinc-500 line-through" : "text-zinc-300"}>
                {dateTimeBR.format(x.createdAt)}:{" "}
                {x.kind === "suspension" && x.endsAt
                  ? `suspensão de ${hoursLabel(Math.round((x.endsAt.getTime() - x.startsAt.getTime()) / 3_600_000))}`
                  : "advertência"}{" "}
                · {reasonLabel[x.reason]}
                {x.note ? ` · “${x.note}”` : ""}
                {x.revokedAt && <span className="ml-1 text-emerald-400 no-underline">(perdoada)</span>}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-zinc-500">
            Falta é não confirmar presença no check-in a tempo ou abandonar partida. Achou injusto? Fale com um
            organizador.
          </p>
        </section>
      )}
    </div>
  );
}
