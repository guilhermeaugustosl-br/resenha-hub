import Link from "next/link";
import type { ReactNode } from "react";
import { ARROW } from "@/components/data";
import { Icon } from "@/components/icons";
import { LobbyCard, LobbyFeature, splitLobbies } from "@/components/lobby-card";
import { LogoMark } from "@/components/logo";
import { PatenteBadge } from "@/components/patente";
import { ButtonLink, Panel } from "@/components/ui";
import { getDb } from "@/db";
import type { CurrentPlayer } from "@/lib/auth";
import { formatLabel } from "@/lib/format";
import type { AnyDb } from "@/lib/lobby-db";
import { activeLobbies } from "@/lib/lobby-list-db";
import { AGENDA, addDays, agendaHours, agendaHref, brNow, canVote, dayLabel, hoursText } from "@/lib/agenda";
import { agendaSummary, type AgendaSummaryHour } from "@/lib/agenda-db";
import { hasRole } from "@/lib/permissions";
import { patenteDe } from "@/lib/patentes-db";
import { PATENTES_VISIVEIS } from "@/lib/patentes";
import { ranking } from "@/lib/ranking-db";
import { matchAwards, playerProfile } from "@/lib/stats-db";
import { RatingBadge } from "@/components/rating-badge";
import { toRp } from "@/lib/balance";

const fmt = (x: number | null | undefined, casas: number, sufixo = "") =>
  x == null ? "–" : `${x.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas })}${sufixo}`;

function Num({ label, value, hint, tone = "text-cream", small }: { label: string; value: ReactNode; hint?: string; tone?: string; small?: boolean }) {
  return (
    <div title={hint} className={small ? "flex items-baseline gap-2" : undefined}>
      <dt className="text-meta text-zinc-300 sm:text-sm">{label}</dt>
      <dd className={`font-display font-bold tabular-nums ${small ? "text-xl leading-none" : "text-2xl leading-tight sm:text-[1.75rem]"} ${tone}`}>{value}</dd>
    </div>
  );
}

const verMais = "group/seta inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-amber-300 hover:text-amber-200";

/** O dia que vale mostrar: no fim da noite sobra um horário ou dois de hoje, e o que ajuda é amanhã. */
function diaDaAgenda() {
  const { day } = brNow();
  return agendaHours().filter((hour) => canVote({ day, hour })).length >= 3 ? day : addDays(day, 1);
}

/** Quantas pessoas marcaram cada horário. `numeros` escreve a contagem em cima da barra. */
function Horarios({ horas, numeros }: { horas: AgendaSummaryHour[]; numeros?: boolean }) {
  return (
    <span className="flex items-end gap-1.5" aria-hidden>
      {horas.map((h) => {
        const pct = Math.max(6, Math.min(100, (h.count / AGENDA.minPlayers) * 100));
        const ok = h.count >= AGENDA.minPlayers;
        return (
          <span key={h.hour} className="flex flex-1 flex-col items-center gap-1">
            {numeros && <span className="font-display text-lg leading-none font-bold tabular-nums text-cream">{h.count}</span>}
            <span className="flex h-12 w-full items-end overflow-hidden rounded bg-zinc-800">
              <span
                className={`w-full rounded ${ok ? "bg-ok" : h.iVoted ? "bg-amber-400" : "bg-amber-500/60"}`}
                style={{ height: `${pct}%` }}
              />
            </span>
            <span className={`text-sm tabular-nums ${h.iVoted ? "font-bold text-amber-300" : "text-zinc-300"}`}>{h.hour}h</span>
          </span>
        );
      })}
    </span>
  );
}

/** Início logado: o mix de agora primeiro (sem lobby, a agenda no lugar), depois eu na Resenha. */
export async function Dashboard({ me }: { me: CurrentPlayer }) {
  const db = getDb() as AnyDb;
  const agendaDia = diaDaAgenda();
  const [profile, pat, rank, lobbies, awards] = await Promise.all([
    playerProfile(db, me.id),
    PATENTES_VISIVEIS ? patenteDe(db, me.id).catch(() => null) : null,
    ranking(db),
    activeLobbies(db, me.id),
    matchAwards(db, { playerId: me.id }).catch(() => null),
  ]);
  const meuRating = awards?.rating.get(me.id) ?? null;
  const foto = profile?.avatarUrl ?? null;
  // Depois das outras (não em paralelo) e numa consulta só: o pool é pequeno.
  const agenda = await agendaSummary(db, agendaDia, me.id).catch(() => []);
  const agendaAbertos = agenda.filter((h) => h.open);
  const meus = hoursText(agenda.filter((h) => h.iVoted).map((h) => h.hour));
  const pos = rank.findIndex((r) => r.id === me.id);
  const played = profile?.played ?? 0;
  const wins = profile?.wins ?? 0;
  const streak = profile?.streak ?? 0;
  const last = profile?.matches.slice(0, 5) ?? [];
  // Já vem no playerProfile (mesma consulta): nada novo no pool.
  const t = profile && profile.statMatches > 0 ? profile.totals : null;

  const { main: destaque, others } = splitLobbies(lobbies);

  const resumo = (
    <section id="seu-resumo" aria-label="Seu resumo" className="painel relative overflow-hidden p-4 sm:p-6">
      {foto ? (
        // Foto do jogador "sombreada" no fundo do card, sumindo para a esquerda.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={foto}
          alt=""
          aria-hidden
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-y-0 right-0 h-full w-3/4 object-cover opacity-35 grayscale-[35%] [mask-image:linear-gradient(to_left,black_15%,transparent_95%)] sm:w-2/3"
        />
      ) : (
        <LogoMark cup={false} className="pointer-events-none absolute -top-8 -right-8 size-56 text-amber-500 opacity-[0.12]" />
      )}
      <div className="relative flex h-full flex-col justify-between gap-3 sm:gap-4">
        <dl className="flex flex-wrap justify-between gap-x-3 gap-y-3">
          <Num label="RP" value={profile && played > 0 ? toRp(profile.rating) : "–"} tone="text-amber-300" />
          <Num label="Rating" value={meuRating ? <RatingBadge value={meuRating.avg} /> : "–"} />
          <Num label="Posição" value={pos >= 0 ? `${pos + 1}º` : "–"} />
          <Num label="Partidas" value={played} />
          <Num label="Vitórias" value={played ? `${Math.round((wins / played) * 100)}%` : "–"} />
        </dl>
        {/* No celular ficam só na página de estatísticas: aqui o assunto é o mix. */}
        {t && (
          <dl aria-label="Suas estatísticas nas partidas" className="hidden flex-wrap gap-x-6 gap-y-2 sm:flex">
            <Num small label="K/D" value={fmt(t.kd, 2)} hint="Abates por morte" />
            <Num small label="ADR" value={fmt(t.adr, 1)} hint="Dano médio por round" />
            <Num small label="HS" value={fmt(t.hsPct, 1, "%")} hint="Abates com tiro na cabeça" />
          </dl>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          {last.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-sm text-zinc-300">Últimas</span>
              <ol className="flex gap-1">
                {last.map((m) => (
                  <li key={m.matchId}>
                    <Link
                      href={`/partidas/${m.matchId}`}
                      title={`${m.won ? "Vitória" : "Derrota"} · ${formatLabel[m.format]}`}
                      className={`relative flex size-7 items-center justify-center rounded font-display text-sm font-bold text-zinc-950 after:absolute after:-inset-x-0.5 after:-inset-y-2 ${
                        m.won ? "bg-vitoria" : "bg-derrota-hi"
                      }`}
                    >
                      {m.won ? "V" : "D"}
                    </Link>
                  </li>
                ))}
              </ol>
            </div>
          )}
          <Link href={`/jogadores/${me.id}`} className={verMais}>
            Ver estatísticas e histórico <Icon name="seta" className={`size-4 ${ARROW}`} />
          </Link>
        </div>
      </div>
    </section>
  );

  return (
    <div className="stagger flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h1 className="text-2xl leading-tight font-bold wrap-break-word sm:text-titulo">Fala, {me.nickname}!</h1>
        {pat && <PatenteBadge p={pat} mostrarPontos />}
        {streak >= 2 && <span className="text-sm text-vitoria">{streak} vitórias seguidas</span>}
        {streak <= -2 && <span className="text-sm text-zinc-300">{-streak} derrotas seguidas, bora virar</span>}
      </div>

      {!me.steamId64 && (
        <section
          aria-label="Falta o SteamID64"
          className="flex flex-col gap-3 rounded-cartao border border-amber-500/40 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <p className="font-bold text-amber-300">Falta seu SteamID64</p>
            <p className="text-sm text-zinc-300">Sem ele o servidor não te deixa entrar na partida. Leva 1 minuto.</p>
          </div>
          <ButtonLink href="/bem-vindo" className="shrink-0 self-start sm:self-auto">
            Colar meu SteamID
          </ButtonLink>
        </section>
      )}

      {destaque ? (
        <LobbyFeature r={destaque} />
      ) : (
        <Panel destaque aria-labelledby="sem-lobby" className="flex flex-col gap-5">
          <div>
            <p className="text-sm text-amber-300">Nenhum lobby aberto agora</p>
            <h2 id="sem-lobby" className="mt-1 text-[1.75rem] leading-tight font-bold sm:text-titulo">
              {meus ? `Você marcou ${meus} ${dayLabel(agendaDia)}` : `Que horas você pode jogar ${dayLabel(agendaDia)}?`}
            </h2>
            <p className="mt-1 max-w-prose text-sm text-zinc-300">
              {meus
                ? "Se um organizador abrir o lobby em um desses horários, você recebe um aviso no sininho."
                : `Marque na agenda. Com ${AGENDA.minPlayers} pessoas no mesmo horário, um organizador pode abrir o lobby.`}
            </p>
          </div>
          {agendaAbertos.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-zinc-300">Quantos já marcaram cada horário</p>
              <Horarios horas={agendaAbertos} numeros />
              <p className="sr-only">{agendaAbertos.map((h) => `${h.hour}h: ${h.count}`).join(", ")}</p>
            </div>
          )}
          <div className="flex flex-col gap-3 sm:flex-row">
            <ButtonLink href={agendaHref(agendaDia)}>{meus ? "Mudar meus horários" : "Marcar meus horários"}</ButtonLink>
            {hasRole(me.role, "organizer") && (
              <ButtonLink href="/lobbies/novo" variant="secundario">
                Criar lobby
              </ButtonLink>
            )}
          </div>
        </Panel>
      )}

      {destaque && agendaAbertos.length > 0 ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Link href={agendaHref(agendaDia)} className="group/seta painel lift flex flex-col justify-between gap-3 p-4 hover:border-amber-500 sm:p-6">
            <span className="flex items-center justify-between gap-3">
              <span className="section-title text-xl">Mix {dayLabel(agendaDia)}</span>
              <span className="inline-flex items-center gap-1 text-sm font-semibold text-amber-300">
                Agenda <Icon name="seta" className={`size-4 ${ARROW}`} />
              </span>
            </span>
            <Horarios horas={agendaAbertos} />
            <span className="text-sm text-zinc-300">
              {meus
                ? `Você marcou ${meus}. Marcar não garante vaga: entre no lobby quando abrir.`
                : "Que horas você pode jogar? Toque para marcar na agenda."}
            </span>
          </Link>
          {resumo}
        </div>
      ) : (
        resumo
      )}

      {others.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="section-title text-xl">Lobbies agora</h2>
            <Link href="/lobbies" className={verMais}>
              Ver todos <Icon name="seta" className={`size-4 ${ARROW}`} />
            </Link>
          </div>
          <ul className="stagger grid gap-4 md:grid-cols-2">
            {others.slice(0, 4).map((r) => (
              <li key={r.id}>
                <LobbyCard r={r} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
