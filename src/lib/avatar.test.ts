import { describe, expect, it } from "vitest";
import {
  avatarPublicPrefix,
  isSteamAvatarUrl,
  ownAvatarPath,
  parseSteamProfileXml,
  parseSteamSummaries,
  sniffImageType,
} from "./avatar";

const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(16).fill(0)]);
const HASH = "a".repeat(40);
const STEAM_URL = `https://avatars.steamstatic.com/${HASH}_full.jpg`;

describe("sniffImageType", () => {
  it("reconhece WebP, JPEG e PNG pelos bytes", () => {
    expect(sniffImageType(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50))).toBe("image/webp");
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
  });
  it("recusa outros arquivos (SVG, GIF, HTML)", () => {
    expect(sniffImageType(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toBeNull();
    expect(sniffImageType(new TextEncoder().encode("GIF89a......"))).toBeNull();
    expect(sniffImageType(new TextEncoder().encode("<html><script>"))).toBeNull();
    expect(sniffImageType(new Uint8Array())).toBeNull();
  });
});

describe("foto da Steam", () => {
  it("aceita só https nos servidores de imagem da Steam", () => {
    expect(isSteamAvatarUrl(STEAM_URL)).toBe(true);
    expect(isSteamAvatarUrl(`https://avatars.akamai.steamstatic.com/${HASH}_full.jpg`)).toBe(true);
    expect(isSteamAvatarUrl(`http://avatars.steamstatic.com/${HASH}_full.jpg`)).toBe(false);
    expect(isSteamAvatarUrl("https://evil.example/avatars.steamstatic.com.jpg")).toBe(false);
    expect(isSteamAvatarUrl("https://avatars.steamstatic.com.evil.example/x.jpg")).toBe(false);
    expect(isSteamAvatarUrl("javascript:alert(1)")).toBe(false);
  });

  it("lê avatarfull da Web API", () => {
    expect(parseSteamSummaries({ response: { players: [{ avatarfull: STEAM_URL }] } })).toBe(STEAM_URL);
    expect(parseSteamSummaries({ response: { players: [] } })).toBeNull();
    expect(parseSteamSummaries(null)).toBeNull();
    expect(parseSteamSummaries({ response: { players: [{ avatarfull: "https://x.example/a.jpg" }] } })).toBeNull();
  });

  it("lê avatarFull do XML público (com CDATA e http)", () => {
    const xml = `<profile><steamID64>76561198000000000</steamID64><avatarFull><![CDATA[ http://avatars.steamstatic.com/${HASH}_full.jpg ]]></avatarFull></profile>`;
    expect(parseSteamProfileXml(xml)).toBe(STEAM_URL);
    expect(parseSteamProfileXml(`<avatarFull>${STEAM_URL}</avatarFull>`)).toBe(STEAM_URL);
    expect(parseSteamProfileXml("<response><error>The specified profile could not be found.</error></response>")).toBeNull();
  });

  it("ignora a foto padrão (sem foto) da Steam", () => {
    const def = "https://avatars.steamstatic.com/fef49e7fa7e1997310d705b2a6158ff8dc1cdfeb_full.jpg";
    expect(parseSteamProfileXml(`<avatarFull><![CDATA[${def}]]></avatarFull>`)).toBeNull();
  });
});

describe("ownAvatarPath", () => {
  const base = "https://abc.supabase.co";
  const id = "0b7c1a3e-1f2d-4c5b-9a8e-7d6c5b4a3f21";
  const file = `${id}/${"f".repeat(32)}.webp`;
  it("devolve o caminho só para fotos do nosso bucket", () => {
    expect(ownAvatarPath(`${avatarPublicPrefix(base)}${file}`, base)).toBe(file);
    expect(ownAvatarPath(`${avatarPublicPrefix(base + "/")}${file}`, base)).toBe(file);
    expect(ownAvatarPath(STEAM_URL, base)).toBeNull();
    expect(ownAvatarPath(`${avatarPublicPrefix(base)}../outro/${file}`, base)).toBeNull();
    expect(ownAvatarPath(null, base)).toBeNull();
    expect(ownAvatarPath(`${avatarPublicPrefix(base)}${file}`, undefined)).toBeNull();
  });
});
