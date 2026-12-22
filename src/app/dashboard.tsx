import Link from "next/link";
import { LobbyCard } from "@/components/lobby-card";
import { LogoMark } from "@/components/logo";
import { PatenteBadge } from "@/components/patente";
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

function Mini({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="flex items-baseline gap-1.5" title={hint}>
      <span className="eyebrow text-zinc-500">{label}</span>
      <span className="font-display text-lg leading-none font-bold tabular-nums text-cream">{value}</span>
    </div>
  );
}

function Big({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex flex-col">
      <span className="eyebrow text-zinc-500">{label}</span>
      <span className={`font-display text-3xl leading-tight font-bold tabular-nums ${accent ? "text-amber-400" : "text-cream"}`}>
        {value}
      </span>
    </div>
  );
}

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
    activeLobbies(db, me.id, 4),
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

  return (
    <div className="stagger flex flex-col gap-8">
      <section className="relative overflow-hidden rounded-2xl border border-amber-500/30 bg-[radial-gradient(120%_140%_at_100%_0%,rgb(232_159_26/0.22),transparent_55%),linear-gradient(180deg,#1d1710,#110e0a)] p-5 sm:p-7">
        {foto ? (
          // Foto do jogador "sombreada" no fundo do card, sumindo para a esquerda e para baixo.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={foto}
            alt=""
            aria-hidden
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-y-0 right-0 h-full w-2/3 object-cover opacity-30 grayscale-[35%] [mask-image:linear-gradient(to_left,black_15%,transparent_95%)] sm:w-1/2"
          />
        ) : (
          <LogoMark
            cup={false}
            className="pointer-events-none absolute -top-10 -right-10 size-56 text-amber-500 opacity-[0.09] sm:size-72"
          />
        )}
        <div className="relative flex flex-col gap-5">
          <div>
            <p className="eyebrow text-amber-500">{roleLabel[me.role]}</p>
            <h1 className="text-4xl leading-none font-bold sm:text-5xl">Fala, {me.nickname}!</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              {pat && <PatenteBadge p={pat} mostrarPontos />}
              {streak >= 2 && <span className="text-emerald-400">🔥 {streak} vitórias seguidas</span>}
              {streak <= -2 && <span className="text-zinc-400">{-streak} derrotas seguidas, bora virar</span>}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            <Big label="RP" value={profile && played > 0 ? String(toRp(profile.rating)) : "–"} accent />
            <div className="flex flex-col">
              <span className="eyebrow text-zinc-500">Rating</span>
              <span className="mt-1 flex items-center gap-2">
                {meuRating ? <RatingBadge value={meuRating.avg} /> : <span className="font-display text-3xl font-bold text-cream">–</span>}
              </span>
            </div>
            <Big label="Posição" value={pos >= 0 ? `#${pos + 1}` : "–"} />
            <Big label="Partidas" value={String(played)} />
            <Big label="Vitórias" value={played ? `${Math.round((wins / played) * 100)}%` : "–"} />
          </div>
          <div
            aria-label="Suas estatísticas nas partidas"
            className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-amber-500/20 pt-3"
          >
            <Mini label="K/D" value={fmt(t?.kd, 2)} hint="Abates por morte" />
            <Mini label="ADR" value={fmt(t?.adr, 1)} hint="Dano médio por round" />
            <Mini label="HS" value={fmt(t?.hsPct, 1, "%")} hint="Abates com tiro na cabeça" />
            {!t && <span className="text-xs text-zinc-500">Aparecem depois da primeira partida no servidor.</span>}
          </div>
          {last.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="eyebrow text-zinc-500">Últimas</span>
              <ol className="flex gap-1">
                {last.map((m) => (
                  <li key={m.matchId}>
                    <Link
                      href={`/partidas/${m.matchId}`}
                      title={`${m.won ? "Vitória" : "Derrota"} · ${formatLabel[m.format]}`}
                      className={`flex size-7 items-center justify-center rounded font-display text-sm font-bold ${
                        m.won ? "bg-emerald-500/20 text-emerald-300" : "bg-red-500/15 text-red-300"
                      }`}
                    >
                      {m.won ? "V" : "D"}
                    </Link>
                  </li>
                ))}
              </ol>
            </div>
          )}
          <Link
            href={`/jogadores/${me.id}`}
            className="btn self-start rounded-md border border-amber-500/40 px-4 py-2 text-sm font-semibold text-amber-300 hover:border-amber-400 hover:bg-amber-500/10 hover:text-amber-200"
          >
            Ver minhas estatísticas e histórico →
          </Link>
        </div>
      </section>

      {!me.steamId64 && (
        <section
          aria-label="Falta o SteamID64"
          className="flex flex-col gap-3 rounded-xl border border-amber-500/50 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <p className="font-bold text-amber-300">Falta seu SteamID64</p>
            <p className="text-sm text-zinc-300">Sem ele o servidor não te deixa entrar na partida. Leva 1 minuto.</p>
          </div>
          <Link
            href="/bem-vindo"
            className="btn btn-glow self-start rounded-md bg-amber-500 px-4 py-2 text-zinc-950 hover:bg-amber-400 sm:self-auto"
          >
            Colar meu SteamID
          </Link>
        </section>
      )}

      {agendaAbertos.length > 0 && (
        <section aria-label="Agenda" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="section-title text-xl">Mix {dayLabel(agendaDia)}</h2>
            <Link href="/agenda" className="font-display text-sm font-bold uppercase tracking-wider text-amber-400 hover:text-amber-300">
              Agenda →
            </Link>
          </div>
          <Link href="/agenda" className="surface lift flex flex-col gap-3 p-4 hover:border-amber-500/60">
            <span className="flex items-end gap-1.5" aria-hidden>
              {agendaAbertos.map((h) => {
                const pct = Math.max(6, Math.min(100, (h.count / AGENDA.minPlayers) * 100));
                const ok = h.count >= AGENDA.minPlayers;
                return (
                  <span key={h.hour} className="flex flex-1 flex-col items-center gap-1">
                    <span className="flex h-12 w-full items-end overflow-hidden rounded bg-zinc-800">
                      <span
                        className={`w-full rounded ${ok ? "bg-emerald-500" : h.iVoted ? "bg-amber-400" : "bg-amber-500/60"}`}
                        style={{ height: `${pct}%` }}
                      />
                    </span>
                    <span className={`font-display text-xs tabular-nums ${h.iVoted ? "font-bold text-amber-300" : "text-zinc-500"}`}>
                      {h.hour}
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

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="section-title text-xl">Lobbies agora</h2>
          <Link href="/lobbies" className="font-display text-sm font-bold uppercase tracking-wider text-amber-400 hover:text-amber-300">
            Ver todos →
          </Link>
        </div>
        {lobbies.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-zinc-800 p-6 text-center">
            <p className="text-zinc-400">Nenhum mix aberto agora.</p>
            {hasRole(me.role, "organizer") ? (
              <Link href="/lobbies/novo" className="btn btn-glow rounded-md bg-amber-500 px-4 py-2 text-zinc-950 hover:bg-amber-400">
                Criar lobby
              </Link>
            ) : (
              <p className="text-sm text-zinc-500">Os organizadores avisam no sininho quando abrir.</p>
            )}
          </div>
        ) : (
          <ul className="stagger grid gap-3 md:grid-cols-2">
            {lobbies.map((r) => (
              <li key={r.id}>
                <LobbyCard r={r} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {atalhos.map((a) => (
          <Link key={a.href} href={a.href} className="group surface lift p-4 hover:border-amber-500/60">
            <span className="block font-display text-lg font-bold uppercase text-cream">{a.titulo}</span>
            <span className="block text-sm text-zinc-500">{a.texto}</span>
            <span aria-hidden className="mt-2 block font-display text-amber-400 transition-transform group-hover:translate-x-1">
              →
            </span>
          </Link>
        ))}
      </section>
    </div>
  );
}
