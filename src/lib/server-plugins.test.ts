import { describe, expect, it } from "vitest";
import { competitiveModeCommands, parsePluginsList, unloadBlockingCommands } from "./server-plugins";

// Saída real do servidor (17/12), com o retake ligado nos plugins 14 e 15.
const OUT = `css_plugins list
  List of all plugins currently loaded by CounterStrikeSharp: 15 plugins loaded.
  [#1:LOADED]: "WASDMenuAPI" (1.0.5) by Interesting
  [#3:LOADED]: "GameModeManager" (1.0.60) by Striker-Nick
    A simple plugin to help administrators manage custom game modes, settings, and map rotations.
  [#5:UNLOADED]: "CS2Rcon" (1.2.0) by LordFetznschaedl
  [#12:LOADED]: "MatchZy" (0.8.15-fg6) by WD- (https://github.com/shobhit-pathak/)
  [#14:LOADED]: "Retakes Plugin" (2.1.5) by B3none
    https://github.com/b3none/cs2-retakes
  [#15:LOADED]: "Instadefuse Plugin" (1.4.2) by B3none`;

describe("plugins do servidor", () => {
  it("lê número, nome e se está carregado", () => {
    const l = parsePluginsList(OUT);
    expect(l).toHaveLength(6);
    expect(l[3]).toEqual({ id: 12, name: "MatchZy", loaded: true });
    expect(l[2]).toEqual({ id: 5, name: "CS2Rcon", loaded: false });
  });

  it("descarrega só retake/instadefuse carregados", () => {
    expect(unloadBlockingCommands(parsePluginsList(OUT))).toEqual({
      commands: ["css_plugins unload 14", "css_plugins unload 15"],
      names: ["Retakes Plugin", "Instadefuse Plugin"],
    });
  });

  it("nada a fazer com o retake já descarregado ou sem resposta", () => {
    expect(unloadBlockingCommands(parsePluginsList(OUT.replace(/#1([45]):LOADED/g, "#1$1:UNLOADED"))).commands).toEqual([]);
    expect(unloadBlockingCommands(parsePluginsList("Unknown command")).commands).toEqual([]);
  });

  it("põe o GameModeManager no competitivo quando ele está carregado", () => {
    expect(competitiveModeCommands(parsePluginsList(OUT))).toEqual(["css_gamemode comp", "exec comp.cfg"]);
    expect(competitiveModeCommands(parsePluginsList(OUT.replace("#3:LOADED", "#3:UNLOADED")))).toEqual([]);
    expect(competitiveModeCommands([])).toEqual([]);
  });
});
