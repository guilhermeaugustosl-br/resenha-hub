import { describe, expect, it } from "vitest";
import { checkGotv, gotvWarning, parseCvar } from "./gotv";

describe("gotv", () => {
  it("lê o cvar nos dois formatos do console", () => {
    expect(parseCvar("tv_delay = 105", "tv_delay")).toBe(105);
    expect(
      parseCvar('"tv_delay" = "10" ( def. "10" ) min. 0.000000', "tv_delay"),
    ).toBe(10);
    expect(parseCvar("tv_enable = true", "tv_enable")).toBe(1);
    expect(parseCvar("tv_enable = false", "tv_enable")).toBe(0);
    expect(parseCvar("Unknown command", "tv_delay")).toBeNull();
    expect(parseCvar("tv_delay_x = 3\ntv_delay = 0", "tv_delay")).toBe(0);
  });

  it("só avisa com GOTV ligado e atraso baixo", () => {
    expect(gotvWarning(0, 0)).toBeNull();
    expect(gotvWarning(1, 105)).toBeNull();
    expect(gotvWarning(1, 90)).toBeNull();
    expect(gotvWarning(1, null)).toBeNull();
    expect(gotvWarning(1, 10)).toContain("10 s de atraso");
  });

  it("confere pelo RCON sem jogar erro", async () => {
    const answers: Record<string, string> = {
      tv_enable: "tv_enable = 1",
      tv_delay: "tv_delay = 0",
    };
    expect(await checkGotv(async (c) => answers[c])).toContain("0 s");
    expect(
      await checkGotv(async () => {
        throw new Error("sem resposta");
      }),
    ).toBeNull();
  });
});
