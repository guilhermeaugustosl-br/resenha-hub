import Image from "next/image";
import Link from "next/link";
import bonecoCafe from "@/assets/boneco-cafe.webp";
import { getCurrentPlayer } from "@/lib/auth";
import { Alert } from "@/components/ui";
import { Dashboard } from "./dashboard";
import { PosterPhoto } from "@/components/page-hero";
import { InstallAppBanner } from "@/components/install-app";

const pilares = [
  { titulo: "Mix competitivo", texto: "Lobby 5x5 com times balanceados pelo nível de cada um." },
  { titulo: "Veto de mapas", texto: "Capitães vetam ao vivo, ou o site sorteia o mapa." },
  { titulo: "Ranking e evolução", texto: "Placar, ratings e ranking para ver quem está subindo." },
  { titulo: "Resenha sem tilt", texto: "Comunicação, gameplay e respeito. CS raiz entre amigos." },
];

const botao =
  "btn btn-glow bg-amber-500 px-10 py-3 text-2xl text-zinc-950 hover:bg-amber-400";

export default async function Home({ searchParams }: PageProps<"/">) {
  const me = await getCurrentPlayer().catch(() => null);
  const { erro } = await searchParams;

  if (!me) {
    return (
      <div className="flex flex-col gap-10 pb-8">
        <section className="poster bleed">
          <PosterPhoto map="mirage" />
          <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-2 px-4 pt-4 pb-16 text-center lg:min-h-[36rem] lg:flex-row-reverse lg:justify-between lg:pt-10 lg:text-left">
            <Image
              src={bonecoCafe}
              alt="Jogador de CS com máscara de gás tomando um cafezinho, o mascote da Resenha"
              priority
              sizes="(min-width: 1024px) 560px, 80vw"
              className="-mb-14 h-auto w-[80vw] max-w-[400px] lg:-mr-6 lg:mb-0 lg:w-[560px] lg:max-w-none"
            />
            <div className="flex flex-col items-center gap-5 lg:items-start">
              <h1 className="relative flex origin-left -rotate-3 flex-col font-brush leading-[0.8] normal-case drop-shadow-[0_4px_10px_rgb(0_0_0/0.9)]">
                <span className="text-[clamp(4.75rem,22vw,9.5rem)] text-cream">Resenha</span>
                <span className="self-end text-[clamp(3.75rem,17vw,7.5rem)] text-amber-500">CS2</span>
              </h1>
              <p className="max-w-md text-lg leading-relaxed text-zinc-200">
                O mix da comunidade: lobbies, times balanceados, veto de mapas e ranking. Tudo num lugar só.
              </p>
              <div className="flex flex-col items-center gap-3 sm:flex-row sm:gap-5">
                <Link href="/login" className={botao}>
                  Entrar
                </Link>
                <p className="text-sm text-zinc-300">Acesso só por convite.</p>
              </div>
            </div>
          </div>
        </section>

        <InstallAppBanner />

        <ul className="stagger grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
          {pilares.map((p) => (
            <li key={p.titulo} className="border-t-4 border-amber-500 pt-4">
              <h2 className="text-3xl leading-none font-extrabold tracking-normal text-cream">{p.titulo}</h2>
              <p className="mt-2 text-zinc-300">{p.texto}</p>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Dashboard me={me}>
        {erro === "permissao" && <Alert kind="error">Você não tem permissão para acessar aquela página.</Alert>}
        <InstallAppBanner />
      </Dashboard>
    </div>
  );
}
