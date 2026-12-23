"use client";

import { useActionState, useState } from "react";
import { linkTeamspeak, unlinkTeamspeak, type TsLinkState } from "@/app/actions/teamspeak";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Field } from "@/components/ui";

const primary = "min-h-10 rounded-md bg-amber-500 px-4 py-2 btn text-zinc-950 hover:bg-amber-400";
const quiet = "min-h-10 text-sm text-zinc-400 hover:text-amber-300";

/** "Ligar meu TS": a pessoa prova que é dona da identidade com um código que só chega nela. */
export function TeamspeakForm({
  linked,
  joinUrl,
  myNickname,
}: {
  linked: { nickname: string } | null;
  joinUrl: string;
  myNickname: string;
}) {
  const [state, action] = useActionState<TsLinkState, FormData>(linkTeamspeak, { step: "find" });
  const [confirming, setConfirming] = useState(false);

  if (linked)
    return (
      <div className="flex flex-col gap-3 text-sm">
        <p className="text-zinc-300">
          <span className="font-semibold text-emerald-300">TS ligado</span>
          {linked.nickname && (
            <>
              {" "}
              como <strong className="text-zinc-100">{linked.nickname}</strong>
            </>
          )}
          . Quando os times forem confirmados, o site te leva para o canal do seu time e, no fim, te traz de volta.
        </p>
        {!confirming ? (
          <button type="button" onClick={() => setConfirming(true)} className={`${quiet} self-start`}>
            Desligar meu TS
          </button>
        ) : (
          <form action={unlinkTeamspeak} className="flex flex-wrap items-center gap-3">
            <SubmitButton
              pending="Desligando…"
              className="min-h-10 rounded-md border border-red-700 px-4 py-2 text-sm font-semibold text-red-300 hover:bg-red-950/50"
            >
              Desligar meu TS
            </SubmitButton>
            <button type="button" onClick={() => setConfirming(false)} className={quiet}>
              Manter ligado
            </button>
          </form>
        )}
      </div>
    );

  // Quem usa o mesmo nick nos dois lugares aparece primeiro.
  const same = (n: string) => n.trim().toLowerCase() === myNickname.toLowerCase();
  const people = [...(state.people ?? [])].sort((a, b) => Number(same(b.nickname)) - Number(same(a.nickname)));

  return (
    <div className="flex flex-col gap-4 text-sm">
      {state.step === "find" && (
        <p className="text-zinc-400">
          Ligue uma vez só. Depois, o site te leva sozinho para o canal do seu time quando a partida começar.
        </p>
      )}
      {state.error && <Alert kind="error">{state.error}</Alert>}

      {state.step === "find" && (
        <ol className="flex flex-col gap-4">
          <li className="flex flex-col items-start gap-2">
            <span className="text-zinc-200">1. Entre no TeamSpeak da Resenha.</span>
            <a
              href={joinUrl}
              className="inline-flex min-h-10 items-center rounded-md border border-zinc-700 px-4 py-2 font-semibold text-zinc-200 hover:border-amber-500"
            >
              Abrir o TeamSpeak
            </a>
          </li>
          <li className="flex flex-col items-start gap-2">
            <span className="text-zinc-200">2. Já entrou? O site procura você lá.</span>
            <form action={action}>
              <input type="hidden" name="intent" value="find" />
              <SubmitButton pending="Procurando…" className={primary}>
                Ligar meu TS
              </SubmitButton>
            </form>
          </li>
        </ol>
      )}

      {state.step === "pick" && (
        <>
          <form action={action} className="flex flex-col gap-2">
            <input type="hidden" name="intent" value="pick" />
            <p className="text-zinc-200">Quem é você no TeamSpeak? O código chega lá.</p>
            <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto">
              {people.map((p) => (
                <li key={p.uid}>
                  <SubmitButton
                    name="uid"
                    value={p.uid}
                    className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-zinc-700 px-3 py-2 text-left text-zinc-100 hover:border-amber-500"
                  >
                    <span className="min-w-0 flex-1 truncate">{p.nickname}</span>
                    <span className="shrink-0 text-xs font-semibold text-amber-400">Sou eu</span>
                  </SubmitButton>
                </li>
              ))}
            </ul>
          </form>
          <form action={action}>
            <input type="hidden" name="intent" value="find" />
            <SubmitButton pending="Procurando…" className={quiet}>
              Não apareci, procurar de novo
            </SubmitButton>
          </form>
        </>
      )}

      {state.step === "code" && (
        <>
          <form action={action} className="flex flex-col gap-3">
            <input type="hidden" name="intent" value="code" />
            <p className="text-zinc-200">
              Mandei um código para <strong>{state.nickname || "você"}</strong> no TeamSpeak. Digite aqui:
            </p>
            <Field
              label="Código do TeamSpeak"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              required
              hint="São 6 números e valem por 10 minutos."
            />
            <SubmitButton pending="Conferindo…" className={`${primary} self-start`}>
              Confirmar código
            </SubmitButton>
          </form>
          <div className="flex flex-wrap gap-x-5">
            <form action={action}>
              <input type="hidden" name="intent" value="pick" />
              <input type="hidden" name="uid" value={state.uid} />
              <SubmitButton pending="Mandando…" className={quiet}>
                Mandar outro código
              </SubmitButton>
            </form>
            <form action={action}>
              <input type="hidden" name="intent" value="find" />
              <SubmitButton pending="Procurando…" className={quiet}>
                Não sou eu, escolher de novo
              </SubmitButton>
            </form>
          </div>
        </>
      )}
    </div>
  );
}
