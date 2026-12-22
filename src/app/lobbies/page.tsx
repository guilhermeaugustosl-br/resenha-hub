import Link from "next/link";
import { PageHero } from "@/components/page-hero";
import { LobbyCard } from "@/components/lobby-card";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";
import { activeLobbies } from "@/lib/lobby-list-db";
import { hasRole } from "@/lib/permissions";

export const metadata = { title: "Lobbies · RESENHA HUB" };

export default async function LobbiesPage() {
  const me = await requirePlayer();
  const rows = await activeLobbies(getDb() as AnyDb, me.id);

  return (
    <div className="flex flex-col gap-6">
      <PageHero
        map="mirage"
        kicker="Bora de mix?"
        title="Lobbies"
        actions={
          hasRole(me.role, "organizer") && (
            <Link href="/lobbies/novo" className="btn btn-glow bg-amber-500 px-5 py-2.5 text-lg text-zinc-950 hover:bg-amber-400">
              <span aria-hidden>+</span> Criar lobby
            </Link>
          )
        }
      />
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-800 p-8 text-center text-zinc-500">
          Nenhum lobby aberto agora.{" "}
          {hasRole(me.role, "organizer") ? "Crie o primeiro!" : "Os organizadores avisam quando abrir."}
        </p>
      ) : (
        <ul className="stagger grid gap-4 md:grid-cols-2">
          {rows.map((r) => (
            <li key={r.id}>
              <LobbyCard r={r} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
