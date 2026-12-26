import { Suspense } from "react";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requirePlayer } from "@/lib/auth";
import { COMMITMENT } from "@/lib/commitment";
import { commitmentOfOne } from "@/lib/commitment-db";
import { reasonLabel } from "@/lib/discipline";
import type { AnyDb } from "@/lib/lobby-db";
import { CommitmentCard } from "@/components/commitment";
import { dateTimeBR } from "@/lib/format";
import { roleLabel } from "@/lib/permissions";
import { LeetifyGuide } from "@/components/leetify-guide";
import { MoreLink } from "@/components/data";
import { PageHeader } from "@/components/page-header";
import { Alert, Badge, Card } from "@/components/ui";
import { AvatarForm } from "./avatar-form";
import { DeleteAccount } from "./delete-account";
import { ProfileForm } from "./profile-form";
import { tsJoinUrl } from "@/lib/teamspeak";
import { linkNickname, tsLinkOf, tsServer } from "@/lib/teamspeak-db";
import { RolesForm } from "./roles-form";
import { TeamspeakForm } from "./teamspeak-form";

export const metadata = { title: "Meu perfil · RESENHA HUB" };

export default async function ProfilePage({ searchParams }: PageProps<"/perfil">) {
  const me = await requirePlayer();
  const { bemvindo } = await searchParams;
  const p = schema.penalties;
  const mine = await getDb()
    .select({
      id: p.id,
      reason: p.reason,
      note: p.note,
      createdAt: p.createdAt,
      revokedAt: p.revokedAt,
    })
    .from(p)
    .where(eq(p.playerId, me.id))
    .orderBy(desc(p.createdAt))
    .limit(20);
  const ts = await tsServer(getDb() as AnyDb);
  const tsLink = ts ? await tsLinkOf(getDb() as AnyDb, me.id) : null;
  const commitment = await commitmentOfOne(getDb() as AnyDb, me.id);

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6">
      {bemvindo && <Alert kind="ok">Conta criada! Bem-vindo à Resenha.</Alert>}
      <PageHeader
        title="Meu perfil"
        actions={<MoreLink href={`/jogadores/${me.id}`}>Ver minhas estatísticas e histórico</MoreLink>}
      >
        <Badge>{roleLabel[me.role]}</Badge>
      </PageHeader>
      <Card title="Dados">
        <AvatarForm nickname={me.nickname} avatarUrl={me.avatarUrl} hasSteamId={!!me.steamId64} />
        <ProfileForm nickname={me.nickname} steamId={me.steamId64 ?? ""} />
      </Card>
      {!me.isTest && (
        <Suspense fallback={null}>
          <LeetifyGuide steamId={me.steamId64} />
        </Suspense>
      )}
      {ts && (
        <div id="teamspeak" className="scroll-mt-8">
          <Card title="TeamSpeak">
            <TeamspeakForm
              linked={tsLink}
              // O código no nome só serve para ligar; depois, entra com o nick de sempre.
              joinUrl={tsJoinUrl(ts, tsLink ? me.nickname : linkNickname(me.id, me.nickname))}
              myNickname={me.nickname}
            />
          </Card>
        </div>
      )}
      <Card title="Minhas funções">
        <RolesForm roles={{ main: me.csRoleMain, alt: me.csRoleAlt }} />
      </Card>
      {!me.isTest && (
        <CommitmentCard score={commitment.score} faltas={commitment.faltas} own>
          {mine.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1.5 border-t border-zinc-700 pt-3 text-sm">
              {mine.map((x) => {
                const counts = x.reason === "no_show" || x.reason === "abandon";
                return (
                  <li key={x.id} className={x.revokedAt ? "text-zinc-400 line-through" : "text-zinc-300"}>
                    {dateTimeBR.format(x.createdAt)}: {reasonLabel[x.reason]}
                    {counts && ` (−${x.reason === "abandon" ? COMMITMENT.abandon : COMMITMENT.noShow})`}
                    {x.note ? ` · “${x.note}”` : ""}
                    {x.revokedAt && <span className="ml-1 text-ok no-underline">(anulada)</span>}
                  </li>
                );
              })}
            </ul>
          )}
          {mine.length > 0 && (
            <p className="mt-2 text-sm text-zinc-300">Achou injusto? Fale com um organizador: ele pode anular a falta.</p>
          )}
        </CommitmentCard>
      )}
      {me.role !== "superadmin" && (
        <Card title="Excluir conta">
          <DeleteAccount nickname={me.nickname} />
        </Card>
      )}
    </div>
  );
}
