/**
 * Faixa do mix ao vivo: o que ela diz em cada etapa. Só texto e escolha, sem banco,
 * para dar para testar. Quem lê o banco é `faixa-db.ts`; quem desenha é
 * `components/faixa-do-mix.tsx`.
 */
import type { LobbyStatus } from "./lobby";
import type { Team } from "./veto";
import { timeBR } from "./format";

/** A faixa de um lobby com horário aparece a partir daqui; antes disso ela só ocuparia a tela. */
export const ANTES_MS = 3 * 60 * 60_000;
/** Lobby esquecido (ninguém encerrou) deixa de seguir a pessoa. Mesma conta do check-in pausado. */
export const ESQUECIDO_MS = 5 * 60 * 60_000;
/** Por quanto tempo o resultado fica na faixa. */
export const RESULTADO_MS = 10 * 60_000;

export type Etapa = "vagas" | "fila" | "lotado" | "checkin" | "pronto" | "times" | "draft" | "veto" | "jogo" | "fim";

export type Faixa = {
  lobbyId: string;
  matchId: string | null;
  href: string;
  etapa: Etapa;
  /** Linha pequena de cima. */
  rotulo: string;
  /** O que importa agora, legível de relance. */
  titulo: string;
  /** Contagem que vem depois do título (ISO). */
  prazo?: string;
  /** Barra de 10 traços. */
  barra?: { cheios: number; total: number };
  /** O próximo passo é da pessoa: o botão ganha destaque. */
  acao?: string;
  /** O botão confirma presença ali mesmo, sem sair da página. */
  confirmar?: boolean;
  tom?: "vitoria" | "derrota";
};

export type DadosFaixa = {
  lobby: {
    id: string;
    status: LobbyStatus;
    maxPlayers: number;
    practice: boolean;
    scheduledAt: Date | null;
    createdAt: Date;
  };
  confirmados: number;
  prontos: number;
  eu: {
    /** Posição na fila de espera (1 = próximo a entrar); null = está no lobby. */
    fila: number | null;
    pronto: boolean;
    prazo: Date | null;
    team: Team | null;
    capitao: Team | null;
  };
  /** Só com o lobby lotado e sem partida. */
  checkin?: { aberto: boolean; abreEm: Date | null; pausado: boolean };
  match?: {
    id: string;
    liberada: boolean;
    placar: { A: number; B: number } | null;
    vencedor: Team | null;
    encerradaEm: Date | null;
  } | null;
  draft?: { fase: "parity" | "picking" | "done"; vez: Team | null; escolheu: { A: boolean; B: boolean } } | null;
  veto?: { vez: Team | null; prazo: Date | null } | null;
  /** Apelido dos capitães. */
  capitaes?: { A: string | null; B: string | null };
};

const inicio = (l: DadosFaixa["lobby"]) => (l.scheduledAt ?? l.createdAt).getTime();

/** Vale seguir a pessoa com este lobby agora? */
export function valeSeguir(d: DadosFaixa, agora: Date): boolean {
  const { status } = d.lobby;
  const t = agora.getTime();
  if (status === "finished") {
    const fim = d.match?.encerradaEm?.getTime();
    return !!d.eu.team && fim !== undefined && t - fim < RESULTADO_MS;
  }
  if (status === "cancelled") return false;
  if (t - inicio(d.lobby) > ESQUECIDO_MS) return false;
  if (status === "open" || status === "full") return inicio(d.lobby) - t <= ANTES_MS;
  // Times, veto e jogo: quem ficou na fila não joga esta.
  return d.eu.fila === null;
}

/** Mais perto do jogo ganha: quem está em dois lobbies vê o mais urgente. */
const PESO: Record<LobbyStatus, number> = { live: 0, veto: 1, balancing: 2, full: 3, open: 4, finished: 5, cancelled: 6 };

export function escolherLobby(lista: DadosFaixa[], agora: Date): DadosFaixa | null {
  return (
    lista
      .filter((d) => valeSeguir(d, agora))
      .sort(
        (a, b) =>
          PESO[a.lobby.status] - PESO[b.lobby.status] ||
          Number(a.eu.fila !== null) - Number(b.eu.fila !== null) ||
          inicio(a.lobby) - inicio(b.lobby),
      )[0] ?? null
  );
}

export function montarFaixa(d: DadosFaixa, agora: Date): Faixa {
  const { lobby, eu, match } = d;
  const mix = lobby.practice ? "Seu treino" : "Seu mix";
  const base = {
    lobbyId: lobby.id,
    matchId: match?.id ?? null,
    href: `/lobbies/${lobby.id}`,
  };
  const vagas = { cheios: d.confirmados, total: lobby.maxPlayers };
  const nome = (t: Team | null) => (t && d.capitaes?.[t]) || "capitão";
  const minha = (t: Team | null) => !!t && t === eu.capitao;
  /** Prazo vencido não fica parado em 0:00: quem aplica é a página do lobby. */
  const contagem = (x: Date | null | undefined) => (x && x > agora ? x.toISOString() : undefined);

  if (lobby.status === "finished" && match) {
    const p = placarMeu(d);
    const ganhou = match.vencedor && match.vencedor === eu.team;
    return {
      ...base,
      href: `/partidas/${match.id}`,
      etapa: "fim",
      rotulo: "Partida encerrada",
      titulo: `${!match.vencedor ? "Empate" : ganhou ? "Vitória" : "Derrota"}${p ? ` ${p}` : ""}`,
      tom: match.vencedor ? (ganhou ? "vitoria" : "derrota") : undefined,
      acao: "Resultado",
    };
  }
  if (lobby.status === "live") {
    if (!match?.liberada) return { ...base, etapa: "jogo", rotulo: `${mix}, mapa definido`, titulo: "Partida já vai abrir" };
    const p = placarMeu(d);
    return {
      ...base,
      href: `/partidas/${match.id}`,
      etapa: "jogo",
      rotulo: p ? `${mix} ao vivo` : mix,
      titulo: p ?? "Partida liberada",
      acao: p ? undefined : "Abrir",
    };
  }
  if (lobby.status === "veto") {
    const vez = d.veto?.vez ?? null;
    if (minha(vez))
      return { ...base, etapa: "veto", rotulo: `${mix}, veto de mapas`, titulo: "Sua vez", prazo: contagem(d.veto?.prazo), acao: "Vetar" };
    return { ...base, etapa: "veto", rotulo: `${mix}, veto de mapas`, titulo: vez ? `Vez de ${nome(vez)}` : "Escolhendo o mapa" };
  }
  if (lobby.status === "balancing") {
    const dr = d.draft;
    if (!dr) return { ...base, etapa: "times", rotulo: mix, titulo: "Montando os times" };
    if (dr.fase === "parity") {
      const falto = !!eu.capitao && !dr.escolheu[eu.capitao];
      return {
        ...base,
        etapa: "draft",
        rotulo: `${mix}, par ou ímpar`,
        titulo: falto ? "Escolha seu número" : "Quem escolhe primeiro?",
        acao: falto ? "Escolher" : undefined,
      };
    }
    if (dr.fase === "done") return { ...base, etapa: "times", rotulo: mix, titulo: "Times completos" };
    return minha(dr.vez)
      ? { ...base, etapa: "draft", rotulo: `${mix}, draft`, titulo: "Sua vez de escolher", acao: "Escolher" }
      : { ...base, etapa: "draft", rotulo: `${mix}, draft`, titulo: `Vez de ${nome(dr.vez)}` };
  }

  // Aberto ou lotado.
  const hora = lobby.scheduledAt ? `, às ${timeBR.format(lobby.scheduledAt)}` : "";
  if (eu.fila !== null)
    return {
      ...base,
      etapa: "fila",
      rotulo: `${mix}${hora}`,
      titulo: eu.fila === 1 ? "Você é o próximo da fila" : `Você é o ${eu.fila}º da fila`,
    };
  if (lobby.status === "open" || !d.checkin)
    return { ...base, etapa: "vagas", rotulo: `${mix}${hora}`, titulo: `${d.confirmados} de ${lobby.maxPlayers} jogadores`, barra: vagas };
  const { aberto, abreEm, pausado } = d.checkin;
  if (!aberto)
    return { ...base, etapa: "lotado", rotulo: `${mix} lotou`, titulo: "Check-in abre em", prazo: contagem(abreEm) };
  const barra = { cheios: d.prontos, total: lobby.maxPlayers };
  const rotulo = `${mix}, ${d.prontos} de ${lobby.maxPlayers} prontos`;
  if (!eu.pronto) {
    const prazo = pausado ? undefined : contagem(eu.prazo);
    return { ...base, etapa: "checkin", rotulo, titulo: prazo ? "Confirme em" : "Vai jogar?", prazo, barra, acao: "Confirmar", confirmar: true };
  }
  return {
    ...base,
    etapa: "pronto",
    rotulo,
    titulo: d.prontos >= lobby.maxPlayers ? "Todo mundo pronto" : "Presença confirmada",
    barra,
  };
}

/** Placar com o time da pessoa na frente. */
function placarMeu(d: DadosFaixa): string | null {
  const p = d.match?.placar;
  if (!p) return null;
  return d.eu.team === "B" ? `${p.B} a ${p.A}` : `${p.A} a ${p.B}`;
}

/** Fechar vale até a etapa mudar ou chegar a vez da pessoa: o check-in abrindo traz a faixa de volta. */
export const chaveFechada = (f: Pick<Faixa, "lobbyId" | "etapa" | "acao">) => `${f.lobbyId}:${f.etapa}${f.acao ? ":vez" : ""}`;

/** Na página do próprio lobby ou da própria partida a faixa não diz nada de novo. */
export function naPaginaDoMix(f: Pick<Faixa, "lobbyId" | "matchId">, path: string): boolean {
  return path === `/lobbies/${f.lobbyId}` || path.startsWith(`/lobbies/${f.lobbyId}/`) || (!!f.matchId && path === `/partidas/${f.matchId}`);
}
