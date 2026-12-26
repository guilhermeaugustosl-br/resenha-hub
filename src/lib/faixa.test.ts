import { describe, expect, it } from "vitest";
import { chaveFechada, escolherLobby, montarFaixa, naPaginaDoMix, type DadosFaixa } from "./faixa";

const agora = new Date("2026-12-25T22:00:00Z"); // 19:00 em São Paulo
const em = (min: number) => new Date(agora.getTime() + min * 60_000);

type Mudanca = Partial<Omit<DadosFaixa, "lobby" | "eu">> & { lobby?: Partial<DadosFaixa["lobby"]>; eu?: Partial<DadosFaixa["eu"]> };
const dados = ({ lobby, eu, ...resto }: Mudanca = {}): DadosFaixa => ({
  lobby: { id: "L", status: "open", maxPlayers: 10, practice: false, scheduledAt: null, createdAt: em(-10), ...lobby },
  confirmados: 7,
  prontos: 0,
  eu: { fila: null, pronto: false, prazo: null, team: null, capitao: null, ...eu },
  ...resto,
});
const faixa = (m: Mudanca) => montarFaixa(dados(m), agora);
const match = (x: Partial<NonNullable<DadosFaixa["match"]>> = {}) => ({ id: "M", liberada: true, placar: null, vencedor: null, encerradaEm: null, ...x });

describe("montarFaixa", () => {
  it("vagas, com o horário de São Paulo", () => {
    expect(faixa({ lobby: { scheduledAt: em(60) } })).toMatchObject({
      etapa: "vagas",
      rotulo: "Seu mix, às 20:00",
      titulo: "7 de 10 jogadores",
      barra: { cheios: 7, total: 10 },
      href: "/lobbies/L",
    });
    expect(faixa({ lobby: { practice: true } }).rotulo).toBe("Seu treino");
  });

  it("fila de espera", () => {
    expect(faixa({ eu: { fila: 1 } }).titulo).toBe("Você é o próximo da fila");
    expect(faixa({ lobby: { status: "full" }, eu: { fila: 3 } })).toMatchObject({ etapa: "fila", titulo: "Você é o 3º da fila" });
  });

  it("check-in: ainda fechado, aberto, pausado, vencido e confirmado", () => {
    const full = { status: "full" as const };
    expect(faixa({ lobby: full, checkin: { aberto: false, abreEm: em(5), pausado: false } })).toMatchObject({ etapa: "lotado", prazo: em(5).toISOString() });
    const aberto = { aberto: true, abreEm: null, pausado: false };
    expect(faixa({ lobby: full, checkin: aberto, prontos: 6, eu: { prazo: em(4) } })).toMatchObject({
      etapa: "checkin",
      rotulo: "Seu mix, 6 de 10 prontos",
      titulo: "Confirme em",
      prazo: em(4).toISOString(),
      confirmar: true,
      barra: { cheios: 6 },
    });
    for (const x of [faixa({ lobby: full, checkin: { ...aberto, pausado: true }, eu: { prazo: em(4) } }), faixa({ lobby: full, checkin: aberto, eu: { prazo: em(-1) } })]) {
      expect(x).toMatchObject({ titulo: "Vai jogar?", confirmar: true });
      expect(x.prazo).toBeUndefined();
    }
    expect(faixa({ lobby: full, checkin: aberto, prontos: 7, eu: { pronto: true } })).toMatchObject({ etapa: "pronto", titulo: "Presença confirmada" });
    expect(faixa({ lobby: full, checkin: aberto, prontos: 10, eu: { pronto: true } }).titulo).toBe("Todo mundo pronto");
  });

  it("draft e veto: só chama quem é o capitão da vez", () => {
    const draft = { fase: "picking" as const, vez: "A" as const, escolheu: { A: true, B: true } };
    const base = { lobby: { status: "balancing" as const }, match: match(), capitaes: { A: "Bala", B: "Zé" }, draft };
    expect(faixa({ ...base, eu: { capitao: "A" } })).toMatchObject({ titulo: "Sua vez de escolher", acao: "Escolher" });
    expect(faixa({ ...base, eu: { capitao: "B" } })).toMatchObject({ titulo: "Vez de Bala" });
    expect(faixa({ ...base, eu: { capitao: "B" } }).acao).toBeUndefined();
    const parity = { ...draft, fase: "parity" as const, vez: null, escolheu: { A: true, B: false } };
    expect(faixa({ ...base, draft: parity, eu: { capitao: "A" } }).acao).toBeUndefined();
    expect(faixa({ ...base, draft: parity, eu: { capitao: "B" } }).titulo).toBe("Escolha seu número");
    const veto = { ...base, draft: null, lobby: { status: "veto" as const }, veto: { vez: "B" as const, prazo: em(1) } };
    expect(faixa({ ...veto, eu: { capitao: "B" } })).toMatchObject({ titulo: "Sua vez", prazo: em(1).toISOString() });
    expect(faixa(veto)).toMatchObject({ titulo: "Vez de Zé" });
  });

  it("jogo e fim: placar com o time da pessoa na frente", () => {
    const live = { lobby: { status: "live" as const } };
    expect(faixa({ ...live, match: match({ liberada: false }) })).toMatchObject({ href: "/lobbies/L" });
    expect(faixa({ ...live, match: match() })).toMatchObject({ titulo: "Partida liberada", acao: "Abrir", href: "/partidas/M" });
    expect(faixa({ ...live, eu: { team: "B" }, match: match({ placar: { A: 5, B: 8 } }) })).toMatchObject({ titulo: "8 a 5" });
    const fim = (team: "A" | "B", vencedor: "A" | null) =>
      faixa({ lobby: { status: "finished" }, eu: { team }, match: match({ placar: { A: 13, B: 9 }, vencedor, encerradaEm: em(-1) }) });
    expect(fim("A", "A")).toMatchObject({ titulo: "Vitória 13 a 9", tom: "vitoria" });
    expect(fim("B", "A")).toMatchObject({ titulo: "Derrota 9 a 13", tom: "derrota" });
    expect(fim("A", null).titulo).toBe("Empate 13 a 9");
  });
});

describe("escolherLobby", () => {
  it("o mais perto do jogo ganha; na fila perde", () => {
    const aberto = dados({ lobby: { id: "aberto" } });
    const veto = dados({ lobby: { id: "veto", status: "veto" } });
    expect(escolherLobby([aberto, veto], agora)?.lobby.id).toBe("veto");
    expect(escolherLobby([dados({ lobby: { id: "fila" }, eu: { fila: 1 } }), aberto], agora)?.lobby.id).toBe("aberto");
  });

  it("tem começo e fim: longe demais, esquecido, cancelado ou resultado antigo não aparece", () => {
    const some = (m: Mudanca) => expect(escolherLobby([dados(m)], agora)).toBeNull();
    some({ lobby: { scheduledAt: em(181) } });
    some({ lobby: { createdAt: em(-301) } });
    some({ lobby: { status: "cancelled" } });
    some({ lobby: { status: "live" }, eu: { fila: 1 } });
    some({ lobby: { status: "finished" }, eu: { team: "A" }, match: match({ encerradaEm: em(-10) }) });
    expect(escolherLobby([dados({ lobby: { scheduledAt: em(180) } })], agora)).not.toBeNull();
    // Resultado de um mix que começou há muito tempo ainda aparece.
    expect(escolherLobby([dados({ lobby: { status: "finished", createdAt: em(-400) }, eu: { team: "A" }, match: match({ encerradaEm: em(-9) }) })], agora)).not.toBeNull();
  });
});

it("fechar vale até a etapa mudar ou chegar a vez da pessoa", () => {
  const f = { lobbyId: "L", etapa: "veto" as const };
  expect(chaveFechada(f)).not.toBe(chaveFechada({ ...f, acao: "Vetar" }));
  expect(chaveFechada(f)).not.toBe(chaveFechada({ ...f, etapa: "jogo" }));
});

it("some na página do próprio mix", () => {
  const f = { lobbyId: "L", matchId: "M" };
  expect(["/lobbies/L", "/partidas/M"].every((p) => naPaginaDoMix(f, p))).toBe(true);
  expect(["/lobbies", "/lobbies/L2", "/partidas/X", "/"].some((p) => naPaginaDoMix(f, p))).toBe(false);
});
