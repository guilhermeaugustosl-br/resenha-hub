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
            className={`flex flex-col items-center gap-1 font-display text-[0.7rem] font-semibold uppercase tracking-wider sm:text-xs ${
              now ? "text-amber-400" : done ? "text-zinc-300" : "text-zinc-600"
            }`}
          >
            <span
              aria-hidden
              className={`flex size-6 items-center justify-center rounded-full border text-[0.7rem] ${
                now
                  ? "border-amber-500 bg-amber-500 text-zinc-950 shadow-[0_0_12px_rgb(232_159_26/0.6)]"
                  : done
                    ? "border-amber-500/50 bg-amber-500/10 text-amber-400"
                    : "border-zinc-700 text-zinc-600"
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
