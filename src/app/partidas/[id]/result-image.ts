import { mapImage } from "@/components/map-art";
import { signed } from "@/lib/history";
import { faixaRating } from "@/lib/rating-faixas";
import type { SharePlayer, ShareResult, ShareTeam } from "@/lib/share-result";

/*
 * Arte do resultado, desenhada em canvas no próprio navegador: sem dependência,
 * sem rota nova e com as fontes, as cores e a foto do mapa que o site já usa.
 * Tudo em px de uma arte de 1080 de largura; a altura depende de quantas linhas há.
 */

export const IMAGE_WIDTH = 1080;
const PAD = 48;
const INNER = IMAGE_WIDTH - PAD * 2;
const ROW = 58;
const TEAM_HEAD = 64;
const HERO = 548;
/** Borda direita de cada coluna de número, da direita para a esquerda. */
const COLS = [IMAGE_WIDTH - PAD - 28, 862, 712];

/** Desenhos que já existem como componente (logo e ícones), lidos da página. */
export type ArtMarks = { logo: SVGSVGElement; trophy: SVGSVGElement; star: SVGSVGElement };

type Ctx = CanvasRenderingContext2D;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`imagem não carregou: ${src.slice(0, 60)}`));
    img.src = src;
  });
}

/** SVG da página como imagem, no tamanho e na cor pedidos. */
function svgImage(svg: SVGSVGElement, size: number, color: string) {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.removeAttribute("class");
  copy.setAttribute("width", String(size));
  copy.setAttribute("height", String(size));
  copy.setAttribute("color", color);
  return loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`);
}

/** Cores e fontes do Design System, lidas do CSS (globals.css). */
function theme() {
  const css = getComputedStyle(document.documentElement);
  const color = (name: string) => css.getPropertyValue(`--color-${name}`).trim();
  const sans = css.getPropertyValue("--font-geist-sans").trim() || "sans-serif";
  return {
    color,
    display: [css.getPropertyValue("--font-saira").trim(), sans].filter(Boolean).join(", "),
    brush: css.getPropertyValue("--font-marker").trim() || "cursive",
    sans,
  };
}

/**
 * Garante que a fonte da marca já baixou, com as letras desta arte. Só a primeira da lista: a reserva
 * do next/font é uma fonte do aparelho (Arial), e pedir uma que não existe (Android) dá erro.
 */
const loadFont = (weight: number, family: string, letters: string) =>
  document.fonts.load(`${weight} 40px ${family.split(",")[0]}`, letters).catch(() => []);

type TextOptions = { font: string; size: number; color: string; weight?: number; align?: CanvasTextAlign; max?: number; min?: number; spacing?: number };

/** Escreve na linha de base `y`. Texto largo diminui até `min` e, se ainda sobrar, ganha reticências. */
function text(ctx: Ctx, value: string, x: number, y: number, o: TextOptions): number {
  const { weight = 700, align = "left", max = Infinity, spacing = 0 } = o;
  let size = o.size;
  const set = () => (ctx.font = `${weight} ${size}px ${o.font}`);
  // Navegador sem letterSpacing só ignora: o texto sai sem o respiro.
  ctx.letterSpacing = `${spacing}px`;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = o.color;
  set();
  while (ctx.measureText(value).width > max && size > (o.min ?? o.size)) {
    size -= 1;
    set();
  }
  let shown = value;
  if (ctx.measureText(shown).width > max) {
    const chars = [...value];
    while (chars.length > 1 && ctx.measureText(`${chars.join("").trimEnd()}…`).width > max) chars.pop();
    shown = `${chars.join("").trimEnd()}…`;
  }
  ctx.fillText(shown, x, y);
  const width = ctx.measureText(shown).width;
  ctx.letterSpacing = "0px";
  return width;
}

function box(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const alpha = (hex: string, a: number) => `${hex}${Math.round(a * 255).toString(16).padStart(2, "0")}`;
const dec2 = (v: number) => v.toFixed(2).replace(".", ",");
const rpText = (v: number | null) => (v === null ? "–" : signed(v, 0));

/** "†" = poucos rounds, não conta. */
const ratingText = (p: SharePlayer) => (p.rating === null ? "–" : `${dec2(p.rating)}${p.fewRounds ? "†" : ""}`);

export async function drawResultImage(data: ShareResult, marks: ArtMarks): Promise<Blob> {
  const t = theme();
  const c = t.color;
  const gold = c("amber-500");
  const cream = c("cream");

  const words = [data.winner, data.loser].flatMap((x) => [x.name, ...x.players.map((p) => p.nickname)]).join(" ") + data.maps.map((m) => m.name).join(" ");
  const photo = data.maps.map((m) => mapImage(m.slug) ?? mapImage(m.name)).find(Boolean);
  const [bg, logo, trophy, star] = await Promise.all([
    // Mapa sem foto (ou foto que falhou): fica o fundo escuro com o brilho dourado.
    photo ? loadImage(photo).catch(() => null) : null,
    svgImage(marks.logo, 176, gold),
    svgImage(marks.trophy, 68, c("zinc-950")),
    svgImage(marks.star, 96, c("amber-300")),
    ...[600, 700, 800].map((w) => loadFont(w, t.display, words)),
    loadFont(400, t.brush, "Resenha"),
    loadFont(500, t.sans, words),
  ]);

  const series = data.maps.length > 1;
  const notes = [
    data.note,
    [data.winner, data.loser].some((x) => x.players.some((p) => p.fewRounds)) && "† Jogou menos da metade dos rounds: não conta.",
  ].filter((x): x is string => !!x);
  const tableHeight = (x: ShareTeam) => TEAM_HEAD + x.players.length * ROW + 8;
  const heroHeight = HERO + (series ? 76 : 0);
  const mvpHeight = data.mvp ? 148 + 24 : 0;
  const height =
    heroHeight + mvpHeight + tableHeight(data.winner) + 24 + tableHeight(data.loser) + (notes.length ? 16 + notes.length * 34 : 0) + 116;

  const canvas = document.createElement("canvas");
  canvas.width = IMAGE_WIDTH;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas indisponível");

  /* ---------------------------------------------------------------- fundo */
  ctx.fillStyle = c("zinc-950");
  ctx.fillRect(0, 0, IMAGE_WIDTH, height);
  const photoHeight = heroHeight + 90;
  if (bg) {
    const scale = Math.max(IMAGE_WIDTH / bg.width, photoHeight / bg.height);
    const [w, h] = [photoHeight / scale, IMAGE_WIDTH / scale];
    ctx.drawImage(bg, (bg.width - h) / 2, (bg.height - w) / 2, h, w, 0, 0, IMAGE_WIDTH, photoHeight);
  }
  const veil = ctx.createLinearGradient(0, 0, 0, photoHeight);
  veil.addColorStop(0, alpha(c("zinc-950"), 0.82));
  veil.addColorStop(0.3, alpha(c("zinc-950"), 0.5));
  veil.addColorStop(0.7, alpha(c("zinc-950"), 0.74));
  veil.addColorStop(1, c("zinc-950"));
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, IMAGE_WIDTH, photoHeight + 1);
  const glow = ctx.createRadialGradient(IMAGE_WIDTH / 2, 0, 0, IMAGE_WIDTH / 2, 0, 760);
  glow.addColorStop(0, alpha(gold, 0.24));
  glow.addColorStop(1, alpha(gold, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, IMAGE_WIDTH, 760);
  ctx.fillStyle = gold;
  ctx.fillRect(0, 0, IMAGE_WIDTH, 8);

  /* ---------------------------------------------------------------- marca */
  ctx.drawImage(logo, PAD, 40, 88, 88);
  text(ctx, "Resenha", PAD + 106, 88, { font: t.brush, weight: 400, size: 50, color: cream });
  text(ctx, "HUB · CS2", PAD + 108, 122, { font: t.display, size: 26, color: gold, spacing: 9 });
  text(ctx, data.practice ? "PARTIDA DE TREINO" : "RESULTADO DA PARTIDA", IMAGE_WIDTH - PAD, 82, {
    font: t.display, size: 34, color: cream, align: "right", spacing: 2,
  });
  text(ctx, [data.format, data.date].filter(Boolean).join(" · "), IMAGE_WIDTH - PAD, 120, {
    font: t.sans, weight: 500, size: 26, color: c("zinc-300"), align: "right",
  });

  /* ------------------------------------------------------- mapa e placar */
  const mid = IMAGE_WIDTH / 2;
  const mapTitle = (series ? `Série de ${data.maps.length} mapas` : (data.maps[0]?.name ?? "Partida")).toLocaleUpperCase("pt-BR");
  const mapWidth = text(ctx, mapTitle, mid, 224, { font: t.display, weight: 800, size: 74, color: cream, align: "center", max: 640, min: 44, spacing: 4 });
  ctx.fillStyle = gold;
  for (const side of [-1, 1]) ctx.fillRect(side < 0 ? mid - mapWidth / 2 - 28 - 110 : mid + mapWidth / 2 + 28, 197, 110, 4);

  const half = INNER / 2;
  const sides = [
    { team: data.winner, x: PAD + half / 2 - 8, color: c("vitoria"), nameColor: cream },
    { team: data.loser, x: IMAGE_WIDTH - PAD - half / 2 + 8, color: c("zinc-300"), nameColor: c("zinc-300") },
  ];
  // Selo do vencedor: troféu e texto, para a cor nunca ir sozinha.
  const tag = { w: 212, h: 48, x: sides[0].x - 106, y: 262 };
  box(ctx, tag.x, tag.y, tag.w, tag.h, 8);
  ctx.fillStyle = gold;
  ctx.fill();
  ctx.drawImage(trophy, tag.x + 18, tag.y + 7, 34, 34);
  text(ctx, "VENCEDOR", tag.x + 62, tag.y + 34, { font: t.display, weight: 800, size: 30, color: c("zinc-950"), spacing: 1.5 });
  for (const s of sides) {
    text(ctx, s.team.name.toLocaleUpperCase("pt-BR"), s.x, 364, { font: t.display, weight: 800, size: 50, color: s.nameColor, align: "center", max: half - 30, min: 32 });
    text(ctx, String(s.team.score ?? "–"), s.x, 520, { font: t.display, weight: 800, size: 190, color: s.color, align: "center" });
  }
  text(ctx, ":", mid, 500, { font: t.display, weight: 700, size: 130, color: c("zinc-400"), align: "center" });

  let y = HERO + 20;
  if (series) {
    const w = (INNER - (data.maps.length - 1) * 16) / data.maps.length;
    data.maps.forEach((m, i) => {
      const x = PAD + i * (w + 16);
      const played = m.winner !== null && m.loser !== null;
      box(ctx, x, y, w, 56, 8);
      ctx.fillStyle = alpha(c("zinc-900"), 0.9);
      ctx.fill();
      ctx.strokeStyle = c("zinc-700");
      ctx.lineWidth = 2;
      ctx.stroke();
      const score = played ? `${m.winner}:${m.loser}` : "não jogado";
      const scoreWidth = text(ctx, score, x + w - 18, y + 39, {
        font: t.display, size: played ? 32 : 24, align: "right",
        color: !played ? c("zinc-400") : m.winner! > m.loser! ? c("vitoria") : c("zinc-300"),
      });
      text(ctx, m.name.toLocaleUpperCase("pt-BR"), x + 18, y + 39, { font: t.display, size: 30, color: cream, max: w - scoreWidth - 52, min: 22 });
    });
    y += 76;
  }

  /* ------------------------------------------------------------------ MVP */
  if (data.mvp) {
    const m = data.mvp;
    const h = 148;
    box(ctx, PAD, y, INNER, h, 16);
    const fill = ctx.createLinearGradient(PAD, y, PAD + INNER, y + h);
    fill.addColorStop(0, c("amber-900"));
    fill.addColorStop(0.6, c("amber-950"));
    fill.addColorStop(1, c("zinc-900"));
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = gold;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.drawImage(star, PAD + 28, y + 38, 72, 72);
    text(ctx, "MVP DA PARTIDA", PAD + 122, y + 40, { font: t.display, size: 26, color: c("amber-300"), spacing: 2 });
    text(ctx, m.nickname, PAD + 122, y + 94, { font: t.display, weight: 800, size: 56, color: cream, max: 390, min: 34 });
    text(ctx, m.teamName, PAD + 122, y + 129, { font: t.sans, weight: 500, size: 24, color: c("zinc-300"), max: 390 });
    const cells: [string, string, string][] = [["K/D/A", m.kda ?? "–", cream]];
    if (m.rating !== null) cells.push(["RATING", dec2(m.rating), ratingColor(c, m.rating)]);
    if (m.rp !== null) cells.push(["RP", rpText(m.rp), deltaColor(c, m.rp)]);
    const right = IMAGE_WIDTH - PAD - 20;
    const cw = 146;
    cells.forEach(([label, value, color], i) => {
      const x = right - cw * (cells.length - 1 - i) - cw / 2;
      text(ctx, label, x, y + 54, { font: t.sans, weight: 500, size: 22, color: c("zinc-300"), align: "center" });
      text(ctx, value, x, y + 106, { font: t.display, weight: 800, size: 46, color, align: "center", max: cw - 12, min: 30 });
    });
    y += h + 24;
  }

  /* ---------------------------------------------------------------- times */
  // Coluna sem dado confiável não aparece, e as outras encostam na direita.
  const xs = [...COLS];
  const col = {
    rp: data.hasRp ? xs.shift() : undefined,
    rating: data.hasRating ? xs.shift() : undefined,
    kda: data.hasKda ? xs.shift() : undefined,
  };
  const table = (team: ShareTeam, won: boolean) => {
    const h = tableHeight(team);
    const tone = won ? c("vitoria") : c("derrota");
    ctx.save();
    box(ctx, PAD, y, INNER, h, 16);
    ctx.fillStyle = c("zinc-900");
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = alpha(tone, 0.13);
    ctx.fillRect(PAD, y, INNER, TEAM_HEAD);
    ctx.fillStyle = tone;
    ctx.fillRect(PAD, y, 8, h);
    ctx.restore();
    box(ctx, PAD, y, INNER, h, 16);
    ctx.strokeStyle = c("zinc-700");
    ctx.lineWidth = 2;
    ctx.stroke();

    const label = { font: t.sans, weight: 500, size: 24, color: c("zinc-300"), align: "right" as const };
    const status = won ? "VITÓRIA" : "DERROTA";
    const nameWidth = text(ctx, team.name, PAD + 30, y + 44, { font: t.display, weight: 800, size: 38, color: cream, max: 330, min: 28 });
    text(ctx, status, PAD + 30 + nameWidth + 18, y + 43, { font: t.display, size: 26, color: won ? tone : c("derrota-hi"), spacing: 1 });
    if (col.kda) text(ctx, "K/D/A", col.kda, y + 42, label);
    if (col.rating) text(ctx, "Rating", col.rating, y + 42, label);
    if (col.rp) text(ctx, "RP", col.rp, y + 42, label);

    team.players.forEach((p, i) => {
      const top = y + TEAM_HEAD + i * ROW;
      const base = top + 41;
      if (p.mvp) {
        ctx.fillStyle = alpha(gold, 0.12);
        ctx.fillRect(PAD + 8, top, INNER - 9, ROW);
      }
      if (i) {
        ctx.fillStyle = alpha(c("zinc-700"), 0.6);
        ctx.fillRect(PAD + 8, top, INNER - 9, 1.5);
      }
      const nick = text(ctx, p.nickname, PAD + 30, base, { font: t.sans, weight: 500, size: 32, color: cream, max: p.mvp ? 350 : 400, min: 25 });
      if (p.mvp) ctx.drawImage(star, PAD + 30 + nick + 12, top + 14, 30, 30);
      if (col.kda) text(ctx, p.kda ?? "–", col.kda, base, { font: t.display, size: 36, color: cream, align: "right" });
      if (col.rating)
        text(ctx, ratingText(p), col.rating, base, {
          font: t.display, size: 36, align: "right",
          color: p.rating === null ? c("zinc-400") : ratingColor(c, p.rating),
        });
      if (col.rp) text(ctx, rpText(p.rp), col.rp, base, { font: t.display, size: 36, align: "right", color: deltaColor(c, p.rp) });
    });
    y += h;
  };
  table(data.winner, true);
  y += 24;
  table(data.loser, false);

  /* --------------------------------------------------------------- rodapé */
  if (notes.length) {
    y += 16;
    for (const n of notes) {
      y += 34;
      text(ctx, n, PAD, y - 6, { font: t.sans, weight: 500, size: 23, color: c("zinc-300"), max: INNER, min: 18 });
    }
  }
  text(ctx, "RESENHA HUB", PAD, height - 38, { font: t.display, weight: 800, size: 32, color: gold, spacing: 3 });
  text(ctx, "COMPETITIVIDADE E EVOLUÇÃO", IMAGE_WIDTH - PAD, height - 39, { font: t.display, weight: 600, size: 24, color: c("zinc-300"), align: "right", spacing: 5 });

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("a imagem não foi gerada"))), "image/png"),
  );
}

/** Mesma cor do RatingBadge: "text-ok" vira o token "--color-ok". */
const ratingColor = (c: (name: string) => string, v: number) => c(faixaRating(v).texto.replace("text-", ""));
/** Mesma regra do `<Delta>`: verde sobe, vermelho desce. */
const deltaColor = (c: (name: string) => string, v: number | null) =>
  c(v === null || v === 0 ? "zinc-400" : v > 0 ? "vitoria" : "derrota-hi");
