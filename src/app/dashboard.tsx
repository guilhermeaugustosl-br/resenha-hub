import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import bonecoCafe from "@/assets/boneco-cafe.webp";
import { LobbyCard } from "@/components/lobby-card";
import { PosterPhoto } from "@/components/page-hero";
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
      <span className="eyebrow text-zinc-300">{label}</span>
      <span className="font-display text-xl leading-none font-bold tabular-nums text-cream">{value}</span>
    </div>
  );
}

function Big({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex flex-col">
      <span className="eyebrow text-zinc-300">{label}</span>
      <span className={`numeral ${accent ? "text-7xl text-amber-400 sm:text-8xl" : "text-5xl text-cream sm:text-6xl"}`}>
        {value}
      </span>
    </div>
  );
}

const atalhos = [
  { href: "/ranking", titulo: "Ranking", mapa: "nuke", texto: "Quem está no topo" },
  { href: "/partidas", titulo: "Partidas", mapa: "overpass", texto: "Placar e stats" },
  { href: "/temporadas", titulo: "Temporadas", mapa: "cobblestone", texto: "Tabela da temporada" },
  { href: "/conquistas", titulo: "Conquistas", mapa: "vertigo", texto: "Medalhas da galera" },
] as const;

/** Início logado: quem sou eu na Resenha, o que está rolando agora e minhas últimas. */
export async function Dashboard({ me, children }: { me: CurrentPlayer; children?: ReactNode }) {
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
    <div className="stagger flex flex-col gap-10">
      <section className="poster bleed">
        <PosterPhoto map="mirage" />
        {foto ? (
          // Foto do jogador no lado direito do cartaz, sumindo para a esquerda e para baixo.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={foto}
            alt=""
            aria-hidden
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-y-0 right-0 -z-10 h-full w-3/4 object-cover opacity-55 [mask-image:linear-gradient(to_left,black_20%,transparent_95%)] sm:w-1/2 sm:opacity-75"
          />
        ) : (
          <Image
            src={bonecoCafe}
            alt=""
            aria-hidden
            sizes="(min-width: 640px) 440px, 260px"
            className="pointer-events-none absolute top-2 -right-14 -z-10 h-auto w-[260px] opacity-80 sm:top-auto sm:right-[6vw] sm:bottom-0 sm:w-[440px] sm:opacity-100"
          />
        )}
        <span aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(0deg,rgb(11_9_7/0.88),rgb(11_9_7/0.35)_70%,transparent)] sm:bg-[linear-gradient(0deg,rgb(11_9_7/0.8),transparent_70%)]" />
        <div className="poster-body mx-auto flex w-full max-w-6xl flex-col gap-7 px-4 pt-10 pb-14 sm:pt-14 sm:pb-16">
          <div>
            <p className="brush text-xl text-amber-400 sm:text-2xl">{roleLabel[me.role]}</p>
            <h1 className="poster-title mt-2 max-w-[12ch]">Fala, {me.nickname}!</h1>
            <div className="mt-3 flex flex-wrap items-center gap-2 font-semibold">
              {pat && <PatenteBadge p={pat} mostrarPontos />}
              {streak >= 2 && <span className="text-emerald-300">🔥 {streak} vitórias seguidas</span>}
              {streak <= -2 && <span className="text-zinc-200">{-streak} derrotas seguidas, bora virar</span>}
            </div>
          </div>
          <div className="grid grid-cols-2 items-end gap-x-6 gap-y-5 sm:flex sm:flex-wrap sm:gap-x-12">
            <Big label="RP" value={profile && played > 0 ? String(toRp(profile.rating)) : "–"} accent />
            <Big label="Posição" value={pos >= 0 ? `#${pos + 1}` : "–"} />
            <Big label="Partidas" value={String(played)} />
            <Big label="Vitórias" value={played ? `${Math.round((wins / played) * 100)}%` : "–"} />
          </div>
          <div
            aria-label="Suas estatísticas nas partidas"
            className="flex flex-wrap items-center gap-x-6 gap-y-2"
          >
            <div className="flex items-center gap-1.5">
              <span className="eyebrow text-zinc-300">Rating</span>
              {meuRating ? <RatingBadge value={meuRating.avg} /> : <span className="font-display text-lg font-bold text-cream">–</span>}
            </div>
            <Mini label="K/D" value={fmt(t?.kd, 2)} hint="Abates por morte" />
            <Mini label="ADR" value={fmt(t?.adr, 1)} hint="Dano médio por round" />
            <Mini label="HS" value={fmt(t?.hsPct, 1, "%")} hint="Abates com tiro na cabeça" />
            {!t && <span className="text-sm text-zinc-300">Aparecem depois da primeira partida no servidor.</span>}
          </div>
          {last.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="eyebrow text-zinc-300">Últimas</span>
              <ol className="flex gap-1">
                {last.map((m) => (
                  <li key={m.matchId}>
                    <Link
                      href={`/partidas/${m.matchId}`}
                      title={`${m.won ? "Vitória" : "Derrota"} · ${formatLabel[m.format]}`}
                      className={`flex size-7 items-center justify-center rounded font-display text-sm font-bold ${
                        m.won ? "bg-emerald-500 text-zinc-950" : "bg-red-600 text-white"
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

      {children}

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

      <div className={`grid items-start gap-10 lg:gap-8 ${agendaAbertos.length > 0 ? "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" : ""}`}>
      <section className="flex min-w-0 flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="section-title text-2xl">Lobbies agora</h2>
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
          <ul className="stagger grid gap-4">
            {lobbies.map((r) => (
              <li key={r.id}>
                <LobbyCard r={r} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {agendaAbertos.length > 0 && (
        <section aria-label="Agenda" className="flex min-w-0 flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="section-title text-2xl">Mix {dayLabel(agendaDia)}</h2>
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
                    <span className="flex h-32 w-full items-end bg-zinc-800/70">
                      <span
                        className={`w-full ${ok ? "bg-emerald-500" : h.iVoted ? "bg-amber-400" : "bg-amber-500/60"}`}
                        style={{ height: `${pct}%` }}
                      />
                    </span>
                    <span className={`font-display text-base tabular-nums ${h.iVoted ? "font-bold text-amber-300" : "text-zinc-500"}`}>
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
      </div>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {atalhos.map((a) => (
          <Link key={a.href} href={a.href} className="group lift relative isolate flex min-h-36 flex-col justify-end overflow-hidden p-4 sm:min-h-44">
            <PosterPhoto map={a.mapa} />
            <span className="block font-display text-2xl leading-none font-extrabold uppercase text-cream sm:text-3xl">{a.titulo}</span>
            <span className="mt-1 block text-sm text-zinc-200">{a.texto}</span>
          </Link>
        ))}
      </section>
    </div>
  );
}
