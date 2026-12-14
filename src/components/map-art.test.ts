import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mapArtStyle, mapBackground, mapImage, mapKey } from "./map-art";

const ACTIVE_DUTY = ["Ancient", "Anubis", "Cache", "Dust II", "Inferno", "Mirage", "Nuke"];

describe("arte dos mapas", () => {
  it("reconhece o mesmo mapa por nome ou slug", () => {
    expect(mapKey("Dust II")).toBe("dust2");
    expect(mapKey("Dust2")).toBe("dust2");
    expect(mapKey("de_dust2")).toBe("dust2");
    expect(mapKey("de_ancient")).toBe("ancient");
  });

  it("todo mapa do Active Duty tem foto leve em /public/maps", () => {
    for (const name of ACTIVE_DUTY) {
      const img = mapImage(name);
      expect(img, name).toMatch(/^\/maps\/[a-z0-9]+\.webp$/);
      const file = readFileSync(`public${img}`);
      expect(file.subarray(8, 12).toString(), name).toBe("WEBP");
      expect(file.length, name).toBeLessThan(120_000);
      expect(mapBackground(name)).toContain(`url(${img})`);
    }
  });

  it("mapas que saíram do pool também têm foto (histórico)", () => {
    for (const name of ["Overpass", "Train", "Vertigo"]) expect(mapImage(name), name).not.toBeNull();
  });

  it("mapa sem foto continua com fundo (só CSS)", () => {
    for (const name of ["Mapa Novo", "Office"]) {
      expect(mapImage(name)).toBeNull();
      expect(mapBackground(name)).toContain("linear-gradient");
      expect(mapBackground(name)).not.toContain("url(");
    }
  });
});

describe("estilo do cartão", () => {
  it("cobre o cartão sem repetir a arte", () => {
    expect(mapArtStyle("Mirage")).toMatchObject({ backgroundSize: "cover", backgroundRepeat: "no-repeat" });
  });
});
