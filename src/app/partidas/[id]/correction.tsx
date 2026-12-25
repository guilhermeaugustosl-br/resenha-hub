"use client";

import { useActionState } from "react";
import { correctMatchResult, voidMatchResult } from "@/app/actions/corrections";
import type { FormState } from "@/app/actions/types";
import { Disclosure } from "@/components/data";
import { Alert, Button, Check, Field, Select } from "@/components/ui";
import type { Team } from "@/lib/veto";

const score = "min-h-11 w-18 rounded-controle border border-linha-campo bg-zinc-950 px-3 text-base text-zinc-100 tabular-nums";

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
    <Disclosure
      title={voided ? "Restaurar partida anulada (admin)" : "Corrigir ou anular resultado (admin)"}
      open={!!(fix.error || fix.ok || vd.error || vd.ok)}
    >
      <p className="max-w-prose">
        Os ratings são refeitos nesta partida e em todas as que terminaram depois dela, na ordem.
        Ranking, stats, rivalidades, conquistas e temporada se ajustam. Fica registrado
        quem mudou e por quê.
      </p>

      {vd.ok && (
        <div className="mt-3">
          <Alert kind="ok">{vd.ok}</Alert>
        </div>
      )}

      <form action={fixAction} className="mt-6 flex flex-col gap-4">
        <input type="hidden" name="matchId" value={matchId} />
        <h3 className="text-lg font-semibold text-zinc-100">{voided ? "Restaurar com este resultado" : "Corrigir placar"}</h3>
        {fix.error && <Alert kind="error">{fix.error}</Alert>}
        {fix.ok && <Alert kind="ok">{fix.ok}</Alert>}
        <ul className="flex flex-col gap-2">
          {maps.map((m) => (
            <li key={m.order} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="w-28 truncate text-zinc-300">
                {m.order}. {m.name}
              </span>
              <input
                name={`a${m.order}`}
                type="number"
                min={0}
                max={99}
                defaultValue={m.scoreA ?? ""}
                aria-label={`${team.A}, mapa ${m.order}`}
                className={score}
              />
              <span className="text-zinc-400">x</span>
              <input
                name={`b${m.order}`}
                type="number"
                min={0}
                max={99}
                defaultValue={m.scoreB ?? ""}
                aria-label={`${team.B}, mapa ${m.order}`}
                className={score}
              />
            </li>
          ))}
        </ul>
        <p className="text-zinc-300">
          {team.A} à esquerda, {team.B} à direita. Deixe em branco o mapa que não foi jogado.
        </p>
        <div className="max-w-64">
          <Select
            label="Vencedor"
            name="winner"
            defaultValue=""
            hint="Só precisa escolher se o placar estiver incompleto."
          >
            <option value="">Pelo placar</option>
            <option value="A">{team.A}</option>
            <option value="B">{team.B}</option>
          </Select>
        </div>
        <Field
          label="Motivo"
          name="reason"
          required
          minLength={3}
          maxLength={200}
          placeholder="Ex.: placar do mapa 2 lançado invertido"
        />
        <Button disabled={fixing} className="self-start">
          {fixing ? "Recalculando…" : voided ? "Restaurar partida" : "Salvar correção"}
        </Button>
      </form>

      {!voided && (
        <form action={voidAction} className="mt-6 flex flex-col gap-4 border-t border-zinc-700 pt-6">
          <input type="hidden" name="matchId" value={matchId} />
          <h3 className="text-lg font-semibold text-zinc-100">Anular partida</h3>
          <p className="text-zinc-300">
            A partida continua no histórico como anulada, mas deixa de valer para RP, ranking,
            stats e temporada. Dá para restaurar depois.
          </p>
          {vd.error && <Alert kind="error">{vd.error}</Alert>}
          <Field
            label="Motivo"
            name="reason"
            required
            minLength={3}
            maxLength={200}
            placeholder="Ex.: servidor caiu e a partida não terminou"
          />
          <Check name="confirm" required label="Confirmo que esta partida não deve valer" />
          <Button variant="perigo" disabled={voiding} className="self-start">
            {voiding ? "Anulando…" : "Anular partida"}
          </Button>
        </form>
      )}
    </Disclosure>
  );
}
