/**
 * Busca rápida do cabeçalho: catálogo de páginas, leitura do que a pessoa
 * digitou e destaque do trecho encontrado. Funções puras, sem banco: servem ao
 * navegador e ao servidor. As consultas ficam em search-db.ts.
 */
import { hasRole, type Role } from "./permissions";

/** Menos que isto não vai ao servidor (as páginas aparecem desde a 1ª letra). */
export const MIN_QUERY = 2;
export const MAX_QUERY = 60;
/** Máximo de jogadores e de partidas em cada busca. */
export const GROUP_LIMIT = 5;
/** Espera depois da última tecla antes de consultar. */
export const DEBOUNCE_MS = 250;

export type PlayerHit = {
  href: string;
  nickname: string;
  avatarUrl: string | null;
  /** Função principal e secundária declaradas ("AWPer / Support"). */
  csRoles: string | null;
  played: number;
  wins: number;
};

export type MatchHit = {
  href: string;
  /** Capitães que dão nome aos times: o meu primeiro, se joguei. */
  teams: [string, string];
  score: [number | null, number | null];
  /** Resultado de quem busca; nulo se não jogou. */
  won: boolean | null;
  firstWon: boolean;
  format: "bo1" | "bo3";
  maps: string[];
  mapSlug: string | null;
  /** ISO. */
  finishedAt: string;
  practice: boolean;
  /** Participantes que casaram com a busca, fora os que já dão nome ao time. */
  players: string[];
};

export type SearchResult = { players: PlayerHit[]; matches: MatchHit[] };

/* ---------------------------------------------------------------- texto */

/** Minúsculas e sem acento. */
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Como o texto é comparado: sem acento, maiúscula nem espaço ("S L A Y D E" casa com "slayde"). */
export const squash = (s: string) => fold(s).replace(/\s+/g, "");

export const cleanQuery = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, MAX_QUERY).trim();

export type Piece = { text: string; hit: boolean };

/** Divide o texto nos trechos que casaram com a busca: ela inteira ou, se não achar, cada palavra. */
export function highlight(text: string, query: string): Piece[] {
  // Texto comparável, com a posição de cada letra no original.
  let flat = "";
  const at: number[] = [];
  for (let i = 0; i < text.length; i++)
    for (const c of squash(text[i])) {
      flat += c;
      at.push(i);
    }
  const marked = new Array<boolean>(text.length).fill(false);
  const mark = (term: string) => {
    let found = false;
    for (let i = term ? flat.indexOf(term) : -1; i >= 0; i = flat.indexOf(term, i + term.length)) {
      marked.fill(true, at[i], at[i + term.length - 1] + 1);
      found = true;
    }
    return found;
  };
  if (!mark(squash(query)))
    for (const word of query.split(/\s+/)) if (squash(word).length >= MIN_QUERY) mark(squash(word));

  const pieces: Piece[] = [];
  for (let i = 0; i < text.length; i++) {
    const last = pieces.at(-1);
    if (last?.hit === marked[i]) last.text += text[i];
    else pieces.push({ text: text[i], hit: marked[i] });
  }
  return pieces;
}

/* -------------------------------------------------------------- páginas */

export type SearchPage = { href: string; label: string; hint: string };

/** Só estas páginas entram na busca. Página nova: acrescente aqui, com as palavras que a pessoa usaria. */
const PAGES: (SearchPage & { words: string; min?: Role })[] = [
  { href: "/ranking", label: "Ranking", hint: "Classificação da comunidade", words: "classificacao rp rating pontos posicao top melhores mvp" },
  { href: "/lobbies", label: "Lobbies", hint: "Mixes abertos e em andamento", words: "lobby sala mix jogar fila entrar" },
  { href: "/agenda", label: "Agenda", hint: "Quem pode jogar em cada dia", words: "disponibilidade horario dia votar enquete calendario" },
  { href: "/partidas", label: "Partidas", hint: "Histórico com placar e stats", words: "historico jogos resultados placar demo" },
  { href: "/mapas", label: "Mapas", hint: "Mapas do veto", words: "pool veto" },
  { href: "/comunidade", label: "Comunidade", hint: "TeamSpeak, servidor e grupos", words: "links whatsapp ts teamspeak servidor grupo" },
  { href: "/conquistas", label: "Conquistas", hint: "Medalhas e como ganhar", words: "medalhas trofeus" },
  { href: "/temporadas", label: "Temporadas", hint: "Temporada atual e campeões", words: "season campeao campeoes" },
  { href: "/perfil", label: "Meu perfil", hint: "Seus dados, foto e funções", words: "conta foto nick steamid senha funcoes configuracoes" },
  { href: "/admin", label: "Gerenciamento interno", hint: "Área da organização", words: "admin painel usuarios convites organizador auditoria", min: "organizer" },
];

/** Páginas do papel que casam com a busca: cada palavra começa uma palavra do nome ou das palavras-chave. */
export function searchPages(query: string, role: Role): SearchPage[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const byName = (label: string) => words.every((w) => fold(label).split(" ").some((x) => x.startsWith(w)));
  return PAGES.filter((p) => hasRole(role, p.min ?? "member"))
    .filter((p) => words.every((w) => `${fold(p.label)} ${p.words}`.split(" ").some((x) => x.startsWith(w))))
    .sort((a, b) => Number(byName(b.label)) - Number(byName(a.label)))
    .map(({ href, label, hint }) => ({ href, label, hint }));
}

/* ------------------------------------------------------------- partidas */

export type MatchQuery = {
  /** O texto inteiro, para nick com espaço. */
  phrase: string;
  /** Cada palavra: todas precisam casar com um mapa ou participante. */
  words: string[];
  /** Dias "AAAA-MM-DD" (Brasília), como em HistoryFilters. */
  from?: string;
  to?: string;
  /** Placar em qualquer ordem. */
  score?: [number, number];
};

const MONTHS = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** Ligam as palavras ("Time Bala x Time Cacau") e não identificam nada. */
const FILLER = new Set(["time", "mapa", "partida", "partidas", "dia", "vs", "x", "contra", "de", "do", "da", "em", "no", "na", "e"]);

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const dayInBrasilia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });

/**
 * Separa data e placar do resto: "mirage 21/12" vira mapa + dia. Aceita 21/12,
 * 21/12/2026, 21 de dezembro, dezembro, hoje e ontem; placar 13x9, 13-9 ou 13:9.
 * Sem ano, vale a última vez que a data passou. Nulo se não sobra nada para procurar.
 */
export function parseMatchQuery(query: string, now = new Date()): MatchQuery | null {
  let rest = ` ${fold(query)} `;
  const out: MatchQuery = { phrase: "", words: [] };
  const today = dayInBrasilia.format(now);
  const take = (re: RegExp) => {
    const m = rest.match(re);
    if (m) rest = rest.replace(re, " ");
    return m;
  };
  /** Dia, ou mês inteiro se `d` for nulo. */
  const setDate = (d: number | null, m: number, year?: string) => {
    let y = year ? Number(year.length === 2 ? `20${year}` : year) : Number(today.slice(0, 4));
    if (!year && iso(y, m, d ?? 1) > today) y--;
    out.from = iso(y, m, d ?? 1);
    out.to = iso(y, m, d ?? lastDay(y, m));
  };
  const valid = (d: number, m: number, year?: string) =>
    m >= 1 && m <= 12 && d >= 1 && d <= lastDay(Number(year && year.length === 4 ? year : 2024), m);

  const numeric = rest.match(/\s(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?=\s)/);
  const named = rest.match(new RegExp(`\\s(\\d{1,2}) (?:de )?(${MONTHS.map((m) => `${m}|${m.slice(0, 3)}`).join("|")})(?: (?:de )?(\\d{4}))?(?=\\s)`));
  const month = rest.match(new RegExp(`\\s(${MONTHS.join("|")})(?: (?:de )?(\\d{4}))?(?=\\s)`));
  const monthNumber = (name: string) => MONTHS.findIndex((m) => m.startsWith(name)) + 1;
  if (numeric && valid(Number(numeric[1]), Number(numeric[2]), numeric[3])) {
    setDate(Number(numeric[1]), Number(numeric[2]), numeric[3]);
    rest = rest.replace(numeric[0], " ");
  } else if (named && valid(Number(named[1]), monthNumber(named[2]), named[3])) {
    setDate(Number(named[1]), monthNumber(named[2]), named[3]);
    rest = rest.replace(named[0], " ");
  } else if (month && (month[1] !== "marco" || /março/i.test(query.normalize("NFC")))) {
    // "marco" sem cedilha é mais provável que seja um nick.
    setDate(null, monthNumber(month[1]), month[2]);
    rest = rest.replace(month[0], " ");
  } else if (take(/\shoje(?=\s)/)) {
    out.from = out.to = today;
  } else if (take(/\sontem(?=\s)/)) {
    out.from = out.to = dayInBrasilia.format(new Date(now.getTime() - 86_400_000));
  }

  const score = take(/\s(\d{1,2}) ?[x:-] ?(\d{1,2})(?=\s)/);
  if (score) out.score = [Number(score[1]), Number(score[2])];

  const words = rest.split(/\s+/).filter((w) => w && !FILLER.has(w));
  out.phrase = words.join("");
  // Palavra de uma letra casaria com quase tudo: só vale dentro do texto inteiro.
  out.words = words.filter((w) => w.length >= MIN_QUERY).slice(0, 6);
  if (out.phrase.length < MIN_QUERY) {
    // Sobrou uma letra solta ("mirage" ainda não digitado): espera o resto.
    if (out.phrase || (!out.from && !out.score)) return null;
  }
  return out;
}
