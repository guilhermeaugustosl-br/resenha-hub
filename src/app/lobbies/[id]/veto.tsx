import {
  drawMatchMaps,
  resetVeto,
  setVetoTimer,
  vetoMove,
} from "@/app/actions/lobbies";
import { SubmitButton } from "@/components/submit-button";
import {
  kindVerb,
  sideLabel,
  TURN_SECONDS_OPTIONS,
  vetoState,
  type Action,
  type Format,
  type PlayMap,
  type Team,
} from "@/lib/veto";
import { Countdown } from "./countdown";

type MapInfo = { id: string; name: string };

type Props = {
  lobbyId: string;
  format: Format;
  starts: Team;
  pool: MapInfo[];
  actions: (Action & { actorId?: string | null })[];
  teamName: Record<Team, string>;
  myTeam: Team | null; // time do qual sou capitão
  canOverride: boolean;
  open: boolean; // status do lobby = veto
  played: PlayMap[]; // mapas gravados na partida (veto terminado ou sorteio)
  turnSeconds: number; // tempo por jogada (0 = sem timer)
  deadline: string | null; // fim da vez atual (ISO), null sem timer
  serverNow: number;
};

export function Veto(p: Props) {
  const s = vetoState(
    p.format,
    p.starts,
    p.pool.map((m) => m.id),
    p.actions,
  );
  const name = (id: string) => p.pool.find((m) => m.id === id)?.name ?? "?";
  const next = p.open ? s.next : null;
  const canAct = !!next && (p.myTeam === next.team || p.canOverride);
  const actingFor = next && p.myTeam !== next.team && p.canOverride;
  const hidden = <input type="hidden" name="id" value={p.lobbyId} />;
  // Mapas sorteados: não houve veto, mas a partida já tem mapas.
  const drawn = p.actions.length === 0 && p.played.length > 0;
  const finalMaps = p.played.length ? p.played : s.maps;
  const canDraw = p.open && p.canOverride && p.actions.length === 0;
  // Mapas em que o sistema jogou porque o tempo do capitão acabou.
  const autoMaps = new Set(
    p.actions.filter((a) => a.actorId === null && a.kind !== "side").map((a) => a.mapId),
  );
  const autoSides = p.actions.filter((a) => a.actorId === null && a.kind === "side");

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">
          {drawn ? "Mapas sorteados" : "Veto de mapas"}
        </h2>
        <span className="text-sm text-zinc-400">
          {drawn
            ? `${p.format === "bo1" ? "MD1" : "MD3"} por sorteio`
            : p.format === "bo1"
              ? "MD1: 6 bans, sobra 1"
              : "MD3: ban, ban, pick, pick, ban, ban, decider"}
        </span>
      </div>

      {next && (
        <div className="rounded-xl border border-amber-700/60 bg-amber-500/5 px-4 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-semibold">
              Vez do Time {p.teamName[next.team]}: {kindVerb[next.kind]}
              {next.kind === "side" && s.sideFor && <> na {name(s.sideFor)}</>}
            </p>
            {p.deadline && (
              <p className="text-sm text-zinc-300" data-testid="veto-timer">
                Tempo:{" "}
                <Countdown
                  key={p.deadline}
                  until={p.deadline}
                  serverNow={p.serverNow}
                  warnBelow={10}
                />
              </p>
            )}
          </div>
          {p.deadline && (
            <p className="text-xs text-zinc-400">
              Se o tempo acabar, o sistema{" "}
              {next.kind === "side" ? "sorteia o lado" : `${next.kind === "ban" ? "bane" : "escolhe"} um mapa aleatório`}{" "}
              pelo Time {p.teamName[next.team]}.
            </p>
          )}
          {canAct && actingFor && (
            <p className="text-xs text-zinc-400">
              Você é organizador: pode jogar pelo capitão se ele não estiver
              aqui.
            </p>
          )}
          {!canAct && (
            <p className="text-sm text-zinc-400">
              Aguardando o capitão. A tela atualiza sozinha.
            </p>
          )}
          {canAct && next.kind === "side" && (
            <div className="mt-3 flex gap-3">
              {(["CT", "T"] as const).map((side) => (
                <form key={side} action={vetoMove}>
                  {hidden}
                  <input type="hidden" name="side" value={side} />
                  <SubmitButton className="rounded-md bg-amber-500 px-5 py-2 font-semibold text-zinc-950 hover:bg-amber-400">
                    Começar de {sideLabel[side]}
                  </SubmitButton>
                </form>
              ))}
            </div>
          )}
        </div>
      )}

      {!drawn && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {p.pool.map((m) => {
            const bannedBy = s.banned.get(m.id);
            const pickedBy = s.picked.get(m.id);
            const decider =
              s.done &&
              finalMaps.some((x) => x.mapId === m.id && x.pickedBy === null);
            const free = !bannedBy && !pickedBy && !decider;
            const clickable = canAct && free && next && next.kind !== "side";
            const tone = bannedBy
              ? "border-zinc-800 text-zinc-500 line-through"
              : pickedBy || decider
                ? "border-emerald-600 bg-emerald-500/10"
                : "border-zinc-700 bg-zinc-900";
            const auto = autoMaps.has(m.id) ? " (tempo esgotado)" : "";
            const caption = bannedBy
              ? `banido por ${p.teamName[bannedBy]}${auto}`
              : pickedBy
                ? `escolhido por ${p.teamName[pickedBy]}${auto}`
                : decider
                  ? "decider"
                  : "";
            const body = (
              <>
                <span className="block font-semibold">{m.name}</span>
                <span className="block text-xs text-zinc-500 no-underline">
                  {caption || " "}
                </span>
              </>
            );
            return (
              <li key={m.id}>
                {clickable ? (
                  <form action={vetoMove}>
                    {hidden}
                    <input type="hidden" name="mapId" value={m.id} />
                    <SubmitButton
                      className={`w-full rounded-lg border px-3 py-3 text-left hover:border-amber-500 ${next.kind === "ban" ? "hover:bg-red-500/10" : "hover:bg-emerald-500/10"} ${tone}`}
                      aria-label={`${next.kind === "ban" ? "Banir" : "Escolher"} ${m.name}`}
                    >
                      {body}
                    </SubmitButton>
                  </form>
                ) : (
                  <div className={`rounded-lg border px-3 py-3 ${tone}`}>
                    {body}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {canDraw && (
        <form
          action={drawMatchMaps}
          className="flex flex-wrap items-center gap-3 rounded-xl border border-zinc-800 p-4"
        >
          {hidden}
          <p className="flex-1 text-sm text-zinc-400">
            Prefere deixar na sorte? Sorteia{" "}
            {p.format === "bo1" ? "1 mapa" : "3 mapas"} do pool e pula o veto.
            Lado na faca.
          </p>
          <SubmitButton pending="Sorteando…" className="rounded-md border border-zinc-700 px-4 py-2 font-semibold hover:border-amber-500">
            Sortear {p.format === "bo1" ? "mapa" : "mapas"}
          </SubmitButton>
        </form>
      )}

      {(s.done || drawn) && finalMaps.length > 0 && (
        <div className="rounded-xl border border-emerald-700 p-4">
          <h3 className="mb-2 font-semibold">Mapas da partida</h3>
          <ol className="flex flex-col gap-1 text-sm">
            {finalMaps.map((m) => (
              <li key={m.order}>
                <strong>
                  {m.order}. {name(m.mapId)}
                </strong>{" "}
                <span className="text-zinc-400">
                  {m.pickedBy
                    ? `(escolha do Time ${p.teamName[m.pickedBy]}) · `
                    : "(decider) · "}
                  {m.teamAStartSide
                    ? `Time ${p.teamName.A} começa ${sideLabel[m.teamAStartSide]}, Time ${p.teamName.B} começa ${sideLabel[m.teamAStartSide === "CT" ? "T" : "CT"]}`
                    : "lado na faca"}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {autoSides.length > 0 && (
        <p className="text-xs text-zinc-500">
          Lado sorteado pelo sistema (tempo esgotado) em:{" "}
          {autoSides.map((a) => name(a.mapId)).join(", ")}.
        </p>
      )}

      {p.open && p.canOverride && (
        <form
          action={setVetoTimer}
          className="flex flex-wrap items-center gap-2 text-sm text-zinc-400"
        >
          {hidden}
          <label htmlFor="veto-seconds">Tempo por jogada:</label>
          <select
            id="veto-seconds"
            name="seconds"
            defaultValue={p.turnSeconds}
            className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-100"
          >
            {TURN_SECONDS_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n === 0 ? "sem timer" : `${n} s`}
              </option>
            ))}
          </select>
          <SubmitButton
            pending="Salvando…"
            className="rounded-md border border-zinc-700 px-3 py-1 font-semibold hover:border-amber-500"
          >
            Aplicar
          </SubmitButton>
          <span className="text-xs text-zinc-500">
            A vez atual recomeça com o tempo novo.
          </span>
        </form>
      )}

      {p.open && p.canOverride && p.actions.length > 0 && (
        <form action={resetVeto}>
          {hidden}
          <button className="text-sm text-zinc-500 hover:text-red-400">
            Recomeçar o veto
          </button>
        </form>
      )}
    </section>
  );
}
