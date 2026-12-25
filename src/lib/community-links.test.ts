import { describe, expect, it } from "vitest";
import { communityLinkSchema, groupBySection, isSafeUrl, siteName, youtubeId, type CommunityLink } from "./community-links";

const base = { section: "teamspeak", kind: "link", label: "Baixar", value: "", url: "https://teamspeak.com", note: "", position: "5" };

describe("links da comunidade", () => {
  it("aceita só https, steam e ts3server", () => {
    expect(isSafeUrl("https://inventory.cstrike.app/")).toBe(true);
    expect(isSafeUrl("steam://connect/1.2.3.4:27015")).toBe(true);
    expect(isSafeUrl("ts3server://ts.exemplo.net")).toBe(true);
    expect(isSafeUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeUrl("data:text/html,oi")).toBe(false);
    expect(isSafeUrl("https://com espaço")).toBe(false);
  });

  it("acha o id do vídeo nos formatos do YouTube", () => {
    expect(youtubeId("https://www.youtube.com/watch?v=bX1IkPJbJMM")).toBe("bX1IkPJbJMM");
    expect(youtubeId("https://youtu.be/TEFHQi8xzAc?t=3")).toBe("TEFHQi8xzAc");
    expect(youtubeId("https://youtube.com/shorts/abcDEF123")).toBe("abcDEF123");
    expect(youtubeId("https://vimeo.com/123")).toBeNull();
  });

  it("mostra o nome do site", () => {
    expect(siteName("https://www.teamspeak.com/en/downloads/")).toBe("teamspeak.com");
    expect(siteName("steam://connect/1.2.3.4")).toBe("Abre na Steam");
  });

  it("valida o formulário", () => {
    const ok = communityLinkSchema.safeParse(base);
    expect(ok.success && ok.data).toMatchObject({ value: null, note: null, position: 5 });
    expect(communityLinkSchema.parse({ ...base, url: "www.teamspeak.com/en" }).url).toBe("https://www.teamspeak.com/en");
    expect(communityLinkSchema.safeParse({ ...base, url: "javascript:alert(1)" }).success).toBe(false);
    expect(communityLinkSchema.safeParse({ ...base, kind: "video", url: "https://vimeo.com/1" }).success).toBe(false);
    expect(communityLinkSchema.safeParse({ ...base, kind: "password", url: "" }).success).toBe(false);
    expect(communityLinkSchema.safeParse({ ...base, kind: "password", url: "", value: "cs227" }).success).toBe(true);
    expect(communityLinkSchema.safeParse({ ...base, section: "outro" }).success).toBe(false);
  });

  it("agrupa por bloco e ordena", () => {
    const l = (id: string, section: CommunityLink["section"], position: number): CommunityLink => ({
      id, section, kind: "link", label: id, value: null, url: "https://x.com", note: null, position,
    });
    const g = groupBySection([l("b", "teamspeak", 2), l("a", "teamspeak", 1), l("c", "comunidade", 0)]);
    expect(g.map((s) => s.id)).toEqual(["teamspeak", "servidor", "comunidade"]);
    expect(g[0].links.map((x) => x.id)).toEqual(["a", "b"]);
    expect(g[1].links).toEqual([]);
  });
});
