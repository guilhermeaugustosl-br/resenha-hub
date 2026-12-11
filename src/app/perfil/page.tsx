import Link from "next/link";
import { requirePlayer } from "@/lib/auth";
import { roleLabel } from "@/lib/permissions";
import { Alert, Card } from "@/components/ui";
import { ProfileForm } from "./profile-form";

export const metadata = { title: "Meu perfil · RESENHA HUB" };

export default async function ProfilePage({ searchParams }: PageProps<"/perfil">) {
  const me = await requirePlayer();
  const { bemvindo } = await searchParams;
  return (
    <div className="mx-auto flex max-w-md flex-col gap-4">
      {bemvindo && <Alert kind="ok">Conta criada! Bem-vindo à Resenha.</Alert>}
      <Card title="Meu perfil">
        <p className="mb-4 text-sm text-zinc-400">
          Papel: <strong className="text-zinc-200">{roleLabel[me.role]}</strong>
        </p>
        <ProfileForm nickname={me.nickname} steamId={me.steamId64 ?? ""} />
        <p className="mt-4 text-sm">
          <Link href={`/jogadores/${me.id}`} className="text-amber-400 underline">
            Ver minhas estatísticas e histórico
          </Link>
        </p>
      </Card>
    </div>
  );
}
