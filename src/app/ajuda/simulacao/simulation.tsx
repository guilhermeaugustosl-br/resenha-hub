"use client";

import Link from "next/link";
import { LobbySteps } from "@/app/lobbies/[id]/steps";
import { SlotsBar, StatusPill } from "@/components/lobby-card";
import { mapArtStyle } from "@/components/map-art";
import type { LobbyStatus } from "@/lib/lobby";
import { startTour, useTour } from "@/lib/tour-store";
import { tourById, type SimStage } from "@/lib/tours";

const TIME_A = ["Fumaça", "Pixel", "Bangalô", "Ecozeiro"];
const TIME_B = ["Rushador", "Camperson", "Molotov", "Varanda", "Clutchinho"];
const MAPAS = ["Ancient", "Anubis", "Dust2", "Inferno", "Mirage", "Nuke", "Overpass"];
const BAN = "Nuke";
const FINAL = "Mirage";

const STATUS: Record<SimStage, LobbyStatus> = {
  aberto: "open",
  lotado: "full",
  pronto: "balancing",
  veto: "veto",
  mapa: "live",
  conectado: "live",
  fim: "finished",
};

/**
 * A tela é função do passo do tour: "Anterior" volta o mix também. Os botões
 * não fazem nada sozinhos; quem avança é o tour, ao ver o toque neles.
 */
export function Simulation({ nickname }: { nickname: string }) {
  const { active } = useTour();
  const running = active?.id === "partida";
  const stage: SimStage = (running && tourById("partida")?.steps[active.step]?.stage) || "aberto";
  const status = STATUS[stage];
  const inside = stage !== "aberto";
  const teams = stage !== "aberto" && stage !== "lotado";

  const player = (nick: string) => (
    <li key={nick} className={`rounded-md bg-zinc-900 px-3 py-1.5 ${nick === nickname ? "font-semibold text-amber-400" : ""}`}>
      {nick}
    </li>
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-700/60 bg-sky-500/10 px-4 py-3 text-sm text-sky-100">
        <p>
          <strong>Simulação.</strong> Nada aqui é de verdade nem fica salvo.
        </p>
        {!running && (
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/lobbies" className="underline">
              Ver lobbies de verdade
            </Link>
            <button
              type="button"
              onClick={() => startTour("partida")}
              className="btn min-h-11 rounded-md bg-amber-500 px-4 text-zinc-950 hover:bg-amber-400"
            >
              Começar o treino
            </button>
          </div>
        )}
      </div>

      <section data-tour="sim-topo" className="surface p-4 sm:p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              {status !== "finished" && <StatusPill status={status} />}
              <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-display text-xs font-bold tracking-wider text-zinc-200">MD1</span>
            </div>
            <h1 className="mt-1 text-3xl font-bold">Hoje, 21:00</h1>
          </div>
          <span className="font-display text-4xl leading-none font-bold tabular-nums text-cream">
            {inside ? 10 : 9}
            <span className="text-xl text-zinc-500">/10</span>
          </span>
        </div>
        <div className="mt-4">
          <SlotsBar filled={inside ? 10 : 9} max={10} />
        </div>
        <LobbySteps status={status} />
      </section>

      {stage === "aberto" && (
        <button
          type="button"
          data-tour="sim-entrar"
          className="btn btn-glow self-start rounded-md bg-amber-500 px-4 py-2 text-zinc-950 hover:bg-amber-400"
        >
          Entrar no lobby
        </button>
      )}

      {stage === "lotado" && (
        <section className="rounded-xl border border-amber-700/60 bg-amber-500/5 p-4">
          <h2 className="section-title mb-3 text-lg">Check-in de presença</h2>
          <button
            type="button"
            data-tour="sim-checkin"
            className="w-full rounded-md bg-emerald-500 px-4 py-3 text-lg font-bold text-zinc-950 hover:bg-emerald-400 sm:w-auto"
          >
            Estou pronto
          </button>
        </section>
      )}

      {!teams && (
        <section data-tour="sim-lista" className="flex flex-col gap-3">
          <h2 className="section-title text-lg">Jogadores</h2>
          <ul className="grid grid-cols-2 gap-1.5">{[...(inside ? [nickname] : []), ...TIME_A, ...TIME_B].map(player)}</ul>
        </section>
      )}

      {stage === "fim" && (
        <section data-tour="sim-placar" className="surface p-5 text-center">
          <p className="eyebrow text-emerald-400">Vitória</p>
          <p className="font-display text-5xl font-bold tabular-nums text-cream">13 : 9</p>
          <p className="mt-1 text-sm text-zinc-300">{FINAL} · seu RP subiu</p>
        </section>
      )}

      {stage === "conectado" && (
        <section data-tour="sim-ready" className="surface p-5">
          <p className="eyebrow text-zinc-400">Chat do CS2</p>
          <p className="mt-2 rounded-md bg-zinc-950 px-3 py-2 font-mono">
            <span className="text-amber-400">{nickname}:</span> .ready
          </p>
        </section>
      )}

      {stage === "mapa" && (
        <>
          <section
            data-tour="sim-mapa"
            style={mapArtStyle(FINAL)}
            className="flex min-h-28 flex-col justify-end rounded-xl border border-emerald-600/70 p-4 shadow-[inset_0_-50px_40px_-10px_rgb(0_0_0/0.7)]"
          >
            <span className="text-sm text-zinc-200">Mapa da partida</span>
            <strong className="font-display text-3xl leading-none font-bold uppercase text-cream">{FINAL}</strong>
          </section>
          <button
            type="button"
            data-tour="sim-conectar"
            className="self-start rounded-xl bg-emerald-500 px-6 py-3 font-display text-2xl font-bold tracking-wide text-zinc-950 uppercase hover:bg-emerald-400"
          >
            Partida liberada
          </button>
        </>
      )}

      {stage === "veto" && (
        <section className="flex flex-col gap-3">
          <h2 className="section-title text-lg">Veto de mapas</h2>
          <p className="font-display text-lg font-bold">Vez do Time {nickname}: banir um mapa</p>
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {MAPAS.map((m) => {
              const tile =
                "flex min-h-24 w-full items-end rounded-xl border border-zinc-700 p-3 text-left font-display text-xl leading-none font-bold uppercase text-cream shadow-[inset_0_-40px_40px_-10px_rgb(0_0_0/0.6)]";
              return (
                <li key={m}>
                  {m === BAN ? (
                    <button type="button" data-tour="sim-ban" aria-label={`Banir ${m}`} style={mapArtStyle(m)} className={tile}>
                      {m}
                    </button>
                  ) : (
                    <div style={mapArtStyle(m)} className={tile}>
                      {m}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {teams && (
        <section data-tour="sim-times" className="flex flex-col gap-3">
          <h2 className="section-title text-lg">Times</h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-sky-700/80 bg-sky-500/10 p-3">
              <h3 className="mb-2 truncate font-display text-lg font-bold uppercase text-cream">Time {nickname}</h3>
              <ul className="flex flex-col gap-1.5">{[nickname, ...TIME_A].map(player)}</ul>
            </div>
            <div className="rounded-xl border border-amber-700/80 bg-amber-500/10 p-3">
              <h3 className="mb-2 truncate font-display text-lg font-bold uppercase text-cream">Time {TIME_B[0]}</h3>
              <ul className="flex flex-col gap-1.5">{TIME_B.map(player)}</ul>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
