"use client";

import Link, { useLinkStatus } from "next/link";
import { Icon } from "@/components/icons";
import { activityLevel, AGENDA } from "@/lib/agenda";
import type { AgendaDaySummary } from "@/lib/agenda-db";

export type WeekDayItem = AgendaDaySummary & {
  href: string;
  /** "sex" */
  short: string;
  /** "dezembro" */
  month: string;
  isToday: boolean;
  /** Fora do período que dá para abrir: "sábado", o dia em que a marcação começa. `null` para dia antigo demais. */
  opens: string | null;
  viewable: boolean;
};

/** Barrinhas de sinal: quanto mais cheio o melhor horário do dia, mais barras. */
function Signal({ peak }: { peak: number }) {
  const level = activityLevel(peak);
  return (
    <span aria-hidden className="flex h-3 -skew-x-12 items-end gap-0.5">
      {(["h-1", "h-2", "h-3"] as const).map((h, i) => (
        <span key={h} className={`w-1 ${h} ${i < level ? (level === 3 ? "bg-ok" : "bg-amber-500") : "bg-zinc-700"}`} />
      ))}
    </span>
  );
}

/** O que as barras, o ponto e o cadeado dizem, em texto. Completa "sex 25". */
function dayDetails(d: WeekDayItem): string {
  if (!d.viewable) return ` de ${d.month}. ${d.opens ? `Abre para marcar no dia anterior, ${d.opens}.` : "Fora do histórico."}`;
  const parts = [` de ${d.month}`, d.peak ? `Horário mais cheio com ${d.peak} de ${AGENDA.minPlayers}` : "Ninguém marcou"];
  if (d.mine) parts.push(`Você marcou ${d.mine} ${d.mine === 1 ? "horário" : "horários"}`);
  return `${parts.join(". ")}.`;
}

function Cell({ d, active }: { d: WeekDayItem; active: boolean }) {
  // O dia tocado acende na hora, antes de os horários chegarem.
  const { pending } = useLinkStatus();
  const on = active || pending;
  // Os espaços entre os blocos separam as palavras para o leitor de tela.
  return (
    <span
      className={`flex min-h-19 flex-col items-center justify-center gap-1 rounded-controle border py-2 ${
        on ? "border-amber-500 bg-amber-500/15" : d.viewable ? "border-transparent group-hover/dia:border-linha-campo" : "border-transparent"
      }`}
    >
      <span className={`text-meta leading-none uppercase ${d.isToday ? "font-bold text-amber-300" : "text-zinc-400"}`}>
        {d.isToday ? "hoje" : d.short}
      </span>{" "}
      <span
        className={`font-display text-2xl leading-none font-bold tabular-nums ${
          on ? "text-amber-300" : d.viewable ? "text-cream" : "text-zinc-400"
        }`}
      >
        {Number(d.day.slice(8))}
      </span>
      <span className="sr-only">{dayDetails(d)}</span>
      <span className="relative">
        {d.viewable ? <Signal peak={d.peak} /> : <Icon name="cadeado" className="size-3 text-zinc-400" />}
        {d.mine > 0 && <span aria-hidden className="absolute -right-2.5 bottom-0 size-1.5 rounded-full bg-amber-300" />}
      </span>
    </span>
  );
}

const ARROW_CLASS = "flex size-11 shrink-0 items-center justify-center rounded-controle";

function WeekArrow({ to, label, icon }: { to: string | null; label: string; icon: "volta" | "seta" }) {
  if (!to)
    return (
      <span aria-hidden className={`${ARROW_CLASS} text-zinc-600`}>
        <Icon name={icon} />
      </span>
    );
  return (
    <Link
      href={`/agenda?dia=${to}`}
      replace
      scroll={false}
      prefetch={false}
      aria-label={label}
      className={`aperta ${ARROW_CLASS} text-zinc-300 hover:bg-superficie-alta hover:text-amber-300`}
    >
      <Icon name={icon} />
    </Link>
  );
}

/** Navegação da Agenda: a semana inteira, com o movimento de cada dia. */
export function WeekStrip({
  days,
  day,
  title,
  previous,
  next,
  todayHref,
}: {
  days: WeekDayItem[];
  /** Dia aberto na página. */
  day: string;
  /** "21 a 27 de dezembro" */
  title: string;
  /** Dia que abre ao trocar de semana, ou `null` se não há o que ver. */
  previous: string | null;
  next: string | null;
  todayHref: string;
}) {
  return (
    <nav aria-label="Semana" className="painel p-1.5 sm:p-2">
      <div className="flex items-center justify-between gap-2">
        <WeekArrow to={previous} label="Semana anterior" icon="volta" />
        <p className="flex min-w-0 items-center gap-3 text-center text-sm font-medium text-zinc-100">
          {title}
          {!days.some((d) => d.isToday) && (
            <Link href={todayHref} replace scroll={false} prefetch={false} className="flex min-h-11 items-center px-2 font-bold text-amber-300 hover:text-amber-200">
              Hoje
            </Link>
          )}
        </p>
        <WeekArrow to={next} label="Próxima semana" icon="seta" />
      </div>
      <ul className="mt-1 grid grid-cols-7 sm:gap-1">
        {days.map((d) => (
          <li key={d.day} className="min-w-0">
            {d.viewable ? (
              <Link
                href={d.href}
                replace
                scroll={false}
                prefetch={false}
                aria-current={d.day === day ? "page" : undefined}
                className="aperta group/dia block rounded-controle"
              >
                <Cell d={d} active={d.day === day} />
              </Link>
            ) : (
              <Cell d={d} active={false} />
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
