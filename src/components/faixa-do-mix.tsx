"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import { checkIn } from "@/app/actions/discipline";
import type { FormState } from "@/app/actions/types";
import { Icon } from "@/components/icons";
import { SlotsBar } from "@/components/lobby-card";
import { SubmitButton } from "@/components/submit-button";
import { buttonClass } from "@/components/ui";
import { chaveFechada, naPaginaDoMix, type Faixa } from "@/lib/faixa";

const FECHADA = "resenha:faixa-fechada";
// Mesma conta da sala do lobby: a mudança chega para 10 pessoas juntas, e nem todas perguntam no mesmo instante.
const MIN_DELAY_MS = 400;
const JITTER_MS = 800;
const MIN_GAP_MS = 1500;

const lerFechada = () => {
  try {
    return sessionStorage.getItem(FECHADA);
  } catch {
    return null; // navegador sem armazenamento: só não lembra que foi fechada
  }
};

/**
 * Faixa do mix ao vivo: acompanha a pessoa em toda página, com o próximo passo a um toque.
 * Fica no cabeçalho, que o Next não recarrega ao navegar; por isso busca os próprios dados
 * (`/api/faixa`) e escuta o Realtime. O que ela diz em cada etapa está em `lib/faixa.ts`.
 */
export function FaixaDoMix({ meId }: { meId: string }) {
  const path = usePathname();
  // A última faixa fica guardada para sair da tela com o texto que tinha.
  const [faixa, setFaixa] = useState<Faixa | null>(null);
  const [ativa, setAtiva] = useState(false);
  const [atraso, setAtraso] = useState(0);
  const [fechada, setFechada] = useState<string | null>(null);
  const saiuDoMix = useRef(false);

  const fechar = useCallback((f: Faixa) => {
    const chave = chaveFechada(f);
    setFechada(chave);
    try {
      sessionStorage.setItem(FECHADA, chave);
    } catch {}
  }, []);

  const pedido = useRef(0);
  const buscar = useCallback(async () => {
    const n = ++pedido.current;
    const r = await fetch("/api/faixa").catch(() => null); // sem internet: fica o que já está
    if (!r?.ok || r.redirected) return;
    const { faixa: nova, agora } = (await r.json()) as { faixa: Faixa | null; agora: number };
    if (n !== pedido.current) return; // já saiu um pedido mais novo
    setAtraso(agora - Date.now());
    setFechada(lerFechada());
    setAtiva(!!nova);
    if (nova) setFaixa(nova);
    // Acabou de ver o resultado na página da partida: não repete.
    if (nova?.etapa === "fim" && saiuDoMix.current) fechar(nova);
    saiuDoMix.current = false;
  }, [fechar]);

  const espera = useRef<ReturnType<typeof setTimeout>>(undefined);
  const ultima = useRef(0);
  /** Várias mudanças seguidas viram uma busca só. */
  const agendar = useCallback(() => {
    if (espera.current) return;
    const ms = Math.max(MIN_DELAY_MS + Math.random() * JITTER_MS, ultima.current + MIN_GAP_MS - Date.now());
    espera.current = setTimeout(() => {
      espera.current = undefined;
      ultima.current = Date.now();
      void buscar();
    }, ms);
  }, [buscar]);
  useEffect(
    () => () => {
      clearTimeout(espera.current);
      espera.current = undefined;
    },
    [],
  );

  // Ao abrir o site e ao sair de um lobby ou de uma partida (onde a pessoa entra, sai e confirma).
  const antes = useRef<string>(undefined);
  useEffect(() => {
    const de = antes.current;
    antes.current = path;
    if (de === path) return;
    const doMix = !!de && /^\/(lobbies|partidas)\/./.test(de);
    if (doMix) saiuDoMix.current = true;
    if (!de || doMix) void buscar();
  }, [path, buscar]);

  // No celular a conexão cai quando a pessoa troca de app.
  useEffect(() => {
    const voltou = () => {
      if (document.visibilityState === "visible") agendar();
    };
    document.addEventListener("visibilitychange", voltou);
    window.addEventListener("online", voltou);
    return () => {
      document.removeEventListener("visibilitychange", voltou);
      window.removeEventListener("online", voltou);
    };
  }, [agendar]);

  // Alguém me pôs num lobby (ou tirou), em qualquer página.
  useMudancas(`faixa-${meId}`, `player_id=eq.${meId}`, EU, agendar);
  // O mix em si, menos na página dele, que já se atualiza sozinha.
  const naPagina = !!faixa && naPaginaDoMix(faixa, path);
  const segue = ativa && !!faixa && !naPagina;
  useMudancas(segue ? `faixa-lobby-${faixa.lobbyId}` : null, `lobby_id=eq.${faixa?.lobbyId}`, LOBBY, agendar);
  useMudancas(segue && faixa.matchId ? `faixa-partida-${faixa.matchId}` : null, `match_id=eq.${faixa?.matchId}`, PARTIDA, agendar);

  if (!faixa) return null;
  const aberta = segue && fechada !== chaveFechada(faixa);
  return <Desenho f={faixa} aberta={aberta} atraso={atraso} aoZerar={agendar} aoConfirmar={buscar} aoFechar={() => fechar(faixa)} />;
}

const EU = ["lobby_players"];
const LOBBY = ["lobby_players", "lobbies", "matches"];
const PARTIDA = ["veto_actions", "match_drafts", "match_draft_picks"];

/** Assina o Realtime de algumas tabelas com o mesmo filtro. `canal` nulo não assina nada. */
function useMudancas(canal: string | null, filtro: string, tabelas: string[], avisar: () => void) {
  useEffect(() => {
    if (!canal) return;
    let parar = () => {};
    let cancelado = false;
    import("@/lib/supabase/realtime")
      .then(({ realtimeClient }) => realtimeClient())
      .then((supabase) => {
        if (cancelado || !supabase) return;
        const c = supabase.channel(canal);
        for (const table of tabelas)
          c.on(
            "postgres_changes",
            // A tabela lobbies é filtrada pelo próprio id.
            { event: "*", schema: "public", table, filter: table === "lobbies" ? filtro.replace("lobby_id", "id") : filtro },
            avisar,
          );
        // Assinatura no ar (na abertura e a cada reconexão): busca o que mudou antes dela.
        c.on("system", {}, (m) => {
          if (m.extension === "postgres_changes" && m.status === "ok") avisar();
        });
        c.subscribe();
        parar = () => void supabase.removeChannel(c);
      })
      .catch(() => {});
    return () => {
      cancelado = true;
      parar();
    };
  }, [canal, filtro, tabelas, avisar]);
}

function Desenho({
  f,
  aberta,
  atraso,
  aoZerar,
  aoConfirmar,
  aoFechar,
}: {
  f: Faixa;
  aberta: boolean;
  atraso: number;
  aoZerar: () => void;
  aoConfirmar: () => Promise<void>;
  aoFechar: () => void;
}) {
  const [estado, confirmar] = useActionState<FormState, FormData>(async (antes, form) => {
    const r = await checkIn(antes, form);
    await aoConfirmar(); // o botão só solta quando a faixa já mostra o passo seguinte
    return r;
  }, {});
  const urgente = !!f.acao && f.etapa !== "fim";
  return (
    <aside
      aria-label="Seu mix agora"
      data-faixa
      data-aberto={aberta || undefined}
      data-etapa={f.etapa}
      className={`recado [view-transition-name:faixa] fixed inset-x-2 bottom-[calc(4rem+1px+env(safe-area-inset-bottom))] z-30 rounded-cartao border bg-zinc-950 shadow-2xl shadow-black md:inset-x-auto md:right-6 md:bottom-6 md:w-96 ${urgente ? "border-amber-500" : "border-amber-700"}`}
    >
      <div className="flex min-h-18 items-center gap-1 py-2 pl-4">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-sm leading-tight text-zinc-300">
            <span aria-hidden className={`size-2 shrink-0 rounded-full ${f.etapa === "fim" ? "bg-zinc-500" : "bg-ok"}`} />
            <span className="truncate">{f.rotulo}</span>
          </p>
          <p className={`font-display ${f.etapa === "jogo" && !f.acao ? "text-3xl" : "text-xl"} leading-tight font-bold uppercase ${f.tom === "vitoria" ? "text-ok" : f.tom === "derrota" ? "text-ruim" : "text-cream"}`}>
            {/* A faixa inteira leva ao mix; os botões ficam por cima. */}
            <Link href={f.href} className="block after:absolute after:inset-0 after:rounded-cartao">
              <span key={f.titulo} className="chega inline-block origin-left">
                {f.titulo}
              </span>
              {f.prazo && (
                <>
                  {" "}
                  <Contagem key={f.prazo} ate={f.prazo} atraso={atraso} alerta={f.etapa === "veto" ? 10 : 60} aoZerar={aoZerar} />
                </>
              )}
            </Link>
          </p>
          {f.barra && (
            <span className="mt-1.5 block max-w-56">
              <SlotsBar filled={f.barra.cheios} max={f.barra.total} />
            </span>
          )}
          {f.confirmar && estado.error && (
            <p role="alert" className="mt-1 text-sm text-ruim">
              {estado.error}
            </p>
          )}
        </div>
        {f.confirmar ? (
          <form action={confirmar} className="relative z-10 shrink-0">
            <input type="hidden" name="id" value={f.lobbyId} />
            <SubmitButton className={`${buttonClass()} px-3!`}>{f.acao}</SubmitButton>
          </form>
        ) : f.acao ? (
          // Só desenho: quem recebe o toque é o link da faixa inteira.
          <span aria-hidden className={`${buttonClass(f.etapa === "fim" ? "secundario" : "principal")} shrink-0 px-3!`}>
            {f.acao}
          </span>
        ) : (
          <Icon name="avanca" className="size-5 shrink-0 text-amber-300" />
        )}
        <button
          type="button"
          onClick={aoFechar}
          aria-label="Esconder a faixa do mix"
          className="relative z-10 flex size-11 shrink-0 items-center justify-center rounded-controle text-zinc-400 hover:text-zinc-100"
        >
          <Icon name="x" className="size-4" />
        </button>
      </div>
    </aside>
  );
}

/** Contagem que avisa uma vez quando zera: o servidor diz o que vem depois. */
function Contagem({ ate, atraso, alerta, aoZerar }: { ate: string; atraso: number; alerta: number; aoZerar: () => void }) {
  const fim = new Date(ate).getTime() - atraso;
  const [resta, setResta] = useState(() => fim - Date.now());
  useEffect(() => {
    const t = setInterval(() => {
      const ms = fim - Date.now();
      setResta(ms);
      if (ms <= 0) {
        clearInterval(t);
        aoZerar();
      }
    }, 500);
    return () => clearInterval(t);
  }, [fim, aoZerar]);
  const s = Math.max(0, Math.ceil(resta / 1000));
  const h = Math.floor(s / 3600);
  const mm = Math.floor(s / 60) % 60;
  const ss = String(s % 60).padStart(2, "0");
  return (
    <span role="timer" className={`tabular-nums ${s <= alerta ? "text-ruim" : "text-amber-300"}`}>
      {h ? `${h}:${String(mm).padStart(2, "0")}:${ss}` : `${mm}:${ss}`}
    </span>
  );
}
