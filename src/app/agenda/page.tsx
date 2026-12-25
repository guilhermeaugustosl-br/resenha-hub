import { Disclosure } from "@/components/data";
import { PageHeader } from "@/components/page-header";
import { buttonClass } from "@/components/ui";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { addDays, AGENDA, agendaHref, brNow, dayLabel, defaultDay, isDay, isViewableDay, shareText, weekJump, weekLabel, weekOf } from "@/lib/agenda";
import { siteOrigin } from "@/lib/site";
import { agendaDay, agendaWeek, myHours } from "@/lib/agenda-db";
import type { AnyDb } from "@/lib/lobby-db";
import { hasRole } from "@/lib/permissions";
import { AgendaLive } from "./agenda-live";
import { AgendaList } from "./agenda-list";
import { WeekStrip } from "./week-strip";

export const metadata = { title: "Agenda · RESENHA HUB" };

const noon = (day: string) => new Date(`${day}T12:00:00Z`);
const shortDay = new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" });
const longDay = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" });
const month = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" });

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
  const week = weekOf(day);
  const hours = await agendaDay(getDb() as AnyDb, day, me.id, now);
  // Para oferecer "repetir amanhã". Depois da outra consulta, não junto: o pool é pequeno.
  const todayHours = day === tomorrow ? await myHours(getDb() as AnyDb, today, me.id) : [];
  const summary = await agendaWeek(getDb() as AnyDb, week, me.id);
  const base = await siteOrigin();
  const link = `${base}/agenda${day === today ? "" : `?dia=${day}`}`;
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(shareText(day, hours, link, now))}`;
  const openCount = hours.filter((h) => h.open).length;
  const best = hours.reduce((a, b) => (b.count > a.count ? b : a), hours[0]);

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

      <WeekStrip
        day={day}
        title={weekLabel(week)}
        previous={weekJump(day, -1, now)}
        next={weekJump(day, 1, now)}
        todayHref={agendaHref(today, now)}
        days={summary.map((d) => ({
          ...d,
          href: agendaHref(d.day, now),
          short: shortDay.format(noon(d.day)).replace(".", ""),
          month: month.format(noon(d.day)),
          isToday: d.day === today,
          viewable: isViewableDay(d.day, now),
          opens: d.day > tomorrow ? longDay.format(noon(addDays(d.day, -1))) : null,
        }))}
      />
      <p className="-mt-3 text-center text-sm text-zinc-300">
        {past ? (
          "Só consulta: os horários já fecharam."
        ) : (
          <>
            {openCount === 1 ? "1 horário aberto" : `${openCount} horários abertos`}. Cada dia abre na véspera.
          </>
        )}
      </p>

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
          registro de quando cada um marcou. Na semana, as barrinhas mostram o horário mais cheio do dia: uma até 4
          pessoas, duas de 5 a 9 e três quando chega a {AGENDA.minPlayers}. O ponto dourado é dia em que você marcou.
        </Disclosure>
      )}
    </div>
  );
}
