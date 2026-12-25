"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { pollMatchServer } from "@/app/actions/matchzy";
import { Icon } from "@/components/icons";
import { Button } from "@/components/ui";

/**
 * Lê o servidor enquanto a página está aberta, também com a aba em segundo
 * plano (mais devagar): na hora do jogo todo mundo está com o CS2 na frente, e
 * o tempo de aquecimento só corre com leituras. O banco garante uma
 * leitura de RCON por partida a cada 8 s, então 10 abas abertas não viram 10
 * conexões. Quando muda algo, o Realtime (LiveRefresh) recarrega todo mundo;
 * aqui recarregamos também, para quem está sem Realtime.
 */
export function ServerPoller({ matchId, active }: { matchId: string; active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stop) return;
      const visible = document.visibilityState === "visible";
      if (navigator.onLine) {
        try {
          if ((await pollMatchServer(matchId)) && visible) router.refresh();
        } catch {
          // sem internet ou sessão caiu: tenta na próxima
        }
      }
      timer = setTimeout(tick, (visible ? 10_000 : 20_000) + Math.random() * 3_000);
    };
    timer = setTimeout(tick, 1_000 + Math.random() * 2_000);
    // Voltou do jogo: mostra o que mudou enquanto a aba estava escondida.
    const onShow = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [matchId, active, router]);
  return null;
}

export function CopyButton({ text, label = "Copiar" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="secundario"
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
      className="shrink-0"
    >
      {copied && <Icon name="ok" className="chega size-4 text-ok" />}
      {copied ? "Copiado" : label}
    </Button>
  );
}

const WAIT_MS = 75_000;

/**
 * PARTIDA LIBERADA: um clique abre o CS2 pela Steam já conectando no
 * servidor da partida (o MatchZy põe cada um no time certo pelo SteamID).
 * O navegador não tem como saber se o CS2 está aberto; quem diz se deu certo
 * é o próprio servidor (status lido por RCON). Por isso:
 * - "Conectando…" até o servidor listar você;
 * - "Conectado" só quando o servidor confirma;
 * - sem confirmação em ~75 s, mostra o que fazer e libera tentar de novo.
 * O botão trava enquanto tenta, para não disparar várias conexões.
 */
export function JoinServer({
  matchId,
  steamUrl,
  command,
  myState,
  clientsKnown,
  mySide = null,
}: {
  matchId: string;
  /** Lado do meu time no servidor agora (null = ainda não se sabe). */
  mySide?: "CT" | "TR" | null;
  steamUrl: string;
  command: string;
  /** Estado real visto no servidor (null = o servidor não informa). */
  myState: "waiting" | "connected" | "disconnected" | null;
  clientsKnown: boolean;
}) {
  const key = `resenha:join:${matchId}`;
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const anchor = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    // Recarregou no meio da tentativa: continua "Conectando…" (sessionStorage, só nesta aba).
    const v = Number(sessionStorage.getItem(key));
    if (!v || Date.now() - v >= WAIT_MS) return;
    const t = setTimeout(() => setStartedAt(v), 0);
    return () => clearTimeout(t);
  }, [key]);
  useEffect(() => {
    if (!startedAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [startedAt]);

  const connected = myState === "connected";
  const trying = !!startedAt && !connected && now - startedAt < WAIT_MS;
  const timedOut = !!startedAt && !connected && now - startedAt >= WAIT_MS;

  const start = () => {
    if (trying) return;
    const t = Date.now();
    sessionStorage.setItem(key, String(t));
    setStartedAt(t);
    setNow(t);
    anchor.current?.click();
  };

  return (
    <section className="painel-destaque flex flex-col gap-4 p-4 sm:p-6">
      <a ref={anchor} href={steamUrl} className="hidden" aria-hidden tabIndex={-1}>
        abrir
      </a>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <Button
          variant={connected ? "confirmar" : "principal"}
          size="lg"
          type="button"
          onClick={start}
          disabled={trying || connected}
          className={`shrink-0 ${connected ? "disabled:opacity-100" : ""}`}
        >
          {connected && <Icon name="ok" className="chega size-6" />}
          {connected ? "Conectado" : trying ? "Conectando…" : "Partida liberada"}
        </Button>
        <p className="min-w-0 flex-1 text-base text-zinc-100" aria-live="polite">
          {connected
            ? "O servidor confirmou: você está dentro. No aquecimento, digite .ready no chat quando estiver pronto."
            : trying
              ? "Abrindo o CS2 pela Steam e entrando no servidor. Aceite a janela do navegador, se aparecer."
              : myState === "disconnected"
                ? "Você saiu do servidor. Toque de novo para voltar à partida."
                : "Um toque abre o CS2 já conectando no servidor da partida."}
        </p>
      </div>
      {!connected && (
        <p className="text-sm text-zinc-300">
          Ao entrar, você vai direto para o seu time
          {mySide ? (
            <>
              {" "}
              (<strong className="font-semibold text-zinc-100">{mySide}</strong>)
            </>
          ) : null}
          . Se a tela de times aparecer, é só esperar 1 segundo. Não dá para trocar de lado.
        </p>
      )}
      {!clientsKnown && startedAt && !connected && (
        <p className="text-sm text-zinc-300">
          O servidor não está informando quem entrou agora, então o site não confirma a conexão. Confira dentro do jogo.
        </p>
      )}
      {timedOut && (
        <div role="alert" className="flex flex-col gap-3 rounded-controle border border-ruim/50 bg-zinc-950 p-4 text-sm text-zinc-100">
          <strong className="font-semibold text-ruim">O servidor ainda não viu você entrar.</strong>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-zinc-300">
            <li>Confira se a Steam está aberta e logada na conta do SteamID do seu perfil.</li>
            <li>Se o CS2 não abriu, abra o jogo e cole no console:</li>
          </ul>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <code className="min-w-0 flex-1 rounded-controle border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-sm wrap-anywhere">{command}</code>
            <CopyButton text={command} />
          </div>
          <Button
            variant="secundario"
            type="button"
            onClick={() => {
              sessionStorage.removeItem(key);
              setStartedAt(null);
            }}
            className="self-start"
          >
            Tentar de novo
          </Button>
        </div>
      )}
    </section>
  );
}
