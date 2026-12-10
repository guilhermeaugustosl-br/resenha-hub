import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { hashInviteCode } from "@/lib/crypto";
import { roleLabel } from "@/lib/permissions";
import { Alert, Card } from "@/components/ui";
import { SignupForm } from "./signup-form";

export const metadata = { title: "Convite · RESENHA HUB", robots: { index: false } };

export default async function InvitePage({ params }: PageProps<"/convite/[code]">) {
  const { code } = await params;
  const i = schema.invites;
  const [invite] = code.length <= 64
    ? await getDb()
        .select({ role: i.role, expiresAt: i.expiresAt })
        .from(i)
        .where(and(eq(i.codeHash, hashInviteCode(code)), isNull(i.usedAt), isNull(i.revokedAt), gt(i.expiresAt, sql`now()`)))
        .limit(1)
    : [];

  return (
    <div className="mx-auto max-w-sm">
      <Card title="Entrar na Resenha">
        {invite ? (
          <>
            <p className="mb-4 text-sm text-zinc-400">
              Você foi convidado como <strong className="text-zinc-200">{roleLabel[invite.role]}</strong>. Crie sua conta
              com e-mail e senha.
            </p>
            <SignupForm code={code} />
          </>
        ) : (
          <Alert kind="error">Este convite não existe, já foi usado ou venceu. Peça um novo a um admin.</Alert>
        )}
      </Card>
    </div>
  );
}
