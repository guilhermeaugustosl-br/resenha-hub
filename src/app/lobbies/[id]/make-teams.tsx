"use client";

import { useActionState } from "react";
import { makeTeams } from "@/app/actions/lobbies";
import type { FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/submit-button";

/**
 * "Montar times": quem abriu o lobby escolhe os 2 capitães (pode ser ele).
 * Eles caem em times opostos e só eles fazem o veto (pedido do Gui, 14/12).
 */
export function MakeTeams({
  lobbyId,
  meId,
  players,
}: {
  lobbyId: string;
  meId: string;
  players: { playerId: string; nickname: string }[];
}) {
  const [state, action] = useActionState<FormState, FormData>(makeTeams, {});
  return (
    <form action={action} className="rounded-xl border border-amber-700/60 bg-amber-500/5 p-4">
      <input type="hidden" name="id" value={lobbyId} />
      <p className="mb-3 text-sm text-zinc-300">
        Check-in completo. Escolha os 2 capitães (pode ser você): eles ficam em times opostos e só eles fazem o veto.
        Depois a lista de jogadores trava até você desfazer.
      </p>
      <div className="mb-3 grid gap-3 sm:grid-cols-2">
        {(["captain1", "captain2"] as const).map((name, i) => (
          <label key={name} className="flex flex-col gap-1 text-sm">
            <span className="text-zinc-400">Capitão {i + 1}</span>
            <select
              name={name}
              required
              defaultValue=""
              className="min-h-10 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5"
            >
              <option value="" disabled>
                Escolha…
              </option>
              {players.map((p) => (
                <option key={p.playerId} value={p.playerId}>
                  {p.nickname}
                  {p.playerId === meId ? " (você)" : ""}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <SubmitButton
        pending="Montando…"
        className="rounded-md bg-amber-500 px-4 py-2 btn btn-glow text-zinc-950 hover:bg-amber-400"
      >
        Montar times
      </SubmitButton>
      {state.error && (
        <p role="alert" className="mt-2 text-sm text-red-400">
          {state.error}
        </p>
      )}
    </form>
  );
}
