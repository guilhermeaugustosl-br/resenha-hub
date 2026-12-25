"use client";

/**
 * Busca rápida: janela no centro no computador (Ctrl/Cmd + K) e tela cheia no celular.
 *
 * - Páginas saem na hora, do catálogo de lib/search.ts, sem ir ao servidor.
 * - Jogadores e partidas vêm de /api/busca, depois de DEBOUNCE_MS sem digitar. Tecla
 *   nova cancela o pedido anterior, e o que já foi buscado com a janela aberta não repete.
 * - O foco fica no campo; as setas mudam a opção em destaque e o Enter abre.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { Button } from "@/components/ui";
import { ResultMark, Score } from "@/components/data";
import { Icon } from "@/components/icons";
import { PracticeTag } from "@/components/lobby-card";
import { mapImage } from "@/components/map-art";
import { PlayerAvatar } from "@/components/player-avatar";
import { Skeleton } from "@/components/skeleton";
import { dateBR, formatLabel } from "@/lib/format";
import type { Role } from "@/lib/permissions";
import {
  cleanQuery,
  DEBOUNCE_MS,
  highlight,
  MAX_QUERY,
  MIN_QUERY,
  searchPages,
  squash,
  type MatchHit,
  type PlayerHit,
  type SearchPage,
  type SearchResult,
} from "@/lib/search";

const OPEN_EVENT = "rh-busca";
/** Evento síncrono: a janela abre dentro do toque, e aí o iPhone já sobe o teclado. */
const openSearch = () => window.dispatchEvent(new Event(OPEN_EVENT));

const noChange = () => () => {};
/** No servidor sai "Ctrl K"; no Mac troca para "⌘ K" ao carregar. */
const useShortcut = () => useSyncExternalStore(noChange, () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K"), () => "Ctrl K");

/** Lupa do cabeçalho, só no celular. */
export function SearchIconButton() {
  return (
    <button
      type="button"
      onClick={openSearch}
      aria-label="Buscar"
      aria-haspopup="dialog"
      className="relative flex size-9 items-center justify-center rounded-full text-zinc-300 after:absolute after:-inset-1 hover:bg-zinc-800 hover:text-zinc-100 max-[359px]:-mx-2.5 md:hidden"
    >
      <Icon name="busca" />
    </button>
  );
}

/** Botão com o atalho, na linha do menu do computador. */
export function SearchBarButton() {
  const shortcut = useShortcut();
  return (
    <button
      type="button"
      onClick={openSearch}
      aria-haspopup="dialog"
      aria-keyshortcuts="Control+K Meta+K"
      className="relative ml-auto flex h-9 items-center gap-2 rounded-controle border border-linha-campo bg-zinc-950 pr-1.5 pl-3 text-sm text-zinc-300 after:absolute after:-inset-1.5 hover:border-amber-500 hover:text-zinc-100"
    >
      <Icon name="busca" className="size-4" />
      Buscar
      <kbd aria-hidden className="ml-3 rounded bg-superficie-alta px-1.5 py-0.5 font-sans text-meta text-zinc-300">
        {shortcut}
      </kbd>
    </button>
  );
}

const FAILURE: Record<number, string> = {
  401: "Sua sessão expirou. Entre de novo para buscar jogadores e partidas.",
  429: "Muitas buscas seguidas. Espere uns segundos.",
};
const FAILED = "Não deu para buscar jogadores e partidas. Confira a conexão.";

type Found = SearchResult | { error: string };

async function fetchResults(query: string, signal: AbortSignal): Promise<Found> {
  const res = await fetch(`/api/busca?q=${encodeURIComponent(query)}`, { signal });
  // Sem sessão, o proxy manda para a tela de login.
  if (res.redirected) return { error: FAILURE[401] };
  if (!res.ok) return { error: FAILURE[res.status] ?? FAILED };
  return res.json();
}

/** Uma por página, no cabeçalho. Os botões acima e o atalho abrem esta janela. */
export function GlobalSearch({ role }: { role: Role }) {
  const path = usePathname();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [found, setFound] = useState<ReadonlyMap<string, Found>>(new Map());
  const [activeHref, setActiveHref] = useState<string | null>(null);

  const query = cleanQuery(text);
  const remote = squash(query).length >= MIN_QUERY;
  const result = remote ? found.get(query) : undefined;
  const loading = open && remote && !result;

  useEffect(() => {
    const show = () => {
      if (dialog.current?.open) return;
      setText("");
      setFound(new Map());
      setActiveHref(null);
      setOpen(true);
      dialog.current?.showModal();
      input.current?.focus();
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      if (e.repeat) return;
      if (dialog.current?.open) dialog.current.close();
      // Com outra janela aberta (ex.: confirmar exclusão), não passa por cima.
      else if (!document.querySelector("dialog[open]")) show();
    };
    window.addEventListener(OPEN_EVENT, show);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(OPEN_EVENT, show);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  // Trocou de página (o "voltar" do celular, por exemplo): fecha.
  useEffect(() => dialog.current?.close(), [path]);

  useEffect(() => {
    if (!loading) return;
    const request = new AbortController();
    const timer = setTimeout(() => {
      fetchResults(query, request.signal)
        .catch((): Found => ({ error: FAILED }))
        .then((r) => {
          if (!request.signal.aborted) setFound((all) => new Map(all).set(query, r));
        });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      request.abort();
    };
  }, [loading, query]);

  const pages = searchPages(query, role);
  const error = result && "error" in result ? result.error : null;
  const { players, matches } = result && !("error" in result) ? result : { players: [], matches: [] };
  const hrefs = [...pages, ...players, ...matches].map((o) => o.href);
  const active = activeHref && hrefs.includes(activeHref) ? activeHref : hrefs[0];
  const optionId = (href: string) => `${id}-${hrefs.indexOf(href)}`;
  const nothing = !hrefs.length && !loading && !error;

  function onKeyDown(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing || !active) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      const next = hrefs[(hrefs.indexOf(active) + step + hrefs.length) % hrefs.length];
      setActiveHref(next);
      document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      // O clique no próprio link: mesma navegação e mesma barra de carregamento.
      document.getElementById(optionId(active))?.click();
    }
  }

  const option = (href: string) => ({
    id: optionId(href),
    href,
    active: href === active,
    onActive: () => setActiveHref(href),
    onOpen: () => dialog.current?.close(),
  });

  return (
    <dialog
      ref={dialog}
      aria-label="Busca rápida"
      onClose={() => setOpen(false)}
      onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
      className="busca-tela m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-zinc-950 p-0 text-zinc-100 backdrop:bg-black/70 md:m-auto md:h-[min(36rem,80dvh)] md:w-[min(92vw,40rem)] md:rounded-cartao md:border md:border-zinc-700 md:shadow-2xl"
    >
      <div className="flex h-full flex-col pt-[env(safe-area-inset-top)]">
        <div className="flex items-center gap-1 border-b border-zinc-700 py-2 pr-2 pl-4">
          <Icon name="busca" className="size-5 text-zinc-400" />
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-label="Buscar jogador, partida ou página"
            aria-expanded={hrefs.length > 0}
            aria-controls={`${id}-lista`}
            aria-autocomplete="list"
            aria-activedescendant={active ? optionId(active) : undefined}
            placeholder="Jogador, partida ou página"
            value={text}
            maxLength={MAX_QUERY}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="go"
            onChange={(e) => {
              setText(e.target.value);
              setActiveHref(null);
            }}
            onKeyDown={onKeyDown}
            className="min-h-12 min-w-0 flex-1 bg-transparent px-2 text-base text-zinc-100 outline-none placeholder:text-zinc-400"
          />
          {text && (
            <Button
              type="button"
              variant="leve"
              onClick={() => {
                setText("");
                input.current?.focus();
              }}
            >
              Limpar
            </Button>
          )}
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label="Fechar a busca"
            className="flex size-11 shrink-0 items-center justify-center rounded-controle text-zinc-300 hover:bg-superficie-alta hover:text-zinc-100"
          >
            <Icon name="x" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div id={`${id}-lista`} role="listbox" aria-label="Resultados">
            <Group title={query ? "Páginas" : "Ir para"} show={pages.length > 0}>
              {pages.map((p) => (
                <Option key={p.href} {...option(p.href)}>
                  <PageRow page={p} query={query} />
                </Option>
              ))}
            </Group>
            <Group title="Jogadores" show={players.length > 0}>
              {players.map((p) => (
                <Option key={p.href} {...option(p.href)}>
                  <PlayerRow player={p} query={query} />
                </Option>
              ))}
            </Group>
            <Group title="Partidas" show={matches.length > 0}>
              {matches.map((m) => (
                <Option key={m.href} {...option(m.href)}>
                  <MatchRow match={m} query={query} />
                </Option>
              ))}
            </Group>
          </div>

          {loading && (
            <div className="flex flex-col gap-2 p-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          )}
          {error && (
            <div role="alert" className="flex flex-col items-center gap-3 px-4 py-8 text-center text-sm text-zinc-300">
              <p>{error}</p>
              <Button
                type="button"
                variant="secundario"
                onClick={() => {
                  setFound((all) => new Map([...all].filter(([q]) => q !== query)));
                  input.current?.focus();
                }}
              >
                Tentar de novo
              </Button>
            </div>
          )}
          {nothing && (
            <div className="px-4 py-10 text-center text-sm text-zinc-300">
              {remote ? (
                <>
                  <p className="text-base text-zinc-100 wrap-anywhere">Nada encontrado para “{query}”.</p>
                  <p className="mt-1">Tente um nick, um mapa ou uma data, como 21/12.</p>
                </>
              ) : (
                <p>Digite mais uma letra para buscar jogadores e partidas.</p>
              )}
            </div>
          )}
          {/* Sempre na página, para o leitor de tela anunciar quando muda. */}
          <p role="status" className="sr-only">
            {loading ? "Buscando…" : !open || !query ? "" : nothing ? "Nenhum resultado" : hrefs.length === 1 ? "1 resultado" : `${hrefs.length} resultados`}
          </p>
        </div>

        <p aria-hidden className="hidden gap-4 border-t border-zinc-700 px-4 py-2 text-meta text-zinc-400 md:flex">
          <span>↑ ↓ para escolher</span>
          <span>Enter para abrir</span>
          <span>Esc para fechar</span>
        </p>
      </div>
    </dialog>
  );
}

function Group({ title, show, children }: { title: string; show: boolean; children: ReactNode }) {
  const id = useId();
  if (!show) return null;
  return (
    <div role="group" aria-labelledby={id} className="pb-2">
      <p id={id} className="px-3 pt-2 pb-1 text-meta text-zinc-400">
        {title}
      </p>
      {children}
    </div>
  );
}

function Option({
  id,
  href,
  active,
  onActive,
  onOpen,
  children,
}: {
  id: string;
  href: string;
  active: boolean;
  onActive: () => void;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <Link
      id={id}
      href={href}
      role="option"
      aria-selected={active}
      tabIndex={-1}
      // Sem isto, cada resultado na tela já carregaria a página inteira dele.
      prefetch={false}
      onPointerMove={active ? undefined : onActive}
      onClick={(e: MouseEvent) => {
        if (!(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) onOpen();
      }}
      className={`flex min-h-14 items-center gap-3 rounded-controle px-3 py-2 ${active ? "bg-amber-500/15" : ""}`}
    >
      {children}
    </Link>
  );
}

/** Texto com o trecho buscado em dourado. */
function Marked({ text, query }: { text: string; query: string }) {
  return highlight(text, query).map((p, i) =>
    p.hit ? (
      <mark key={i} className="bg-transparent text-amber-300 underline decoration-amber-500 underline-offset-4">
        {p.text}
      </mark>
    ) : (
      p.text
    ),
  );
}

const NAME = "block truncate font-medium text-zinc-100";
const DETAIL = "block truncate text-sm text-zinc-300";

function PageRow({ page, query }: { page: SearchPage; query: string }) {
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className={NAME}>
          <Marked text={page.label} query={query} />
        </span>
        <span className={DETAIL}>{page.hint}</span>
      </span>
      <Icon name="seta" className="size-4 text-zinc-400" />
    </>
  );
}

function PlayerRow({ player: p, query }: { player: PlayerHit; query: string }) {
  const games = p.played
    ? `${p.played} ${p.played === 1 ? "partida" : "partidas"}, ${Math.round((p.wins / p.played) * 100)}% de vitórias`
    : "Ainda sem partidas";
  return (
    <>
      <PlayerAvatar nickname={p.nickname} url={p.avatarUrl} className="size-10 bg-superficie-alta text-base text-cream" />
      <span className="min-w-0 flex-1">
        <span className={NAME}>
          <Marked text={p.nickname} query={query} />
        </span>
        <span className={DETAIL}>{[p.csRoles, games].filter(Boolean).join(" · ")}</span>
      </span>
    </>
  );
}

function MatchRow({ match: m, query }: { match: MatchHit; query: string }) {
  const img = m.mapSlug ? mapImage(m.mapSlug) : null;
  return (
    <>
      <span aria-hidden className="size-10 shrink-0 overflow-hidden rounded-controle bg-superficie-alta">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {img && <img src={img} alt="" loading="lazy" decoding="async" className="size-full object-cover" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-zinc-100 wrap-anywhere">
          Time <Marked text={m.teams[0]} query={query} /> <span className="text-sm text-zinc-300">vs</span> Time{" "}
          <Marked text={m.teams[1]} query={query} />
        </span>
        <span className="flex flex-wrap items-center gap-x-2 text-sm text-zinc-300">
          <span>
            <Marked text={m.maps.join(", ") || "Sem mapa"} query={query} /> · {formatLabel[m.format]} ·{" "}
            <Marked text={dateBR.format(new Date(m.finishedAt))} query={query} />
          </span>
          {m.practice && <PracticeTag />}
        </span>
        {m.players.length > 0 && (
          <span className="block text-sm text-zinc-300">
            Com <Marked text={m.players.join(", ")} query={query} />
          </span>
        )}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {m.won !== null && <ResultMark won={m.won} />}
        <Score first={m.score[0]} second={m.score[1]} won={m.won} firstWon={m.firstWon} />
      </span>
    </>
  );
}
