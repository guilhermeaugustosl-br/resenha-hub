import { describe, expect, it } from "vitest";
import { chatCommand, logCommands, parseChat, sayCommand } from "./server-log";

describe("log do servidor", () => {
  it("lê as linhas de chat e ignora o resto", () => {
    const raw = [
      'L 12/23/2026 - 20:41:37: "Sadzera<2><[U:1:12345]><CT>" say ".complete"',
      'L 12/23/2026 - 20:41:38: "Fu<la>no<3><[U:1:999]><TERRORIST>" say_team "bora "',
      'L 12/23/2026 - 20:41:39: "Bot<4><BOT><CT>" killed "x<5><[U:1:1]><TERRORIST>" with "ak47"',
    ].join("\n");
    expect(parseChat(raw)).toEqual([
      { nick: "Sadzera", steamId64: "76561197960278073", teamOnly: false, text: ".complete" },
      { nick: "Fu<la>no", steamId64: "76561197960266727", teamOnly: true, text: "bora" },
    ]);
  });

  it("entende .complete e .unpause", () => {
    expect(chatCommand(" .Complete ")).toBe("complete");
    expect(chatCommand("!completar")).toBe("complete");
    expect(chatCommand(".unpause")).toBe("unpause");
    expect(chatCommand("complete")).toBeNull();
  });

  it("comandos do servidor sem aspas soltas", () => {
    expect(logCommands('https://site/api/matchzy/log/7/ab_c-"x"')).toEqual([
      "log on",
      "logaddress_delall_http",
      'logaddress_add_http "https://site/api/matchzy/log/7/ab_c-x"',
    ]);
    expect(sayCommand('oi "; quit')).toBe("say [Resenha] oi  quit");
  });
});
