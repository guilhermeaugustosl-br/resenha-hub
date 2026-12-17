"use client";

import { useMemo, useState } from "react";
import {
  linkWhatsApp,
  MAX_JOGADORES,
  podeSortear,
  sortear,
  textoWhatsApp,
  type Pessoa,
  type Sorteio,
} from "@/lib/montar-times";
import { useOnline } from "@/components/online";
import { RoleComposition, RoleTags } from "@/components/cs-roles";
import { PlayerHoverCard } from "@/components/player-hover-card";
import type { PlayerCardData } from "@/lib/player-card";

const NO_ROLES = { main: null, alt: null };

type Item = Pessoa & { patente: string };

export function MontarTimes({
  pessoas,
  meId,
  cards = {},
}: {
  pessoas: Item[];
  meId: string;
  /** Card de stats e funções por jogador (já carregado pela página). */
  cards?: Record<string, PlayerCardData>;
}) {
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [busca, setBusca] = useState("");
  const [sorteio, setSorteio] = useState<Sorteio | null>(null);
  const [copiado, setCopiado] = useState(false);
  const online = useOnline();

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return pessoas
      .filter((p) => !q || p.nickname.toLowerCase().includes(q))
      .sort(
        (a, b) =>
          Number(online.has(b.id)) - Number(online.has(a.id)) ||
          a.nickname.localeCompare(b.nickname),
      );
  }, [pessoas, busca, online]);

  const byId = useMemo(() => new Map(pessoas.map((p) => [p.id, p])), [pessoas]);
  const n = marcados.size;

  function alterna(id: string) {
    setSorteio(null);
    setMarcados((s) => {
      const novo = new Set(s);
      if (novo.has(id)) novo.delete(id);
      else if (novo.size < MAX_JOGADORES) novo.add(id);
      return novo;
    });
  }

  function sorteia() {
    setCopiado(false);
    setSorteio(sortear([...marcados].map((id) => byId.get(id)!)));
  }

  const texto = sorteio ? textoWhatsApp(sorteio) : "";

  async function copia() {
    await navigator.clipboard.writeText(texto);
    setCopiado(true);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar jogador"
          aria-label="Buscar jogador"
          className="min-w-0 flex-1 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100 outline-none focus:border-amber-500"
        />
        <span className="text-sm tabular-nums text-zinc-400">
          {n}/{MAX_JOGADORES} marcados
        </span>
        {n > 0 && (
          <button
            type="button"
            onClick={() => {
              setMarcados(new Set());
              setSorteio(null);
            }}
            className="text-sm text-zinc-500 hover:text-white"
          >
            Limpar
          </button>
        )}
      </div>

      <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {lista.map((p) => {
          const on = marcados.has(p.id);
          const cheio = !on && n >= MAX_JOGADORES;
          return (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => alterna(p.id)}
                disabled={cheio}
                aria-pressed={on}
                className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-sm disabled:opacity-40 ${
                  on
                    ? "border-amber-500 bg-amber-500/10"
                    : "border-zinc-800 bg-zinc-900/60 hover:border-zinc-600"
                }`}
              >
                <span
                  className={`size-2 shrink-0 rounded-full ${online.has(p.id) ? "bg-emerald-400" : "bg-zinc-700"}`}
                  title={online.has(p.id) ? "Online agora" : undefined}
                />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate ${p.id === meId ? "font-semibold" : ""}`}>{p.nickname}</span>
                  <RoleTags roles={cards[p.id]?.roles ?? NO_ROLES} />
                </span>
                <span className="text-xs text-zinc-500">{p.patente}</span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-3 flex flex-wrap items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/95 p-3">
        <button
          type="button"
          onClick={sorteia}
          disabled={!podeSortear(n)}
          className="rounded-md bg-amber-500 px-4 py-2 btn btn-glow text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
        >
          {sorteio ? "Sortear de novo" : "Sortear times"}
        </button>
        {!podeSortear(n) && (
          <span className="text-sm text-zinc-500">Marque 4, 6, 8 ou 10 jogadores.</span>
        )}
      </div>

      {sorteio && (
        <section className="flex flex-col gap-3" aria-live="polite">
          <div className="grid gap-3 sm:grid-cols-2">
            {(["A", "B"] as const).map((lado) => {
              const time = lado === "A" ? sorteio.a : sorteio.b;
              const chance = lado === "A" ? sorteio.winA : 1 - sorteio.winA;
              return (
                <div
                  key={lado}
                  className={`rounded-xl border bg-zinc-900/60 p-4 ${lado === "A" ? "border-sky-700" : "border-amber-700"}`}
                >
                  <div className="mb-2 flex items-baseline justify-between">
                    <h2 className="text-lg font-bold">Time {lado}</h2>
                    <span className="text-sm text-zinc-400">chance {Math.round(chance * 100)}%</span>
                  </div>
                  <RoleComposition players={time.map((p) => cards[p.id]?.roles ?? NO_ROLES)} className="mb-2" />
                  <ul className="flex flex-col gap-1 text-sm">
                    {time.map((p) => (
                      <li key={p.id}>
                        <PlayerHoverCard card={cards[p.id]}>
                          <span className="flex justify-between gap-2">
                            <span className="truncate">{p.nickname}</span>
                            <span className="text-xs text-zinc-500">{byId.get(p.id)?.patente}</span>
                          </span>
                          <RoleTags roles={cards[p.id]?.roles ?? NO_ROLES} />
                        </PlayerHoverCard>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={copia}
              className="rounded-md border border-zinc-700 px-4 py-2 text-sm btn hover:border-zinc-500"
            >
              {copiado ? "Copiado!" : "Copiar times"}
            </button>
            <a
              href={linkWhatsApp(texto)}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-md border border-emerald-700 px-4 py-2 text-sm font-semibold text-emerald-300 hover:border-emerald-500"
            >
              Mandar no WhatsApp
            </a>
          </div>
        </section>
      )}
    </div>
  );
}
