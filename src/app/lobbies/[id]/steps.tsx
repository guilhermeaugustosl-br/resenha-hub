import type { LobbyStatus } from "@/lib/lobby";

const STEPS = [
  { label: "Vagas", on: ["open", "full"] },
  { label: "Times", on: ["balancing"] },
  { label: "Veto", on: ["veto"] },
  { label: "Jogo", on: ["live"] },
  { label: "Fim", on: ["finished"] },
] as const;

/** Linha do tempo do lobby: em que etapa o mix está. */
export function LobbySteps({ status }: { status: LobbyStatus }) {
  const at = STEPS.findIndex((s) => (s.on as readonly string[]).includes(status));
  return (
    <ol aria-label="Etapas do lobby" className="mt-4 grid grid-cols-5 gap-1">
      {STEPS.map((s, i) => {
        const done = i < at || status === "finished";
        const now = i === at && status !== "finished";
        return (
          <li
            key={s.label}
            aria-current={now ? "step" : undefined}
            className={`flex flex-col items-center gap-1 font-display text-sm font-semibold uppercase ${
              now ? "text-amber-400" : done ? "text-cream" : "text-zinc-300"
            }`}
          >
            <span
              aria-hidden
              className={`flex size-8 items-center justify-center rounded-sm border text-base ${
                now
                  ? "border-amber-500 bg-amber-500 text-zinc-950"
                  : done
                    ? "border-amber-500/70 bg-zinc-950 text-amber-400"
                    : "border-zinc-600 bg-zinc-950/70 text-zinc-400"
              }`}
            >
              {done ? "✓" : i + 1}
            </span>
            {s.label}
          </li>
        );
      })}
    </ol>
  );
}
