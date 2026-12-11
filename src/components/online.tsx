"use client";

/**
 * Quem está online agora (Supabase Realtime Presence).
 *
 * Cada aba logada entra no canal "online" e anuncia só o id do jogador (um
 * UUID, sem nick). Os nicks vêm do servidor, que só responde a quem está
 * logado. Um único canal por aba, compartilhado por todos os componentes.
 */
import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const VAZIO: ReadonlySet<string> = new Set();
let atual: ReadonlySet<string> = VAZIO;
const ouvintes = new Set<() => void>();
let canal: RealtimeChannel | null = null;
let usos = 0;

function publica(ids: ReadonlySet<string>) {
  atual = ids;
  ouvintes.forEach((f) => f());
}

function entra(meId: string) {
  usos++;
  if (canal) return;
  const supabase = createSupabaseBrowserClient();
  const ch = supabase.channel("online", { config: { presence: { key: meId } } });
  ch.on("presence", { event: "sync" }, () => {
    publica(new Set(Object.keys(ch.presenceState())));
  }).subscribe((status) => {
    if (status === "SUBSCRIBED") void ch.track({});
  });
  canal = ch;
}

function sai() {
  usos--;
  if (usos > 0 || !canal) return;
  const ch = canal;
  canal = null;
  publica(VAZIO);
  void createSupabaseBrowserClient().removeChannel(ch);
}

function assina(f: () => void) {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
}

/** Ids de quem está online (vazio até conectar). */
export function useOnline(): ReadonlySet<string> {
  return useSyncExternalStore(assina, () => atual, () => VAZIO);
}

/** Entra no canal e mostra "● N online" no cabeçalho. */
export function OnlineBadge({ meId }: { meId: string }) {
  useEffect(() => {
    entra(meId);
    return sai;
  }, [meId]);
  const online = useOnline();
  if (online.size === 0) return null;
  return (
    <Link
      href="/online"
      className="flex items-center gap-1.5 text-zinc-400 hover:text-white"
      title="Quem está no site agora"
    >
      <span className="size-2 rounded-full bg-emerald-400" aria-hidden />
      <span className="tabular-nums">{online.size}</span>
      <span className="sr-only sm:not-sr-only">online</span>
    </Link>
  );
}

/** Lista de quem está online, com os nicks vindos do servidor. */
export function OnlineList({
  nicks,
}: {
  nicks: { id: string; nickname: string }[];
}) {
  const online = useOnline();
  const lista = nicks.filter((n) => online.has(n.id));
  if (online.size === 0)
    return <p className="text-sm text-zinc-500">Conectando…</p>;
  return (
    <ul className="flex flex-col gap-1.5">
      {lista.map((n) => (
        <li
          key={n.id}
          className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-sm"
        >
          <span className="size-2 rounded-full bg-emerald-400" aria-hidden />
          {n.nickname}
        </li>
      ))}
    </ul>
  );
}
