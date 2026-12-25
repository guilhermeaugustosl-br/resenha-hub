import Link from "next/link";
import { getCurrentPlayer } from "@/lib/auth";
import { LINK } from "@/components/data";
import { CartazRogue, ValoresRogue } from "@/components/rogue";
import { Alert } from "@/components/ui";
import { getDb } from "@/db";
import type { AnyDb } from "@/lib/lobby-db";
import { tsServer } from "@/lib/teamspeak-db";
import { Dashboard } from "./dashboard";
import { TourInvite } from "@/components/help-menu";
import { InstallAppBanner } from "@/components/install-app";

const pilares = [
  { titulo: "Mix competitivo", texto: "Lobby 5x5 com times balanceados pelo nível de cada um." },
  { titulo: "Veto de mapas", texto: "Capitães vetam ao vivo, ou o site sorteia o mapa." },
  { titulo: "Ranking e evolução", texto: "Placar, ratings e ranking para ver quem está subindo." },
  { titulo: "Resenha sem tilt", texto: "Comunicação, gameplay e respeito. CS raiz entre amigos." },
];

const botao =
  "rounded-md bg-amber-500 px-5 py-2.5 font-display text-lg font-bold uppercase tracking-wider text-zinc-950 shadow-[0_6px_24px_-8px_rgb(232_159_26/0.7)] hover:bg-amber-400";

export default async function Home({ searchParams }: PageProps<"/">) {
  const me = await getCurrentPlayer().catch(() => null);
  const { erro } = await searchParams;

  if (!me) {
    return (
      <div className="flex flex-col items-center gap-10 pt-4 pb-8 text-center">
        <section className="relative flex flex-col items-center gap-5">
          <h1 className="w-full">
            <CartazRogue sizes="(min-width: 640px) 520px, 92vw" className="mx-auto w-[92vw] max-w-[520px]" />
          </h1>
          <p className="tagline relative border-y border-amber-500/40 px-3 py-1.5 text-xs text-amber-200 sm:text-sm">
            Competitividade e evolução
          </p>
          <p className="relative max-w-sm text-zinc-400">
            O mix da comunidade: lobbies, times balanceados, veto de mapas e ranking. Tudo num lugar só.
          </p>
          <div className="relative flex flex-col items-center gap-2">
            <Link href="/login" className={botao}>
              Entrar
            </Link>
            <Link href="/pedir-acesso" className={`inline-flex min-h-11 items-center text-sm ${LINK}`}>
              Ainda não tem conta? Pedir acesso
            </Link>
          </div>
        </section>

        <InstallAppBanner />

        <ValoresRogue />

        <ul className="stagger grid w-full gap-3 text-left sm:grid-cols-2">
          {pilares.map((p) => (
            <li key={p.titulo} className="flex gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
              <span aria-hidden className="mt-1 size-2.5 shrink-0 rotate-45 bg-amber-500" />
              <div>
                <h2 className="text-lg font-bold uppercase text-cream">{p.titulo}</h2>
                <p className="text-sm text-zinc-400">{p.texto}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const ts = !!(await tsServer(getDb() as AnyDb).catch(() => null));

  return (
    <div className="flex flex-col gap-6">
      {erro === "permissao" && <Alert kind="error">Você não tem permissão para acessar aquela página.</Alert>}
      <div className="flex flex-col gap-3 empty:hidden">
        <TourInvite role={me.role} ts={ts} />
        <InstallAppBanner />
      </div>
      <Dashboard me={me} />
    </div>
  );
}
