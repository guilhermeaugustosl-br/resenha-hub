import { Icon } from "@/components/icons";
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
            className={`flex flex-col items-center gap-2 text-meta sm:text-sm ${
              now ? "font-semibold text-amber-300" : "text-zinc-300"
            }`}
          >
            <span
              key={now ? "agora" : done ? "feito" : "depois"}
              aria-hidden
              className={`${now ? "chega" : ""} flex size-7 items-center justify-center rounded-full border font-display text-sm font-bold ${
                now
                  ? "border-amber-500 bg-amber-500 text-zinc-950"
                  : done
                    ? "border-amber-500 bg-zinc-950/60 text-amber-300"
                    : "border-linha-campo bg-zinc-950/60 text-zinc-300"
              }`}
            >
              {done ? <Icon name="ok" className="size-4" /> : i + 1}
            </span>
            {s.label}
          </li>
        );
      })}
    </ol>
  );
}
