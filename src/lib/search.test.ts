import { describe, expect, it } from "vitest";
import { cleanQuery, highlight, MAX_QUERY, parseMatchQuery, searchPages, squash } from "./search";
import { allowSearch, LIMIT, WINDOW_MS } from "./search-limit";

const marked = (text: string, q: string) => highlight(text, q).map((p) => (p.hit ? `[${p.text}]` : p.text)).join("");
const hrefs = (q: string, role: Parameters<typeof searchPages>[1] = "member") => searchPages(q, role).map((p) => p.href);
// 25/12/2026, 01:00 em Brasília.
const now = new Date("2026-12-25T04:00:00Z");
const parse = (q: string) => parseMatchQuery(q, now);

describe("texto da busca", () => {
  it("ignora maiúscula, acento e espaço", () => {
    expect(squash("  S L A Ý D E ")).toBe("slayde");
    expect(cleanQuery("  a   b ")).toBe("a b");
    expect(cleanQuery("x".repeat(200))).toHaveLength(MAX_QUERY);
  });

  it("destaca o trecho no texto original", () => {
    expect(marked("Dentinho", "TINH")).toBe("Den[tinh]o");
    expect(marked("S L A Y D E", "slay")).toBe("[S L A Y] D E");
    expect(marked("João", "joao")).toBe("[João]");
    expect(marked("Mirage", "bala mirage")).toBe("[Mirage]");
    expect(marked("21/12/2026", "mirage 21/12")).toBe("[21/12]/2026");
    expect(marked("Bala", "xyz")).toBe("Bala");
    expect(marked("Bala", "")).toBe("Bala");
    expect(marked("a🔥b", "🔥b")).toContain("b");
  });
});

describe("catálogo de páginas", () => {
  it("acha pelo nome, por palavra-chave e pelo começo da palavra", () => {
    expect(hrefs("rank")).toEqual(["/ranking"]);
    expect(hrefs("trofeus")).toEqual(["/conquistas"]);
    expect(hrefs("troféus")).toEqual(["/conquistas"]);
    expect(hrefs("meu perfil")).toEqual(["/perfil"]);
    expect(hrefs("tempo")).toEqual(["/temporadas"]);
    expect(hrefs("mirage")).toEqual([]);
  });

  it("gerenciamento só para organizador ou acima", () => {
    expect(hrefs("gerenciamento", "member")).toEqual([]);
    for (const role of ["organizer", "admin", "superadmin"] as const) expect(hrefs("gerenciamento", role)).toEqual(["/admin"]);
    expect(hrefs("", "member")).toHaveLength(9);
    expect(hrefs("", "organizer")).toHaveLength(10);
  });
});

describe("leitura da busca de partidas", () => {
  it("separa palavras, sem as de ligação", () => {
    expect(parse("Time Bala x Time Cacau")).toEqual({ phrase: "balacacau", words: ["bala", "cacau"] });
    expect(parse("S L A Y D E")).toEqual({ phrase: "slayd", words: [] });
    expect(parse("dust 2")).toEqual({ phrase: "dust2", words: ["dust"] });
  });

  it("entende datas", () => {
    expect(parse("21/12")).toMatchObject({ from: "2026-12-21", to: "2026-12-21", phrase: "" });
    expect(parse("30/12")).toMatchObject({ from: "2025-12-30" }); // ainda não chegou neste ano
    expect(parse("5/1/26")).toMatchObject({ from: "2026-01-05" });
    expect(parse("mirage 21/12/2025")).toMatchObject({ from: "2025-12-21", words: ["mirage"] });
    expect(parse("21 de dezembro")).toMatchObject({ from: "2026-12-21", to: "2026-12-21", phrase: "" });
    expect(parse("21 dez")).toMatchObject({ from: "2026-12-21" });
    expect(parse("fevereiro")).toMatchObject({ from: "2026-02-01", to: "2026-02-28" });
    expect(parse("partidas de hoje")).toMatchObject({ from: "2026-12-25", to: "2026-12-25", phrase: "" });
    expect(parse("ontem")).toMatchObject({ from: "2026-12-24" });
  });

  it("não confunde nick nem data inválida com data", () => {
    expect(parse("Marco")).toEqual({ phrase: "marco", words: ["marco"] });
    expect(parse("março")).toMatchObject({ from: "2026-03-01", to: "2026-03-31" });
    expect(parse("31/02")).not.toHaveProperty("from");
    expect(parse("99/99")).not.toHaveProperty("from");
  });

  it("entende placar", () => {
    for (const q of ["13x9", "13 x 9", "13-9", "13:9"]) expect(parse(q)).toEqual({ phrase: "", words: [], score: [13, 9] });
  });

  it("sem nada para procurar, não consulta", () => {
    for (const q of ["", "a", "time", "x", "21/12 b"]) expect(parse(q)).toBeNull();
  });
});

describe("limite de buscas", () => {
  it("segura quem passa do limite, por jogador, e libera depois", () => {
    for (let i = 0; i < LIMIT; i++) expect(allowSearch("a", i)).toBe(true);
    expect(allowSearch("a", LIMIT)).toBe(false);
    expect(allowSearch("b", LIMIT)).toBe(true);
    expect(allowSearch("a", WINDOW_MS + LIMIT)).toBe(true);
  });
});
