import Link from "next/link";
import type { ReactNode } from "react";
import { TourInvite } from "@/components/help-menu";
import { SteamIdGuide } from "@/components/help";
import { getDb } from "@/db";
import { requirePlayer } from "@/lib/auth";
import type { AnyDb } from "@/lib/lobby-db";
import { tsLinkOf, tsServer } from "@/lib/teamspeak-db";
import { ProfileForm } from "@/app/perfil/profile-form";

export const metadata = { title: "Bem-vindo · RESENHA HUB" };

function Step({
  n,
  done,
  title,
  children,
}: {
  n: number;
  done?: boolean;
  title: string;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-4 surface p-4 sm:p-5">
      <span
        aria-hidden
        className={`flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
          done ? "bg-emerald-500 text-zinc-950" : "bg-amber-500 text-zinc-950"
        }`}
      >
        {done ? "✓" : n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <h2 className="text-lg font-bold">
          {title}
          {done && <span className="sr-only"> (feito)</span>}
        </h2>
        {children}
      </div>
    </li>
  );
}

/** Onboarding: para onde o cadastro manda, e dá para voltar quando quiser. */
export default async function WelcomePage() {
  const me = await requirePlayer();
  const hasSteam = !!me.steamId64;
  const db = getDb() as AnyDb;
  const ts = await tsServer(db);
  const tsLink = ts ? await tsLinkOf(db, me.id) : null;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold">Bem-vindo à Resenha, {me.nickname}!</h1>
        <p className="text-zinc-400">{ts ? "Quatro" : "Três"} passos e você está pronto para o próximo mix.</p>
      </header>

      <ol className="flex flex-col gap-4">
        <Step n={1} done={hasSteam} title="Cole seu SteamID64">
          {hasSteam ? (
            <p className="text-sm text-zinc-300">
              Pronto: <code className="text-amber-300">{me.steamId64}</code>. Para mudar, vá no{" "}
              <Link href="/perfil" className="text-amber-400 underline">
                perfil
              </Link>
              .
            </p>
          ) : (
            <>
              <p className="text-sm text-zinc-300">
                É assim que o servidor sabe que é você. Sem ele você não entra na partida.
              </p>
              <details className="rounded-lg border border-zinc-800 px-3 py-2">
                <summary className="cursor-pointer text-sm font-semibold text-amber-400">
                  Onde acho esse número?
                </summary>
                <div className="mt-3">
                  <SteamIdGuide />
                </div>
              </details>
              <ProfileForm nickname={me.nickname} steamId="" />
            </>
          )}
        </Step>

        {ts && (
          <Step n={2} done={!!tsLink} title="Ligue seu TeamSpeak">
            {tsLink ? (
              <p className="text-sm text-zinc-300">Pronto. O site já te leva para o canal do seu time.</p>
            ) : (
              <>
                <p className="text-sm text-zinc-300">
                  É onde a galera conversa durante o jogo. Ligando uma vez, o site te leva sozinho para o canal do seu
                  time.
                </p>
                <Link
                  href="/perfil#teamspeak"
                  className="self-start rounded-md border border-zinc-700 px-4 py-2 text-sm btn bg-zinc-900/40 hover:border-amber-500 hover:text-amber-300"
                >
                  Ligar meu TeamSpeak
                </Link>
              </>
            )}
          </Step>
        )}

        <Step n={ts ? 3 : 2} title="Leia as regras">
          <p className="text-sm text-zinc-300">
            São 10 regras curtas: respeito, zero trapaça, compromisso com o horário.
          </p>
          <Link
            href="/ajuda#regras"
            className="self-start rounded-md border border-zinc-700 px-4 py-2 text-sm btn bg-zinc-900/40 hover:border-amber-500 hover:text-amber-300"
          >
            Ler as regras
          </Link>
        </Step>

        <Step n={ts ? 4 : 3} title="Entre num lobby">
          <p className="text-sm text-zinc-300">
            Abra Lobbies, escolha o jogo e toque em <strong>Entrar no lobby</strong>. Quando o lobby lotar, toque
            em <strong>Estou pronto</strong> em até 5 minutos (o sininho avisa). Na hora, o botão{" "}
            <strong>PARTIDA LIBERADA</strong> abre o CS2 já na partida.
          </p>
          <Link
            href="/lobbies"
            className="self-start rounded-md bg-amber-500 px-4 py-2 btn btn-glow text-zinc-950 hover:bg-amber-400"
          >
            Ver lobbies
          </Link>
        </Step>
      </ol>

      <TourInvite always />

      <p className="text-sm text-zinc-500">
        Ficou com dúvida? A{" "}
        <Link href="/ajuda" className="text-amber-400 underline">
          Ajuda
        </Link>{" "}
        explica tudo, ou chame a administração no grupo.
      </p>
    </div>
  );
}
