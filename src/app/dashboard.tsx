import Link from "next/link";
import type { ReactNode } from "react";
import { ARROW } from "@/components/data";
import { Icon } from "@/components/icons";
import { LobbyAside, LobbyCard, splitLobbies } from "@/components/lobby-card";
import { LogoMark } from "@/components/logo";
import { PatenteBadge } from "@/components/patente";
import { ButtonLink, Panel } from "@/components/ui";
import { getDb } from "@/db";
import type { CurrentPlayer } from "@/lib/auth";
import { formatLabel } from "@/lib/format";
import type { AnyDb } from "@/lib/lobby-db";
import { activeLobbies } from "@/lib/lobby-list-db";
import { AGENDA, dayLabel, defaultDay } from "@/lib/agenda";
import { agendaSummary } from "@/lib/agenda-db";
import { hasRole, roleLabel } from "@/lib/permissions";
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

const atalhos = [
  { href: "/ranking", titulo: "Ranking", texto: "Quem está no topo" },
  { href: "/partidas", titulo: "Partidas", texto: "Placar e stats" },
  { href: "/temporadas", titulo: "Temporadas", texto: "Tabela da temporada" },
  { href: "/conquistas", titulo: "Conquistas", texto: "Medalhas da galera" },
];

/** Início logado: quem sou eu na Resenha, o que está rolando agora e minhas últimas. */
export async function Dashboard({ me }: { me: CurrentPlayer }) {
  const db = getDb() as AnyDb;
  const agendaDia = defaultDay();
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
  const meus = agenda.filter((h) => h.iVoted).map((h) => `${h.hour}h`);
  const pos = rank.findIndex((r) => r.id === me.id);
  const played = profile?.played ?? 0;
  const wins = profile?.wins ?? 0;
  const streak = profile?.streak ?? 0;
  const last = profile?.matches.slice(0, 5) ?? [];
  // Já vem no playerProfile (mesma consulta): nada novo no pool.
  const t = profile && profile.statMatches > 0 ? profile.totals : null;

  const { main: destaque, others } = splitLobbies(lobbies);

  return (
    <div className="stagger flex flex-col gap-8">
      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        <section className="painel-destaque overflow-hidden bg-[radial-gradient(120%_140%_at_100%_0%,rgb(232_159_26/0.22),transparent_55%),linear-gradient(#1d1710,#110e0a)] p-4 sm:p-6">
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
            <LogoMark
              cup={false}
              className="pointer-events-none absolute -top-8 -right-8 size-56 text-amber-500 opacity-[0.12] sm:size-72"
            />
          )}
          <div className="relative flex flex-col gap-5">
            <div>
              <p className="text-sm text-amber-300">{roleLabel[me.role]}</p>
              <h1 className="text-titulo font-bold wrap-break-word sm:text-heroi">Fala, {me.nickname}!</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                {pat && <PatenteBadge p={pat} mostrarPontos />}
                {streak >= 2 && <span className="text-vitoria">{streak} vitórias seguidas</span>}
                {streak <= -2 && <span className="text-zinc-300">{-streak} derrotas seguidas, bora virar</span>}
              </div>
            </div>
            <dl className="flex flex-wrap justify-between gap-x-3 gap-y-3 sm:gap-x-6">
              <Num label="RP" value={profile && played > 0 ? toRp(profile.rating) : "–"} tone="text-amber-300" />
              <Num label="Rating" value={meuRating ? <RatingBadge value={meuRating.avg} /> : "–"} />
              <Num label="Posição" value={pos >= 0 ? `${pos + 1}º` : "–"} />
              <Num label="Partidas" value={played} />
              <Num label="Vitórias" value={played ? `${Math.round((wins / played) * 100)}%` : "–"} />
            </dl>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-amber-500/25 pt-4">
              <dl aria-label="Suas estatísticas nas partidas" className="flex flex-wrap gap-x-6 gap-y-2">
                <Num small label="K/D" value={fmt(t?.kd, 2)} hint="Abates por morte" />
                <Num small label="ADR" value={fmt(t?.adr, 1)} hint="Dano médio por round" />
                <Num small label="HS" value={fmt(t?.hsPct, 1, "%")} hint="Abates com tiro na cabeça" />
              </dl>
              {!t && <p className="text-meta text-zinc-300">Aparecem depois da primeira partida no servidor.</p>}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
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
                Ver minhas estatísticas e histórico <Icon name="seta" className={`size-4 ${ARROW}`} />
              </Link>
            </div>
          </div>
        </section>

        {destaque ? (
          <LobbyAside r={destaque} />
        ) : (
          <Panel className="flex flex-col items-center justify-center gap-3 text-center">
            <p className="font-display text-xl font-bold uppercase text-cream">Nenhum mix aberto agora.</p>
            {hasRole(me.role, "organizer") ? (
              <ButtonLink href="/lobbies/novo">Criar lobby</ButtonLink>
            ) : (
              <p className="text-sm text-zinc-300">Os organizadores avisam no sininho quando abrir.</p>
            )}
          </Panel>
        )}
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

      {agendaAbertos.length > 0 && (
        <section aria-label="Agenda" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="section-title text-xl">Mix {dayLabel(agendaDia)}</h2>
            <Link href="/agenda" className={verMais}>
              Agenda <Icon name="seta" className={`size-4 ${ARROW}`} />
            </Link>
          </div>
          <Link href="/agenda" className="painel lift flex flex-col gap-3 p-4 hover:border-amber-500">
            <span className="flex items-end gap-1.5" aria-hidden>
              {agendaAbertos.map((h) => {
                const pct = Math.max(6, Math.min(100, (h.count / AGENDA.minPlayers) * 100));
                const ok = h.count >= AGENDA.minPlayers;
                return (
                  <span key={h.hour} className="flex flex-1 flex-col items-center gap-1">
                    <span className="flex h-12 w-full items-end overflow-hidden rounded bg-zinc-800">
                      <span
                        className={`w-full rounded ${ok ? "bg-ok" : h.iVoted ? "bg-amber-400" : "bg-amber-500/60"}`}
                        style={{ height: `${pct}%` }}
                      />
                    </span>
                    <span className={`text-sm tabular-nums ${h.iVoted ? "font-bold text-amber-300" : "text-zinc-300"}`}>
                      {h.hour}h
                    </span>
                  </span>
                );
              })}
            </span>
            <span className="text-sm text-zinc-300">
              {meus.length
                ? `Você marcou ${meus.join(", ")}. Marcar não garante vaga: entre no lobby quando abrir.`
                : "Que horas você pode jogar? Toque para marcar na agenda."}
            </span>
          </Link>
        </section>
      )}

      <nav aria-label="Atalhos" className="painel grid grid-cols-2 gap-px overflow-hidden bg-zinc-700/60 bg-none sm:grid-cols-4">
        {atalhos.map((a) => (
          <Link
            key={a.href}
            href={a.href}
            className="group/seta flex items-center justify-between gap-2 bg-zinc-900 p-4 -outline-offset-2 transition-colors hover:bg-superficie-alta"
          >
            <span className="min-w-0">
              <span className="block font-display text-lg leading-tight font-bold uppercase text-cream">{a.titulo}</span>
              <span className="block text-sm text-zinc-300">{a.texto}</span>
            </span>
            <Icon name="seta" className={`size-4 text-amber-400 ${ARROW}`} />
          </Link>
        ))}
      </nav>
    </div>
  );
}
