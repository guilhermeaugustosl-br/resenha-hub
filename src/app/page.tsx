import Image from "next/image";
import Link from "next/link";
import bonecoCafe from "@/assets/boneco-cafe.webp";
import { getCurrentPlayer } from "@/lib/auth";
import { roleLabel } from "@/lib/permissions";
import { Alert } from "@/components/ui";
import { LogoMark } from "@/components/logo";

const pilares = [
  { titulo: "Mix competitivo", texto: "Lobby 5x5 com times balanceados pelo nível de cada um." },
  { titulo: "Veto de mapas", texto: "Capitães vetam ao vivo, ou o site sorteia o mapa." },
  { titulo: "Ranking e evolução", texto: "Placar, notas e ranking para ver quem está subindo." },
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

        <ul className="grid w-full gap-3 text-left sm:grid-cols-2">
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

  return (
    <div className="flex flex-col gap-6">
      {erro === "permissao" && <Alert kind="error">Você não tem permissão para acessar aquela página.</Alert>}
      <div>
        <p className="tagline text-xs text-amber-500">{roleLabel[me.role]}</p>
        <h1 className="text-4xl font-bold">Fala, {me.nickname}!</h1>
        <p className="mt-1 text-zinc-400">Bora pro mix? Entre num lobby aberto ou confira como está o ranking.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Link
          href="/lobbies"
          className="group relative overflow-hidden rounded-xl border border-amber-500/40 bg-gradient-to-br from-amber-500/15 to-zinc-900 p-5 hover:border-amber-500"
        >
          <LogoMark cup={false} className="absolute -right-6 -bottom-6 size-28 text-amber-500 opacity-15" />
          <h2 className="text-2xl font-bold uppercase text-cream">Lobbies</h2>
          <p className="text-sm text-zinc-400">Veja os mixes abertos e garanta sua vaga.</p>
          <span className="mt-3 inline-block font-display font-bold uppercase tracking-wider text-amber-400 group-hover:translate-x-1 transition-transform">
            Ver lobbies →
          </span>
        </Link>
        <Link href="/ranking" className="group rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 hover:border-amber-500/60">
          <h2 className="text-2xl font-bold uppercase text-cream">Ranking</h2>
          <p className="text-sm text-zinc-400">Quem está no topo da Resenha.</p>
          <span className="mt-3 inline-block font-display font-bold uppercase tracking-wider text-amber-400 group-hover:translate-x-1 transition-transform">
            Ver ranking →
          </span>
        </Link>
      </div>
    </div>
  );
}
