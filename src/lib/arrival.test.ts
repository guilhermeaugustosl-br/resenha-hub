import { describe, expect, it } from "vitest";
import { ARRIVAL, arrivalPlan, type ArrivalPlayer, warmupNoticeMinutes } from "./arrival";
import type { Presence } from "./server-state";

const t0 = new Date("2026-12-23T22:00:00Z");
const at = (ms: number) => new Date(t0.getTime() + ms);
const players: ArrivalPlayer[] = [
  { playerId: "a1", team: "A", since: t0 },
  { playerId: "a2", team: "A", since: t0 },
  { playerId: "b1", team: "B", since: t0 },
  // entrou por complete 8 min depois da liberação
  { playerId: "b2", team: "B", since: at(8 * 60_000) },
];
const on = (connects = 1): Presence => ({ state: "connected", since: t0.toISOString(), connects, missing: 0 });
const presence: Record<string, Presence> = { a1: on(), b1: on() };
const plan = (ms: number, extra: Partial<Parameters<typeof arrivalPlan>[0]> = {}) =>
  arrivalPlan({ releasedAt: t0, now: at(ms), players, presence, clientsKnown: true, gamestate: "warmup", ...extra });

describe("tempo de entrada", () => {
  it("antes dos 5 min não faz nada", () => {
    expect(plan(ARRIVAL.warmupMs - 1)).toEqual({ late: [], start: false, kick: [] });
  });

  it("aos 5 min: quem não entrou perde pontos e a partida começa", () => {
    expect(plan(ARRIVAL.warmupMs)).toEqual({ late: ["a2"], start: true, kick: [] });
  });

  it("aos 10 min: quem não entrou sai; quem completou tem o próprio tempo", () => {
    expect(plan(ARRIVAL.kickMs)).toMatchObject({ late: ["a2"], kick: ["a2"] });
    expect(plan(8 * 60_000 + ARRIVAL.kickMs).kick).toEqual(["a2", "b2"]);
  });

  it("quem entrou e caiu não é punido aqui", () => {
    const p = { ...presence, a2: { ...on(), state: "disconnected" as const } };
    expect(plan(ARRIVAL.kickMs, { presence: p })).toMatchObject({ late: [], kick: [] });
  });

  it("sem dado do servidor ninguém é punido", () => {
    expect(plan(ARRIVAL.kickMs, { clientsKnown: false })).toEqual({ late: [], start: false, kick: [] });
  });

  it("não começa sem ninguém de um time, nem fora do aquecimento", () => {
    expect(plan(ARRIVAL.warmupMs, { presence: { a1: on() } }).start).toBe(false);
    expect(plan(ARRIVAL.warmupMs, { gamestate: "live" }).start).toBe(false);
  });
});

describe("aviso do aquecimento no jogo", () => {
  const rel = new Date("2026-12-23T21:46:00Z");
  const at = (s: number) => new Date(rel.getTime() + s * 1000);
  it("primeira leitura avisa quanto falta", () => {
    expect(warmupNoticeMinutes(rel, null, at(5))).toBe(5);
    expect(warmupNoticeMinutes(rel, null, at(130))).toBe(3);
  });
  it("avisa cada minuto uma vez só", () => {
    expect(warmupNoticeMinutes(rel, at(5), at(15))).toBeNull();
    expect(warmupNoticeMinutes(rel, at(55), at(65))).toBe(4);
    expect(warmupNoticeMinutes(rel, at(65), at(75))).toBeNull();
    expect(warmupNoticeMinutes(rel, at(235), at(245))).toBe(1);
  });
  it("depois dos 5 min não avisa mais", () => {
    expect(warmupNoticeMinutes(rel, at(295), at(305))).toBeNull();
  });
});
