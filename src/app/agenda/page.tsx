import Link from "next/link";
import { chipClass, Disclosure } from "@/components/data";
import { PageHeader } from "@/components/page-header";
import { buttonClass } from "@/components/ui";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { addDays, AGENDA, brNow, dayLabel, defaultDay, isDay, isViewableDay, shareText } from "@/lib/agenda";
import { siteOrigin } from "@/lib/site";
import { agendaDay, myHours } from "@/lib/agenda-db";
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
  // Para oferecer "repetir amanhã". Depois da outra consulta, não junto: o pool é pequeno.
  const todayHours = day === tomorrow ? await myHours(getDb() as AnyDb, today, me.id) : [];
  const base = await siteOrigin();
  const link = `${base}/agenda${day === today ? "" : `?dia=${day}`}`;
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(shareText(day, hours, link, now))}`;
  const best = hours.reduce((a, b) => (b.count > a.count ? b : a), hours[0]);

  const tab = (d: string) => `flex-1 ${chipClass(d === day || (d === yesterday && past))}`;

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6">
      <AgendaLive />
      <PageHeader title={`Mix ${dayLabel(day, now)}`}>
        <p>
          {past
            ? "Registro dos votos: toque num horário para ver quem marcou e quando."
            : `Marque todos os horários que você pode. Ao bater ${AGENDA.minPlayers}, um organizador abre o lobby.`}
        </p>
      </PageHeader>

      <nav aria-label="Dia" className="flex gap-2">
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
            <Link href={`/agenda?dia=${addDays(day, -1)}`} replace scroll={false} className="flex min-h-11 items-center px-3 text-zinc-300 hover:text-amber-300">
              ‹ Dia anterior
            </Link>
          ) : (
            <span />
          )}
          <span className="text-center text-zinc-300">Só consulta: os horários já fecharam.</span>
          {day < yesterday ? (
            <Link href={`/agenda?dia=${addDays(day, 1)}`} replace scroll={false} className="flex min-h-11 items-center px-3 text-zinc-300 hover:text-amber-300">
              Próximo dia ›
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}

      <AgendaList
        key={day}
        day={day}
        hours={hours}
        meId={me.id}
        canOpenLobby={hasRole(me.role, "organizer")}
        min={AGENDA.minPlayers}
        past={past}
        todayHours={todayHours}
      />

      {!past && (
        <a
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClass("secundario")}
        >
          Mandar a parcial no grupo do WhatsApp
        </a>
      )}

      {best && best.count > 0 && (
        <p className="text-center text-sm text-zinc-300">
          Horário mais pedido: <span className="font-bold text-zinc-100">{best.hour}h</span> ({best.count}{" "}
          {best.count === 1 ? "pessoa" : "pessoas"})
        </p>
      )}

      {!past && (
        <Disclosure title="Como funciona a Agenda">
          O número de cada horário é de interessados, não de vagas. Quando o lobby abre, quem marcou recebe aviso no
          sininho e precisa entrar para garantir a vaga. Na hora cheia o horário fecha e, tocando nele, aparece o
          registro de quando cada um marcou.
        </Disclosure>
      )}
    </div>
  );
}
