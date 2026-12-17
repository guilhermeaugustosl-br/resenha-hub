import { describe, expect, it } from "vitest";
import { CS_ROLES, csRolesSchema, roleComposition, rolesText } from "./cs-roles";

describe("funções preferidas", () => {
  it("tem as 7 funções na ordem pedida, cada uma com descrição", () => {
    expect(CS_ROLES.map((r) => r.label)).toEqual(["AWPer", "Entry Fragger", "Support", "Lurker", "IGL", "Rifler", "Anchor"]);
    for (const r of CS_ROLES) expect(r.description.length).toBeGreaterThan(5);
  });

  it("aceita principal + secundária, só principal, ou nenhuma", () => {
    expect(csRolesSchema.parse({ main: "awper", alt: "support" })).toEqual({ main: "awper", alt: "support" });
    expect(csRolesSchema.parse({ main: "igl", alt: "" })).toEqual({ main: "igl", alt: null });
    expect(csRolesSchema.parse({ main: "", alt: "" })).toEqual({ main: null, alt: null });
  });

  it("recusa secundária igual à principal, secundária sem principal e valor inventado", () => {
    expect(csRolesSchema.safeParse({ main: "awper", alt: "awper" }).success).toBe(false);
    expect(csRolesSchema.safeParse({ main: "", alt: "support" }).success).toBe(false);
    expect(csRolesSchema.safeParse({ main: "sniper", alt: "" }).success).toBe(false);
  });

  it("texto curto das funções", () => {
    expect(rolesText({ main: "awper", alt: "support" })).toBe("AWPer / Support");
    expect(rolesText({ main: "entry", alt: null })).toBe("Entry Fragger");
    expect(rolesText({ main: null, alt: null })).toBeNull();
  });

  it("composição conta só a principal e só de quem escolheu", () => {
    const comp = roleComposition([
      { main: "awper", alt: "support" },
      { main: "awper", alt: null },
      { main: "igl", alt: "awper" },
      { main: null, alt: null },
    ]);
    expect(comp).toEqual([
      { key: "awper", label: "AWPer", count: 2 },
      { key: "igl", label: "IGL", count: 1 },
    ]);
  });
});
