import { Panel } from "@/components/ui";
import { mySummary } from "@/lib/agenda";
import type { AgendaHour } from "@/lib/agenda-db";

/** Resumo pessoal do dia. */
export function MyDay({ hours, past }: { hours: AgendaHour[]; past: boolean }) {
  return (
    <Panel aria-label="Meus horários">
      <p role="status" className="font-semibold text-zinc-100">
        {mySummary(hours.filter((h) => h.iVoted).map((h) => h.hour), past)}
      </p>
      {!past && (
        <p className="mt-1 text-sm text-zinc-300">Marcar não garante vaga: a vaga é de quem entra no lobby quando ele abrir.</p>
      )}
    </Panel>
  );
}
