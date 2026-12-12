import { describe, expect, it } from "vitest";
import { OFFICIAL_SITE_URL, fixedSiteUrl } from "./site-url";

describe("fixedSiteUrl", () => {
  it("usa NEXT_PUBLIC_SITE_URL quando cadastrada, sem barra no fim", () => {
    expect(fixedSiteUrl({ NEXT_PUBLIC_SITE_URL: "https://exemplo.com/", VERCEL_ENV: "production" })).toBe(
      "https://exemplo.com",
    );
  });
  it("em produção na Vercel, sem a variável, usa o link oficial", () => {
    expect(fixedSiteUrl({ VERCEL_ENV: "production" })).toBe(OFFICIAL_SITE_URL);
    expect(OFFICIAL_SITE_URL).toBe("https://resenha-hub.vercel.app");
  });
  it("em preview ou local, sem a variável, deixa para o Host da requisição", () => {
    expect(fixedSiteUrl({ VERCEL_ENV: "preview" })).toBeNull();
    expect(fixedSiteUrl({})).toBeNull();
    expect(fixedSiteUrl({ NEXT_PUBLIC_SITE_URL: "  " })).toBeNull();
  });
});
