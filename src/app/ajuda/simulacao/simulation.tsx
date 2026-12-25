"use client";

import Link from "next/link";
import { LobbySteps } from "@/app/lobbies/[id]/steps";
import { SlotsBar, StatusPill } from "@/components/lobby-card";
import { Alert, Badge, Button } from "@/components/ui";
import { ResultMark, Score } from "@/components/data";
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
    <li key={nick} className={`truncate py-2 text-base font-medium ${nick === nickname ? "text-amber-300" : "text-zinc-100"}`}>
      {nick}
    </li>
  );

  return (
    <div className="flex flex-col gap-6">
      <Alert kind="info">
        <p>
          <strong className="font-semibold">Simulação.</strong> Nada aqui é de verdade nem fica salvo.
        </p>
        {!running && (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button type="button" onClick={() => startTour("partida")}>
              Começar o treino
            </Button>
            <Link href="/lobbies" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-amber-300">
              Ver lobbies de verdade
            </Link>
          </div>
        )}
      </Alert>

      <section data-tour="sim-topo" className="painel p-4 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              {status !== "finished" && <StatusPill status={status} />}
              <Badge>MD1</Badge>
            </div>
            <h1 className="mt-2 text-3xl font-bold">Hoje, 21:00</h1>
          </div>
          <span className="font-display text-4xl leading-none font-bold tabular-nums text-zinc-100">
            {inside ? 10 : 9}
            <span className="text-xl text-zinc-400">/10</span>
          </span>
        </div>
        <div className="mt-4">
          <SlotsBar filled={inside ? 10 : 9} max={10} />
        </div>
        <LobbySteps status={status} />
      </section>

      {stage === "aberto" && (
        <Button type="button" size="lg" data-tour="sim-entrar" className="self-start">
          Entrar no lobby
        </Button>
      )}

      {stage === "lotado" && (
        <section className="painel-destaque p-4 sm:p-6">
          <h2 className="section-title mb-4 text-xl">Check-in de presença</h2>
          <Button type="button" variant="confirmar" size="lg" data-tour="sim-checkin" className="w-full sm:w-auto">
            Estou pronto
          </Button>
        </section>
      )}

      {!teams && (
        <section data-tour="sim-lista" className="flex flex-col gap-3">
          <h2 className="section-title text-xl">Jogadores</h2>
          <ul className="painel grid grid-cols-2 gap-x-6 px-4 py-2">{[...(inside ? [nickname] : []), ...TIME_A, ...TIME_B].map(player)}</ul>
        </section>
      )}

      {stage === "fim" && (
        <section data-tour="sim-placar" className="painel flex flex-col items-center gap-3 p-6 text-center">
          <p className="flex items-center gap-2 text-base font-medium text-vitoria">
            <ResultMark won /> Vitória
          </p>
          <Score first={13} second={9} won className="text-heroi" />
          <p className="text-sm text-zinc-300">{FINAL}, seu RP subiu</p>
        </section>
      )}

      {stage === "conectado" && (
        <section data-tour="sim-ready" className="painel p-4 sm:p-6">
          <p className="text-sm text-zinc-300">Chat do CS2</p>
          <p className="mt-2 rounded-controle border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-zinc-100">
            <span className="text-amber-300">{nickname}:</span> .ready
          </p>
        </section>
      )}

      {stage === "mapa" && (
        <>
          <section
            data-tour="sim-mapa"
            style={mapArtStyle(FINAL)}
            className="relative flex min-h-32 flex-col justify-end overflow-hidden rounded-cartao border border-amber-700 p-4"
          >
            <span aria-hidden className="absolute inset-0 bg-linear-to-t from-zinc-950 via-zinc-950/65 to-zinc-950/10" />
            <span className="relative text-sm text-zinc-100">Mapa da partida</span>
            <strong className="relative font-display text-3xl leading-tight font-bold text-zinc-100 uppercase">{FINAL}</strong>
          </section>
          <Button type="button" size="lg" data-tour="sim-conectar" className="self-start">
            Partida liberada
          </Button>
        </>
      )}

      {stage === "veto" && (
        <section className="flex flex-col gap-3">
          <h2 className="section-title text-xl">Veto de mapas</h2>
          <p className="painel-destaque p-4 font-display text-xl leading-tight font-bold text-zinc-100">Vez do Time {nickname}: banir um mapa</p>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {MAPAS.map((m) => {
              const tile =
                "relative flex min-h-28 w-full flex-col justify-end overflow-hidden rounded-cartao border border-zinc-700 p-3 text-left";
              const body = (
                <>
                  <span aria-hidden className="absolute inset-0 bg-linear-to-t from-zinc-950 via-zinc-950/55 to-zinc-950/10" />
                  <span className="relative font-display text-xl leading-tight font-bold text-zinc-100 uppercase">{m}</span>
                  <span aria-hidden className="relative min-h-5 text-sm font-semibold text-amber-300">
                    Banir
                  </span>
                </>
              );
              return (
                <li key={m}>
                  {m === BAN ? (
                    <button type="button" data-tour="sim-ban" aria-label={`Banir ${m}`} style={mapArtStyle(m)} className={`${tile} hover:border-amber-500`}>
                      {body}
                    </button>
                  ) : (
                    <div style={mapArtStyle(m)} className={tile}>
                      {body}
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
          <h2 className="section-title text-xl">Times</h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="painel border-amber-700 px-4 py-3">
              <h3 className="mb-1 truncate font-display text-lg font-bold text-amber-300 uppercase">Time {nickname}</h3>
              <ul className="divide-y divide-zinc-800">{[nickname, ...TIME_A].map(player)}</ul>
            </div>
            <div className="painel px-4 py-3">
              <h3 className="mb-1 truncate font-display text-lg font-bold text-zinc-100 uppercase">Time {TIME_B[0]}</h3>
              <ul className="divide-y divide-zinc-800">{TIME_B.map(player)}</ul>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
