"use client";

import { useActionState } from "react";
import { correctMatchResult, voidMatchResult } from "@/app/actions/corrections";
import type { FormState } from "@/app/actions/types";
import { Alert, Button } from "@/components/ui";
import type { Team } from "@/lib/veto";

const input = "rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100";

type MapRow = { order: number; name: string; scoreA: number | null; scoreB: number | null };

/** Painel do admin na página da partida: corrigir placar/vencedor ou anular. */
export function Correction({
  matchId,
  maps,
  winner,
  team,
}: {
  matchId: string;
  maps: MapRow[];
  winner: Team | null;
  team: Record<Team, string>;
}) {
  const [fix, fixAction, fixing] = useActionState<FormState, FormData>(correctMatchResult, {});
  const [vd, voidAction, voiding] = useActionState<FormState, FormData>(voidMatchResult, {});
  const voided = winner === null;
  return (
    <details className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4" open={!!(fix.error || fix.ok || vd.error || vd.ok)}>
      <summary className="cursor-pointer text-sm font-semibold text-zinc-300">
        {voided ? "Restaurar partida anulada (admin)" : "Corrigir ou anular resultado (admin)"}
      </summary>
      <p className="mt-2 text-xs text-zinc-500">
        As notas são refeitas nesta partida e em todas as que terminaram depois dela, na ordem.
        Ranking, stats, patentes, rivalidades, conquistas e temporada se ajustam. Fica registrado
        quem mudou e por quê.
      </p>

      {vd.ok && (
        <div className="mt-3">
          <Alert kind="ok">{vd.ok}</Alert>
        </div>
      )}

      <form action={fixAction} className="mt-4 flex flex-col gap-3">
        <input type="hidden" name="matchId" value={matchId} />
        <h3 className="text-sm font-semibold">{voided ? "Restaurar com este resultado" : "Corrigir placar"}</h3>
        {fix.error && <Alert kind="error">{fix.error}</Alert>}
        {fix.ok && <Alert kind="ok">{fix.ok}</Alert>}
        <ul className="flex flex-col gap-2">
          {maps.map((m) => (
            <li key={m.order} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="w-28 truncate text-zinc-400">
                {m.order}. {m.name}
              </span>
              <input
                name={`a${m.order}`}
                type="number"
                min={0}
                max={99}
                defaultValue={m.scoreA ?? ""}
                aria-label={`${team.A}, mapa ${m.order}`}
                className={`${input} w-16`}
              />
              <span className="text-zinc-500">x</span>
              <input
                name={`b${m.order}`}
                type="number"
                min={0}
                max={99}
                defaultValue={m.scoreB ?? ""}
                aria-label={`${team.B}, mapa ${m.order}`}
                className={`${input} w-16`}
              />
            </li>
          ))}
        </ul>
        <p className="text-xs text-zinc-500">
          {team.A} à esquerda, {team.B} à direita. Deixe em branco o mapa que não foi jogado.
        </p>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-zinc-300">Vencedor</span>
          <select name="winner" defaultValue="" className={`${input} self-start`}>
            <option value="">Pelo placar</option>
            <option value="A">{team.A}</option>
            <option value="B">{team.B}</option>
          </select>
          <span className="text-xs text-zinc-500">Só precisa escolher se o placar estiver incompleto.</span>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-zinc-300">Motivo</span>
          <input name="reason" required minLength={3} maxLength={200} className={input} placeholder="Ex.: placar do mapa 2 lançado invertido" />
        </label>
        <Button disabled={fixing} className="self-start">
          {fixing ? "Recalculando…" : voided ? "Restaurar partida" : "Salvar correção"}
        </Button>
      </form>

      {!voided && (
        <form action={voidAction} className="mt-6 flex flex-col gap-3 border-t border-zinc-800 pt-4">
          <input type="hidden" name="matchId" value={matchId} />
          <h3 className="text-sm font-semibold text-red-400">Anular partida</h3>
          <p className="text-xs text-zinc-500">
            A partida continua no histórico como anulada, mas deixa de valer para nota, ranking,
            stats e temporada. Dá para restaurar depois.
          </p>
          {vd.error && <Alert kind="error">{vd.error}</Alert>}
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-zinc-300">Motivo</span>
            <input name="reason" required minLength={3} maxLength={200} className={input} placeholder="Ex.: servidor caiu e a partida não terminou" />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="confirm" required />
            Confirmo que esta partida não deve valer
          </label>
          <button
            disabled={voiding}
            className="self-start rounded-md border border-red-700 px-4 py-2 text-sm font-semibold text-red-300 hover:bg-red-950/60 disabled:opacity-50"
          >
            {voiding ? "Anulando…" : "Anular partida"}
          </button>
        </form>
      )}
    </details>
  );
}
