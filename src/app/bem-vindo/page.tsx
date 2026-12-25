import Link from "next/link";
import type { ReactNode } from "react";
import { TourInvite } from "@/components/help-menu";
import { SteamIdGuide } from "@/components/help";
import { Disclosure, LINK } from "@/components/data";
import { Icon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { ButtonLink } from "@/components/ui";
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
    <li className="painel flex gap-4 p-4 sm:p-6">
      <span
        aria-hidden
        className={`flex size-8 shrink-0 items-center justify-center rounded-controle font-display text-lg font-bold ${
          done ? "bg-ok/12 text-ok" : "bg-amber-500/15 text-amber-300"
        }`}
      >
        {done ? <Icon name="ok" className="size-5" /> : n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <h2 className="text-xl leading-8 font-bold">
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
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <PageHeader title={`Bem-vindo à Resenha, ${me.nickname}!`}>
        {ts ? "Quatro" : "Três"} passos e você está pronto para o próximo mix.
      </PageHeader>

      <ol className="flex flex-col gap-4">
        <Step n={1} done={hasSteam} title="Cole seu SteamID64">
          {hasSteam ? (
            <p className="text-zinc-300">
              Pronto: <code className="text-amber-300">{me.steamId64}</code>. Para mudar, vá no{" "}
              <Link href="/perfil" className={LINK}>
                perfil
              </Link>
              .
            </p>
          ) : (
            <>
              <p className="text-zinc-300">
                É assim que o servidor sabe que é você. Sem ele você não entra na partida.
              </p>
              <Disclosure title="Onde acho esse número?">
                <SteamIdGuide />
              </Disclosure>
              <ProfileForm nickname={me.nickname} steamId="" />
            </>
          )}
        </Step>

        {ts && (
          <Step n={2} done={!!tsLink} title="Ligue seu TeamSpeak">
            {tsLink ? (
              <p className="text-zinc-300">Pronto. O site já te leva para o canal do seu time.</p>
            ) : (
              <>
                <p className="text-zinc-300">
                  É onde a galera conversa durante o jogo. Ligando uma vez, o site te leva sozinho para o canal do seu
                  time.
                </p>
                <ButtonLink
                  href="/perfil#teamspeak"
              variant="secundario"
              className="self-start"
                >
                  Ligar meu TeamSpeak
                </ButtonLink>
              </>
            )}
          </Step>
        )}

        <Step n={ts ? 3 : 2} title="Leia as regras">
          <p className="text-zinc-300">
            São 10 regras curtas: respeito, zero trapaça, compromisso com o horário.
          </p>
          <ButtonLink
            href="/ajuda#regras"
              variant="secundario"
              className="self-start"
          >
            Ler as regras
          </ButtonLink>
        </Step>

        <Step n={ts ? 4 : 3} title="Entre num lobby">
          <p className="text-zinc-300">
            Abra Lobbies, escolha o jogo e toque em <strong>Entrar no lobby</strong>. Quando o lobby lotar, toque
            em <strong>Estou pronto</strong> em até 5 minutos (o sininho avisa). Na hora, o botão{" "}
            <strong>PARTIDA LIBERADA</strong> abre o CS2 já na partida.
          </p>
          <ButtonLink href="/lobbies" className="self-start">
            Ver lobbies
          </ButtonLink>
        </Step>
      </ol>

      <TourInvite always />

      <p className="text-zinc-300">
        Ficou com dúvida? A{" "}
        <Link href="/ajuda" className={LINK}>
          Ajuda
        </Link>{" "}
        explica tudo, ou chame a administração no grupo.
      </p>
    </div>
  );
}
