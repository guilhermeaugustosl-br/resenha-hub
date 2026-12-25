import {
  drawMatchMaps,
  resetVeto,
  setVetoTimer,
  vetoMove,
} from "@/app/actions/lobbies";
import { SubmitButton } from "@/components/submit-button";
import { Badge, buttonClass } from "@/components/ui";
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
  turn: number; // qual vez está na tela (turnId), vai junto com a jogada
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
  const turn = <input type="hidden" name="turn" value={p.turn} />;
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
    <section data-sem-surgir className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="section-title text-xl">
          {drawn ? "Mapas sorteados" : "Veto de mapas"}
        </h2>
        <span className="text-sm text-zinc-300">
          {drawn
            ? `${p.format === "bo1" ? "MD1" : "MD3"} por sorteio`
            : p.format === "bo1"
              ? `MD1: ${banCount("bo1", p.pool.length)} bans, sobra 1`
              : `MD3: ban, ban, pick, pick, mais ${banCount("bo3", p.pool.length) - 2} bans, decider`}
        </span>
      </div>

      {next && (
        <div className={`flex flex-col gap-1 p-4 sm:px-6 ${canAct ? "painel border-amber-500" : "painel"}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className="min-w-0 font-display text-xl leading-tight font-bold wrap-break-word text-zinc-100">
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
            <p className="text-sm text-zinc-300">
              Se o tempo acabar, o sistema{" "}
              {next.kind === "side" ? "sorteia o lado" : `${next.kind === "ban" ? "bane" : "escolhe"} um mapa aleatório`}{" "}
              pelo Time {p.teamName[next.team]}.
            </p>
          )}
          {!canAct && (
            <p className="text-sm text-zinc-300">
              Aguardando o capitão. A tela atualiza sozinha.
            </p>
          )}
          {canAct && next.kind === "side" && (
            <div className="mt-3 flex flex-wrap gap-3">
              {(["CT", "T"] as const).map((side) => (
                <form key={side} action={vetoMove}>
                  {hidden}
                  {turn}
                  <input type="hidden" name="side" value={side} />
                  <SubmitButton className={buttonClass()}>
                    Começar de {sideLabel[side]}
                  </SubmitButton>
                </form>
              ))}
            </div>
          )}
        </div>
      )}

      {!drawn && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {p.pool.map((m) => {
            const bannedBy = s.banned.get(m.id);
            const pickedBy = s.picked.get(m.id);
            const decider =
              done &&
              finalMaps.some((x) => x.mapId === m.id && x.pickedBy === null);
            const free = !bannedBy && !pickedBy && !decider;
            const clickable = canAct && free && next && next.kind !== "side";
            const tone = bannedBy
              ? "border-zinc-800 grayscale"
              : pickedBy || decider
                ? "border-amber-500"
                : "border-zinc-700";
            const auto = autoMaps.has(m.id) ? " (tempo esgotado)" : "";
            const caption = bannedBy
              ? `banido por ${p.teamName[bannedBy]}${auto}`
              : pickedBy
                ? `escolhido por ${p.teamName[pickedBy]}${auto}`
                : decider
                  ? "decider"
                  : clickable
                    ? next.kind === "ban"
                      ? "Banir"
                      : "Escolher"
                    : "";
            const body = (
              <>
                <span
                  aria-hidden
                  className={`absolute inset-0 ${bannedBy ? "bg-zinc-950/75" : "bg-linear-to-t from-zinc-950 via-zinc-950/55 to-zinc-950/10"}`}
                />
                {!free && (
                  <span aria-hidden className={`absolute top-2 right-2 rounded-controle bg-zinc-950 ${p.open ? "carimbo" : ""}`}>
                    <Badge tone={bannedBy ? "neutro" : "ouro"}>{bannedBy ? "Ban" : decider ? "Decider" : "Pick"}</Badge>
                  </span>
                )}
                <span className={`relative block font-display text-xl leading-tight font-bold uppercase ${bannedBy ? "text-zinc-300 line-through" : "text-zinc-100"}`}>
                  {m.name}
                </span>
                <span className={`relative block min-h-5 text-sm wrap-anywhere ${clickable ? "font-semibold text-amber-300" : "text-zinc-300"}`}>
                  {caption}
                </span>
              </>
            );
            const tile = `relative flex min-h-28 w-full flex-col justify-end overflow-hidden rounded-cartao border p-3 pt-10 text-left ${tone}`;
            const bg = mapArtStyle(m.name);
            return (
              <li key={m.id}>
                {clickable ? (
                  <form action={vetoMove}>
                    {hidden}
                    {turn}
                    <input type="hidden" name="mapId" value={m.id} />
                    <SubmitButton
                      style={bg}
                      className={`${tile} aperta hover:border-amber-500 motion-reduce:transform-none`}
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
          className="painel flex flex-col items-start gap-3 p-4 sm:flex-row sm:items-center sm:gap-4"
        >
          {hidden}
          <p className="min-w-0 flex-1 text-sm text-zinc-300">
            Prefere deixar na sorte? Sorteia{" "}
            {p.format === "bo1" ? "1 mapa" : "3 mapas"} do pool e pula o veto.
            Lado na faca.
          </p>
          <SubmitButton pending="Sorteando…" className={buttonClass("secundario")}>
            Sortear {p.format === "bo1" ? "mapa" : "mapas"}
          </SubmitButton>
        </form>
      )}

      {(done || drawn) && finalMaps.length > 0 && (
        <div className="flex flex-col gap-3">
          <h3 className="section-title text-xl">Mapas da partida</h3>
          <ol className={`grid grid-cols-1 gap-3 ${finalMaps.length > 1 ? "sm:grid-cols-3" : ""}`}>
            {finalMaps.map((m) => (
              <li
                key={m.order}
                style={mapArtStyle(name(m.mapId))}
                className="relative flex min-h-32 flex-col justify-end overflow-hidden rounded-cartao border border-amber-700 p-4 text-sm"
              >
                <span aria-hidden className="absolute inset-0 bg-linear-to-t from-zinc-950 via-zinc-950/65 to-zinc-950/10" />
                <strong className="relative font-display text-2xl leading-tight font-bold text-zinc-100 uppercase">
                  {m.order}. {name(m.mapId)}
                </strong>{" "}
                <span className="relative mt-1 text-sm text-zinc-300">
                  {m.pickedBy
                    ? `(escolha do Time ${p.teamName[m.pickedBy]}), `
                    : "(decider), "}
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
        <p className="text-sm text-zinc-300">
          Lado sorteado pelo sistema (tempo esgotado) em:{" "}
          {autoSides.map((a) => name(a.mapId)).join(", ")}.
        </p>
      )}

      {p.open && p.canOverride && (
        <form
          action={setVetoTimer}
          className="flex flex-wrap items-center gap-3 text-sm text-zinc-300"
        >
          {hidden}
          <label htmlFor="veto-seconds" className="font-medium text-zinc-100">Tempo por jogada:</label>
          <select
            id="veto-seconds"
            name="seconds"
            defaultValue={p.turnSeconds}
            className="min-h-11 rounded-controle border border-linha-campo bg-zinc-950 px-3 text-base text-zinc-100 focus:border-amber-500"
          >
            {TURN_SECONDS_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n === 0 ? "sem timer" : `${n} s`}
              </option>
            ))}
          </select>
          <SubmitButton
            pending="Salvando…"
            className={buttonClass("secundario")}
          >
            Aplicar
          </SubmitButton>
          <span className="text-meta text-zinc-400">
            A vez atual recomeça com o tempo novo.
          </span>
        </form>
      )}

      {p.open && p.canOverride && p.actions.length > 0 && (
        <form action={resetVeto}>
          {hidden}
          <SubmitButton className={buttonClass("leve")}>
            Recomeçar o veto
          </SubmitButton>
        </form>
      )}
    </section>
  );
}
