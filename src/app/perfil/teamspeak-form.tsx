"use client";

import { useActionState, useEffect, useState, type ComponentProps } from "react";
import { amIOnTeamspeak, checkTeamspeakEntry, linkTeamspeak, unlinkTeamspeak, type TsLinkState } from "@/app/actions/teamspeak";
import { SubmitButton } from "@/components/submit-button";
import { TS_DOWNLOAD, TsCodeExample } from "@/components/teamspeak-guide";
import { Alert, Field } from "@/components/ui";
import { startTour } from "@/lib/tour-store";

const primary = "min-h-10 rounded-md bg-amber-500 px-4 py-2 btn text-zinc-950 hover:bg-amber-400";
const quiet = "min-h-10 text-sm text-zinc-400 hover:text-amber-300";

/** Número do passo, igual ao da Ajuda e das boas-vindas. */
function StepItem({ n, title, children, ...li }: ComponentProps<"li"> & { n: number; title: string }) {
  return (
    <li {...li} className="flex gap-3">
      <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-amber-500 text-sm font-bold text-zinc-950">
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2 pt-0.5">
        <p className="font-semibold text-zinc-100">{title}</p>
        {children}
      </div>
    </li>
  );
}

/** Onde a pessoa está no caminho, depois que começou. */
const StepCount = ({ n }: { n: number }) => (
  <p className="text-xs font-semibold tracking-wider text-amber-400 uppercase">Passo {n} de 2</p>
);

const PRESENCE_MS = 15_000;

/** Se a pessoa está dentro do TeamSpeak agora. Confere sozinho enquanto a página está à vista. */
function Presence() {
  const [online, setOnline] = useState<boolean | null | undefined>(undefined);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    let busy = false;
    const check = async () => {
      clearTimeout(timer);
      if (busy || document.hidden) return; // ao voltar para a página, confere na hora
      busy = true;
      const r = await amIOnTeamspeak().catch(() => null);
      busy = false;
      if (stopped) return;
      setOnline(r);
      timer = setTimeout(check, PRESENCE_MS);
    };
    void check();
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, []);
  const [dot, text, label] =
    online === undefined
      ? ["bg-zinc-600", "text-zinc-400", "Conferindo…"]
      : online === null
        ? ["bg-zinc-600", "text-zinc-400", "Não consegui conferir agora"]
        : online
          ? ["bg-emerald-400", "text-emerald-300", "Conectado"]
          : ["bg-red-500", "text-red-300", "Desconectado"];
  return (
    <p role="status" className={`flex items-center gap-2 font-semibold ${text}`}>
      <span aria-hidden className={`size-2.5 rounded-full ${dot}`} />
      {label}
    </p>
  );
}

const CHECK_MS = 5_000;
const GIVE_UP_MS = 3 * 60_000;

/**
 * "Ligar meu TS": o botão abre o TeamSpeak com um código no nome, e o site liga
 * sozinho quem entrar com ele. A lista com código por mensagem fica de reserva.
 */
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
  const [entry, setEntry] = useState<{ status: "idle" | "waiting" | "linked" | "late" } | { status: "error"; error: string }>({
    status: "idle",
  });

  const waiting = entry.status === "waiting";
  useEffect(() => {
    if (!waiting) return;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const until = Date.now() + GIVE_UP_MS;
    const check = async () => {
      // Sem internet por um instante não é erro: tenta de novo na próxima.
      const r = await checkTeamspeakEntry().catch(() => ({ status: "waiting" as const }));
      if (stopped) return;
      if (r.status !== "waiting") setEntry(r);
      else if (Date.now() > until) setEntry({ status: "late" });
      else timer = setTimeout(check, CHECK_MS);
    };
    timer = setTimeout(check, CHECK_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [waiting]);

  if (linked)
    return (
      <div className="flex flex-col gap-3 text-sm">
        <Presence />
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
        <p className="text-zinc-400">
          Isso fica salvo mesmo com o TeamSpeak fechado. Em dia de mix, é só entrar nele antes de os times fecharem.
        </p>
        {entry.status === "linked" && (
          <p className="text-zinc-400">
            Seu nome no TeamSpeak ficou com um código no fim. Para tirar, feche o TeamSpeak e entre de novo pelo botão
            abaixo.
          </p>
        )}
        <a href={joinUrl} className={`${primary} inline-flex items-center self-start`}>
          Entrar no TeamSpeak
        </a>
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
        <>
          <p className="text-zinc-400">
            Ligue uma vez só. Depois, o site te leva sozinho para o canal do seu time quando os times forem confirmados.
          </p>
          <button
            type="button"
            onClick={() => startTour("teamspeak")}
            className="min-h-10 self-start font-semibold text-amber-400 underline hover:text-amber-300"
          >
            Me mostra como fazer
          </button>
        </>
      )}
      {state.error && <Alert kind="error">{state.error}</Alert>}

      {state.step === "find" && (
        <>
          <ol className="flex flex-col gap-5">
            <StepItem n={1} title="No PC em que você joga, feche o TeamSpeak" data-tour="ts-preparar">
              <p className="text-zinc-400">
                Ainda não tem?{" "}
                <a href={TS_DOWNLOAD} target="_blank" rel="noreferrer" className="text-amber-400 underline">
                  Baixe o TeamSpeak 3
                </a>{" "}
                (grátis) e instale.
              </p>
            </StepItem>
            <StepItem n={2} title="Toque neste botão, também no PC" data-tour="ts-entrar">
              <a href={joinUrl} onClick={() => setEntry({ status: "waiting" })} className={`${primary} inline-flex items-center`}>
                Entrar no TeamSpeak e ligar
              </a>
              <p className="text-zinc-400">
                Se o navegador perguntar, deixe abrir o TeamSpeak. Você entra com um código no nome. Não mude: é ele que
                mostra ao site quem é você.
              </p>
            </StepItem>
            <StepItem n={3} title="Volte aqui e espere aparecer TS ligado" data-tour="ts-pronto">
              <div role="status" className="text-zinc-400">
                {waiting ? (
                  <p className="font-semibold text-amber-300">Esperando você entrar no TeamSpeak…</p>
                ) : entry.status === "late" ? (
                  <p className="text-zinc-200">Ainda não te vi no TeamSpeak. Feche ele e toque no botão de novo.</p>
                ) : (
                  <p>Leva uns segundos depois que você entra.</p>
                )}
              </div>
              {entry.status === "error" && <Alert kind="error">{entry.error}</Alert>}
            </StepItem>
          </ol>
          <details className="border-t border-zinc-800 pt-3" data-tour="ts-reserva">
            <summary className="min-h-10 cursor-pointer py-2 text-zinc-400 hover:text-amber-300">
              Não deu certo ou está no celular?
            </summary>
            <div className="flex flex-col items-start gap-3 pt-1">
              <p className="text-zinc-400">
                Entre no TeamSpeak da Resenha pelo PC e deixe aberto. Depois toque aqui, escolha seu nome e digite o
                código que chegar lá dentro.
              </p>
              <form action={action}>
                <input type="hidden" name="intent" value="find" />
                <SubmitButton
                  pending="Procurando…"
                  className="min-h-10 rounded-md border border-zinc-700 px-4 py-2 font-semibold text-zinc-200 hover:border-amber-500"
                >
                  Ligar com código
                </SubmitButton>
              </form>
            </div>
          </details>
        </>
      )}

      {state.step === "pick" && (
        <>
          <form action={action} className="flex flex-col gap-2">
            <input type="hidden" name="intent" value="pick" />
            <StepCount n={1} />
            <p className="text-base font-semibold text-zinc-100">Qual destes é você no TeamSpeak?</p>
            <p className="text-zinc-400">Toque no seu nome. O código vai chegar lá dentro do TeamSpeak.</p>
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
            <StepCount n={2} />
            <p className="text-base text-zinc-200">
              Abra o TeamSpeak: mandei um código para <strong>{state.nickname || "você"}</strong>. Digite ele aqui.
            </p>
            <TsCodeExample />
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
