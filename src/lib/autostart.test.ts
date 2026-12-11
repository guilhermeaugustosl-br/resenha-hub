import { describe, expect, it } from "vitest";
import { autoStartMatch, statusHasMap } from "./autostart";

const noSleep = async () => {};

describe("statusHasMap", () => {
  it("acha o mapa no status do CS2", () => {
    const st =
      "loaded spawngroup(  1)  : SV:  [1: de_mirage | main lump | mapload]";
    expect(statusHasMap(st, "de_mirage")).toBe(true);
    expect(statusHasMap(st, "de_dust2")).toBe(false);
    expect(statusHasMap("[1: de_dust2_old | main]", "de_dust2")).toBe(false);
  });
});

describe("autoStartMatch", () => {
  it("espera o mapa, avisa no chat e manda css_start", async () => {
    const sent: string[] = [];
    let polls = 0;
    const exec = async (cmd: string) => {
      sent.push(cmd);
      if (cmd === "status") {
        polls++;
        if (polls === 1) throw new Error("trocando de mapa");
        return polls < 3 ? "[1: de_dust2 | main]" : "[1: de_nuke | main]";
      }
      return "";
    };
    const res = await autoStartMatch(exec, { map: "de_nuke", sleep: noSleep });
    expect(res).toBe("partida iniciada (round faca)");
    expect(sent.filter((c) => c === "status")).toHaveLength(3);
    expect(sent.some((c) => c.startsWith("say ") && c.includes("30"))).toBe(
      true,
    );
    expect(sent.at(-1)).toBe("css_start");
  });

  it("desiste se o mapa nunca aparece", async () => {
    const sent: string[] = [];
    const exec = async (cmd: string) => (
      sent.push(cmd),
      "[1: de_dust2 | main]"
    );
    const res = await autoStartMatch(exec, {
      map: "de_nuke",
      sleep: noSleep,
      mapTimeoutMs: 9000,
    });
    expect(res).toMatch(/cancelado/);
    expect(sent).not.toContain("css_start");
  });

  it("não começa se a partida mudou no aquecimento", async () => {
    const sent: string[] = [];
    const exec = async (cmd: string) => (sent.push(cmd), "[1: de_nuke | main]");
    const res = await autoStartMatch(exec, {
      map: "de_nuke",
      sleep: noSleep,
      stillWanted: async () => false,
    });
    expect(res).toMatch(/cancelado/);
    expect(sent).not.toContain("css_start");
  });
});
