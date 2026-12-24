"use client";

import { useActionState } from "react";
import { makeTeams } from "@/app/actions/lobbies";
import type { FormState } from "@/app/actions/types";
import { SubmitButton } from "@/components/submit-button";
import { buttonClass } from "@/components/ui";
import { rolesText, type PlayerRoles } from "@/lib/cs-roles";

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
  players: { playerId: string; nickname: string; roles?: PlayerRoles }[];
}) {
  const [state, action] = useActionState<FormState, FormData>(makeTeams, {});
  return (
    <form action={action} className="painel border-amber-700 p-4 sm:p-6">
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
              className="min-h-11 rounded-controle border border-linha-campo bg-zinc-950 px-3 text-base"
            >
              <option value="" disabled>
                Escolha…
              </option>
              {players.map((p) => (
                <option key={p.playerId} value={p.playerId}>
                  {p.nickname}
                  {p.playerId === meId ? " (você)" : ""}
                  {p.roles && rolesText(p.roles) ? ` — ${rolesText(p.roles)}` : ""}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <fieldset className="mb-3 grid gap-2 sm:grid-cols-2">
        <legend className="mb-1 text-sm text-zinc-400">Como montar os times</legend>
        <label className="flex cursor-pointer gap-2 rounded-controle border border-linha-campo p-3 text-sm has-[:checked]:border-amber-500 has-[:checked]:bg-amber-500/10">
          <input type="radio" name="mode" value="balanced" defaultChecked className="mt-0.5 accent-amber-500" />
          <span>
            <strong className="block text-zinc-100">Balanceado</strong>
            <span className="text-zinc-400">O site divide pelo RP, o mais equilibrado possível.</span>
          </span>
        </label>
        <label className="flex cursor-pointer gap-2 rounded-controle border border-linha-campo p-3 text-sm has-[:checked]:border-amber-500 has-[:checked]:bg-amber-500/10">
          <input type="radio" name="mode" value="draft" className="mt-0.5 accent-amber-500" />
          <span>
            <strong className="block text-zinc-100">Draft dos capitães</strong>
            <span className="text-zinc-400">Par ou ímpar decide quem começa; os capitães escolhem um por vez.</span>
          </span>
        </label>
      </fieldset>
      <SubmitButton
        pending="Montando…"
        className={buttonClass()}
      >
        Montar times
      </SubmitButton>
      {state.error && (
        <p role="alert" className="mt-2 text-sm text-ruim">
          {state.error}
        </p>
      )}
    </form>
  );
}
