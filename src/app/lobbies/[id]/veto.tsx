import {
  drawMatchMaps,
  resetVeto,
  setVetoTimer,
  vetoMove,
} from "@/app/actions/lobbies";
import { SubmitButton } from "@/components/submit-button";
import {
  banCount,
  kindVerb,
  sideLabel,
  TURN_SECONDS_OPTIONS,
  vetoState,
  type Action,
  type Format,
  type PlayMap,
  type Team,
} from "@/lib/veto";
import { mapArtStyle } from "@/components/map-art";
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
  // Só o capitão da vez joga (organizador não joga por ninguém).
  const canAct = !!next && p.myTeam === next.team;
  const hidden = <input type="hidden" name="id" value={p.lobbyId} />;
  // Mapas sorteados: não houve veto, mas a partida já tem mapas.
  const drawn = p.actions.length === 0 && p.played.length > 0;
  const finalMaps = p.played.length ? p.played : s.maps;
  // Veto já fechado (mapas gravados): vale o que foi gravado, mesmo que o
  // pool tenha mudado depois (ex.: veto de 7 mapas visto com o pool de 10).
  const done = s.done || (!p.open && p.played.length > 0);
  const canDraw = p.open && p.canOverride && p.actions.length === 0;
  // Mapas em que o sistema jogou porque o tempo do capitão acabou.
  const autoMaps = new Set(
    p.actions.filter((a) => a.actorId === null && a.kind !== "side").map((a) => a.mapId),
  );
  const autoSides = p.actions.filter((a) => a.actorId === null && a.kind === "side");

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="section-title text-lg">
          {drawn ? "Mapas sorteados" : "Veto de mapas"}
        </h2>
        <span className="text-sm text-zinc-400">
          {drawn
            ? `${p.format === "bo1" ? "MD1" : "MD3"} por sorteio`
            : p.format === "bo1"
              ? `MD1: ${banCount("bo1", p.pool.length)} bans, sobra 1`
              : `MD3: ban, ban, pick, pick, mais ${banCount("bo3", p.pool.length) - 2} bans, decider`}
        </span>
      </div>

      {next && (
        <div className="rounded-xl border border-amber-500/60 bg-gradient-to-r from-amber-500/15 to-amber-500/0 px-4 py-3 shadow-[0_0_30px_-12px_rgb(232_159_26/0.6)]">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-display text-lg font-bold">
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
                  <SubmitButton className="rounded-md bg-amber-500 px-5 py-2 btn btn-glow text-zinc-950 hover:bg-amber-400">
                    Começar de {sideLabel[side]}
                  </SubmitButton>
                </form>
              ))}
            </div>
          )}
        </div>
      )}

      {!drawn && (
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {p.pool.map((m) => {
            const bannedBy = s.banned.get(m.id);
            const pickedBy = s.picked.get(m.id);
            const decider =
              done &&
              finalMaps.some((x) => x.mapId === m.id && x.pickedBy === null);
            const free = !bannedBy && !pickedBy && !decider;
            const clickable = canAct && free && next && next.kind !== "side";
            const tone = bannedBy
              ? "border-zinc-800 grayscale opacity-55"
              : pickedBy || decider
                ? "border-emerald-500 ring-2 ring-emerald-500/40"
                : "border-zinc-700";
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
                {bannedBy && (
                  <span aria-hidden className="absolute top-2 right-2 rounded bg-red-600/90 px-1.5 font-display text-xs font-bold tracking-wider text-white uppercase">
                    Ban
                  </span>
                )}
                {(pickedBy || decider) && (
                  <span aria-hidden className="absolute top-2 right-2 rounded bg-emerald-500 px-1.5 font-display text-xs font-bold tracking-wider text-zinc-950 uppercase">
                    {decider ? "Decider" : "Pick"}
                  </span>
                )}
                <span className={`relative block font-display text-xl leading-none font-bold tracking-wide text-cream uppercase drop-shadow ${bannedBy ? "line-through decoration-red-500 decoration-2" : ""}`}>
                  {m.name}
                </span>
                <span className="relative mt-1 block min-h-4 text-xs text-zinc-300/80">
                  {caption || " "}
                </span>
              </>
            );
            const tile = `relative flex min-h-24 w-full flex-col justify-end overflow-hidden rounded-xl border p-3 text-left shadow-[inset_0_-40px_40px_-10px_rgb(0_0_0/0.6)] transition ${tone}`;
            const bg = mapArtStyle(m.name);
            return (
              <li key={m.id}>
                {clickable ? (
                  <form action={vetoMove}>
                    {hidden}
                    <input type="hidden" name="mapId" value={m.id} />
                    <SubmitButton
                      style={bg}
                      className={`${tile} hover:-translate-y-0.5 ${next.kind === "ban" ? "hover:border-red-500 hover:ring-2 hover:ring-red-500/40" : "hover:border-emerald-400 hover:ring-2 hover:ring-emerald-500/40"}`}
                      aria-label={`${next.kind === "ban" ? "Banir" : "Escolher"} ${m.name}`}
                    >
                      {body}
                    </SubmitButton>
                  </form>
                ) : (
                  <div style={bg} className={tile}>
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
          <SubmitButton pending="Sorteando…" className="rounded-md border border-zinc-700 px-4 py-2 btn bg-zinc-900/40 hover:border-amber-500 hover:text-amber-300">
            Sortear {p.format === "bo1" ? "mapa" : "mapas"}
          </SubmitButton>
        </form>
      )}

      {(done || drawn) && finalMaps.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="section-title">Mapas da partida</h3>
          <ol className="grid gap-2 sm:grid-cols-3">
            {finalMaps.map((m) => (
              <li
                key={m.order}
                style={mapArtStyle(name(m.mapId))}
                className="relative flex min-h-24 flex-col justify-end overflow-hidden rounded-xl border border-emerald-600/70 p-3 text-sm shadow-[inset_0_-50px_40px_-10px_rgb(0_0_0/0.7)]"
              >
                <strong className="font-display text-xl leading-none font-bold tracking-wide text-cream uppercase">
                  {m.order}. {name(m.mapId)}
                </strong>{" "}
                <span className="mt-1 text-xs text-zinc-300">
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
            className="rounded-md border border-zinc-700 px-3 py-1 btn bg-zinc-900/40 hover:border-amber-500 hover:text-amber-300"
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
