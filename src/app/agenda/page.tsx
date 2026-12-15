import Link from "next/link";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { addDays, AGENDA, brNow, dayLabel, defaultDay, isDay, isViewableDay, shareText } from "@/lib/agenda";
import { siteOrigin } from "@/lib/site";
import { agendaDay } from "@/lib/agenda-db";
import type { AnyDb } from "@/lib/lobby-db";
import { hasRole } from "@/lib/permissions";
import { AgendaLive } from "./agenda-live";
import { AgendaList } from "./agenda-list";

export const metadata = { title: "Agenda · RESENHA HUB" };

export default async function AgendaPage({ searchParams }: PageProps<"/agenda">) {
  const me = await requirePlayer();
  const now = new Date();
  const today = brNow(now).day;
  const tomorrow = addDays(today, 1);
  const q = (await searchParams).dia;
  const asked = typeof q === "string" && isDay(q) ? q : null;
  // Hoje, amanhã ou um dia passado recente (só para conferir o registro dos votos).
  const day = asked && isViewableDay(asked, now) ? asked : defaultDay(now);
  const past = day < today;
  const yesterday = addDays(today, -1);
  const oldest = addDays(today, -AGENDA.historyDays);
  const hours = await agendaDay(getDb() as AnyDb, day, me.id, now);
  const base = await siteOrigin();
  const link = `${base}/agenda${day === today ? "" : `?dia=${day}`}`;
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(shareText(day, hours, link, now))}`;
  const best = hours.reduce((a, b) => (b.count > a.count ? b : a), hours[0]);

  const tab = (d: string) =>
    `flex-1 rounded-md px-3 py-2 text-center font-display text-sm font-bold uppercase tracking-wider ${
      d === day || (d === yesterday && past) ? "bg-amber-500 text-zinc-950" : "text-zinc-400 hover:text-zinc-100"
    }`;

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5">
      <AgendaLive />
      <div>
        <p className="eyebrow text-amber-500">Agenda da Resenha</p>
        <h1 className="text-4xl font-bold">Mix {dayLabel(day, now)}</h1>
        <p className="mt-1 text-sm text-zinc-400">
          {past
            ? "Registro dos votos: toque num horário para ver quem marcou e quando."
            : `Marque todos os horários que você pode. Ao bater ${AGENDA.minPlayers}, um organizador abre o lobby.`}
        </p>
      </div>

      <nav aria-label="Dia" className="flex gap-1 rounded-lg border border-zinc-800 bg-zinc-900 p-1">
        <Link href="/agenda" replace scroll={false} className={tab(today)} aria-current={day === today ? "page" : undefined}>
          Hoje
        </Link>
        <Link
          href={`/agenda?dia=${tomorrow}`}
          replace
          scroll={false}
          className={tab(tomorrow)}
          aria-current={day === tomorrow ? "page" : undefined}
        >
          Amanhã
        </Link>
        <Link
          href={`/agenda?dia=${yesterday}`}
          replace
          scroll={false}
          className={tab(yesterday)}
          aria-current={past ? "page" : undefined}
        >
          Anteriores
        </Link>
      </nav>

      {past && (
        <nav aria-label="Dias anteriores" className="flex items-center justify-between gap-2 text-sm">
          {day > oldest ? (
            <Link href={`/agenda?dia=${addDays(day, -1)}`} replace scroll={false} className="rounded-md px-3 py-2 text-zinc-300 hover:text-amber-400">
              ‹ Dia anterior
            </Link>
          ) : (
            <span />
          )}
          <span className="text-zinc-500">Só consulta: os horários já fecharam.</span>
          {day < yesterday ? (
            <Link href={`/agenda?dia=${addDays(day, 1)}`} replace scroll={false} className="rounded-md px-3 py-2 text-zinc-300 hover:text-amber-400">
              Próximo dia ›
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}

      {!past && (
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
          <strong>Marcar não garante vaga.</strong> A vaga é de quem entra no lobby quando ele abrir. Quem marcou o
          horário recebe aviso no sininho na hora. Na hora cheia o horário fecha e aparece o registro de quando cada
          um marcou (toque no horário).
        </p>
      )}

      <AgendaList
        day={day}
        hours={hours}
        meId={me.id}
        canOpenLobby={hasRole(me.role, "organizer")}
        min={AGENDA.minPlayers}
      />

      {!past && (
        <a
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          className="btn flex min-h-12 items-center justify-center gap-2 rounded-md border border-emerald-500/50 bg-emerald-500/10 px-4 py-2 text-emerald-200 hover:bg-emerald-500/20"
        >
          Mandar a parcial no grupo do WhatsApp
        </a>
      )}

      {best && best.count > 0 && (
        <p className="text-center text-sm text-zinc-500">
          Horário mais pedido: <span className="font-bold text-zinc-300">{best.hour}h</span> ({best.count}{" "}
          {best.count === 1 ? "pessoa" : "pessoas"})
        </p>
      )}
    </div>
  );
}
