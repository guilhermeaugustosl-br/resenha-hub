import Image from "next/image";
import Link from "next/link";
import bonecoCafe from "@/assets/boneco-cafe.webp";
import { getCurrentPlayer } from "@/lib/auth";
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
          <Image
            src={bonecoCafe}
            alt="Jogador de CS com máscara de gás tomando um cafezinho, o mascote da Resenha"
            priority
            sizes="(min-width: 640px) 420px, 78vw"
            className="relative -mb-16 h-auto w-[78vw] max-w-[420px] sm:-mb-20"
          />
          <h1 className="relative flex flex-col items-center leading-[0.85] normal-case drop-shadow-[0_4px_12px_rgb(0_0_0/0.9)]">
            <span className="font-brush text-6xl text-cream -rotate-3 sm:text-7xl">Resenha</span>
            <span className="font-brush text-5xl text-amber-500 -rotate-3 sm:text-6xl">CS2</span>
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
            <p className="text-sm text-zinc-500">Acesso só por convite.</p>
          </div>
        </section>

        <InstallAppBanner />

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
      {erro === "permissao" && <Alert novo kind="error">Você não tem permissão para acessar aquela página.</Alert>}
      <div className="flex flex-col gap-3 empty:hidden">
        <TourInvite role={me.role} ts={ts} />
        <InstallAppBanner />
      </div>
      <Dashboard me={me} />
    </div>
  );
}
