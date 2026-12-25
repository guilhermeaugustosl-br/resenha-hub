"use client";

/**
 * Sininho de avisos no cabeçalho.
 *
 * - O número de não lidos vem do servidor e é atualizado pelo Supabase
 *   Realtime: o canal escuta só INSERT em notifications com player_id do
 *   próprio jogador, e o RLS garante que ninguém recebe aviso de outro.
 * - Abrir o sininho busca os últimos 20 e marca todos como lidos.
 * - Opcional: aviso do navegador (Notification API + service worker
 *   /sw.js), sem serviço pago. Só aparece com o site aberto em alguma aba
 *   (mesmo minimizada); com o site fechado não chega nada.
 */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchNotifications,
  markNotificationsRead,
  type BellItem,
} from "@/app/actions/notifications";
import { Button } from "@/components/ui";
import { MoreLink } from "@/components/data";
import { kindIcon, timeAgo, type NotificationKind } from "@/lib/notifications";

const PREF_KEY = "resenha:avisos-navegador";

type Inserted = { id: number; title: string; body: string | null; href: string | null; kind: string };

function browserSupport(): boolean {
  return typeof window !== "undefined" && "Notification" in window && "serviceWorker" in navigator;
}

function browserState(): "unsupported" | "off" | "on" | "blocked" {
  if (!browserSupport()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission === "granted" && localStorage.getItem(PREF_KEY) === "1") return "on";
  return "off";
}

async function showBrowserNotice(n: Inserted) {
  if (!browserSupport() || Notification.permission !== "granted") return;
  if (localStorage.getItem(PREF_KEY) !== "1") return;
  if (document.visibilityState === "visible") return; // na tela, o sininho já mostra
  const reg = await navigator.serviceWorker.getRegistration("/");
  const options: NotificationOptions = {
    body: n.body ?? undefined,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: `aviso-${n.id}`,
    data: { href: n.href ?? "/" },
  };
  if (reg) await reg.showNotification(n.title, options);
  else new Notification(n.title, options);
}

export function NotificationBell({ meId, initialUnread }: { meId: string; initialUnread: number }) {
  const [unread, setUnread] = useState(initialUnread);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<BellItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [toast, setToast] = useState<Inserted | null>(null);
  const [browser, setBrowser] = useState<"unsupported" | "off" | "on" | "blocked">("unsupported");
  const box = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const load = useCallback(async () => {
    setFailed(false);
    const r = await fetchNotifications().catch(() => null); // sem internet
    if (!r) {
      setFailed(true);
      return;
    }
    setItems(r.items);
    setUnread(r.unread);
    return r;
  }, []);

  // Avisos do navegador já ligados: garante o service worker registrado.
  useEffect(() => {
    if (browserState() === "on") void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  }, []);

  // Realtime + recarga ao voltar para a aba (no celular a conexão cai).
  useEffect(() => {
    let stop = () => {};
    let cancelled = false;
    let toastTimer: ReturnType<typeof setTimeout> | undefined;
    const resync = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", resync);
    window.addEventListener("online", resync);

    import("@/lib/supabase/realtime")
      .then(({ realtimeClient }) => realtimeClient())
      .then((supabase) => {
        if (cancelled || !supabase) return;
        const channel = supabase
          .channel(`avisos-${meId}`)
          .on(
            "postgres_changes",
            { event: "INSERT", schema: "public", table: "notifications", filter: `player_id=eq.${meId}` },
            (payload) => {
              const n = payload.new as Inserted;
              setUnread((u) => u + 1);
              if (openRef.current) void load();
              else {
                setToast(n);
                clearTimeout(toastTimer);
                toastTimer = setTimeout(() => setToast(null), 6000);
              }
              void showBrowserNotice(n);
            },
          )
          .subscribe();
        stop = () => {
          void supabase.removeChannel(channel);
        };
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      clearTimeout(toastTimer);
      document.removeEventListener("visibilitychange", resync);
      window.removeEventListener("online", resync);
      stop();
    };
  }, [meId, load]);

  // Fecha ao clicar fora ou com Esc.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function toggle() {
    const next = !open;
    setOpen(next);
    setToast(null);
    if (!next) return;
    setBrowser(browserState());
    const r = await load();
    if (r && r.unread > 0) {
      setUnread(0);
      await markNotificationsRead().catch(() => {});
    }
  }

  async function enableBrowser() {
    if (!browserSupport()) return;
    const perm = await Notification.requestPermission();
    if (perm === "granted") {
      localStorage.setItem(PREF_KEY, "1");
      await navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
      setBrowser("on");
    } else setBrowser(perm === "denied" ? "blocked" : "off");
  }

  function disableBrowser() {
    localStorage.removeItem(PREF_KEY);
    setBrowser("off");
  }

  const label = unread > 0 ? `Avisos, ${unread} não lido${unread > 1 ? "s" : ""}` : "Avisos";

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="relative flex size-9 items-center justify-center rounded-full text-zinc-300 after:absolute after:-inset-1 hover:bg-zinc-800 hover:text-zinc-100"
      >
        <svg key={toast?.id} aria-hidden viewBox="0 0 24 24" className={`size-5 ${toast ? "sino" : ""}`} fill="none" stroke="currentColor" strokeWidth={2}>
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" strokeLinecap="round" />
        </svg>
        {unread > 0 && (
          <span key={unread} className="chega absolute -top-0.5 -right-0.5 min-w-[1.1rem] rounded-full bg-amber-500 px-1 text-center text-meta font-bold leading-[1.1rem] text-zinc-950 tabular-nums">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {toast && !open && (
        <button
          type="button"
          onClick={toggle}
          role="status"
          key={toast.id}
          className="cai-do-sino absolute right-0 top-11 z-30 w-72 rounded-cartao border border-amber-700 bg-zinc-900 p-4 text-left text-sm shadow-xl"
        >
          <span className="font-medium text-zinc-100">
            {kindIcon[toast.kind as NotificationKind] ?? "🔔"} {toast.title}
          </span>
          {toast.body && <span className="mt-1 block text-zinc-300">{toast.body}</span>}
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-label="Avisos"
          className="rh-pop fixed inset-x-2 top-14 z-30 max-h-[75vh] overflow-y-auto rounded-cartao border border-zinc-700 bg-zinc-950 shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-zinc-700 py-1 pr-2 pl-4">
            <span className="font-display text-lg font-bold text-zinc-100 uppercase">Avisos</span>
            <MoreLink href="/avisos" onClick={() => setOpen(false)} className="px-2">
              Ver todos
            </MoreLink>
          </div>
          {items === null && failed ? (
            <div role="alert" className="flex flex-col items-center gap-3 px-4 py-6 text-center text-sm text-zinc-300">
              Não deu para carregar os avisos. Confira a internet.
              <Button type="button" variant="secundario" onClick={() => void load()}>
                Tentar de novo
              </Button>
            </div>
          ) : items === null ? (
            <p className="px-4 py-6 text-center text-sm text-zinc-300">Carregando…</p>
          ) : items.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-zinc-300">
              Nada por aqui ainda. Avisamos quando abrir lobby, chegar sua vez no check-in, a partida for
              liberada e mais.
            </p>
          ) : (
            <ul className="divide-y divide-zinc-800">
              {items.map((n) => (
                <NotificationRow key={n.id} n={n} onClick={() => setOpen(false)} />
              ))}
            </ul>
          )}
          <div className="border-t border-zinc-700 px-4 py-2 text-sm text-zinc-300">
            {browser === "off" && (
              <button type="button" onClick={enableBrowser} className="min-h-11 text-left font-medium text-amber-300 hover:text-amber-200">
                Receber avisos do navegador com o site minimizado
              </button>
            )}
            {browser === "on" && (
              <span>
                Avisos do navegador ligados.{" "}
                <button type="button" onClick={disableBrowser} className="min-h-11 px-1 text-zinc-100 underline underline-offset-4 hover:text-amber-300">
                  Desligar
                </button>
              </span>
            )}
            {browser === "blocked" && <span>O navegador bloqueou avisos deste site. Libere nas configurações dele.</span>}
            {browser === "unsupported" && <span>Este navegador não mostra avisos fora do site.</span>}
          </div>
        </div>
      )}
    </div>
  );
}

export function NotificationRow({ n, onClick }: { n: BellItem; onClick?: () => void }) {
  const content = (
    <>
      <span aria-hidden className="text-lg leading-6">
        {kindIcon[n.kind as NotificationKind] ?? "🔔"}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-sm ${n.read ? "text-zinc-300" : "font-semibold text-zinc-100"}`}>{n.title}</span>
        {n.body && <span className="block text-sm text-zinc-300">{n.body}</span>}
        <span className="mt-0.5 block text-meta text-zinc-400">{timeAgo(new Date(n.createdAt))}</span>
      </span>
      {!n.read && <span aria-label="não lido" className="mt-2 size-2 shrink-0 rounded-full bg-amber-500" />}
    </>
  );
  const cls = "flex gap-3 px-4 py-3 hover:bg-zinc-900";
  return (
    <li>
      {n.href ? (
        <Link href={n.href} onClick={onClick} className={cls}>
          {content}
        </Link>
      ) : (
        <div className={cls}>{content}</div>
      )}
    </li>
  );
}
