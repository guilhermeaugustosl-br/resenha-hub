import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requestForInvite } from "@/lib/access-requests";
import { hashInviteCode } from "@/lib/crypto";
import { emailConfirmationRequired, maskEmail, pendingAccountForInvite } from "@/lib/email-confirmation";
import type { AnyDb } from "@/lib/lobby-db";
import { roleLabel } from "@/lib/permissions";
import { ResendConfirmation } from "@/components/resend-confirmation";
import { Entrada } from "@/components/entrada";
import { Alert, Card } from "@/components/ui";
import { SignupForm } from "./signup-form";

export const metadata = { title: "Convite · RESENHA HUB", robots: { index: false } };

export default async function InvitePage({ params }: PageProps<"/convite/[code]">) {
  const { code } = await params;
  const i = schema.invites;
  const [invite] = code.length <= 64
    ? await getDb()
        .select({ id: i.id, role: i.role, expiresAt: i.expiresAt })
        .from(i)
        .where(and(eq(i.codeHash, hashInviteCode(code)), isNull(i.usedAt), isNull(i.revokedAt), gt(i.expiresAt, sql`now()`)))
        .limit(1)
    : [];
  // Convite já usado, mas a conta nunca confirmou o e-mail: deixa refazer.
  const pending =
    !invite && code.length <= 64 && emailConfirmationRequired()
      ? await pendingAccountForInvite(getDb() as AnyDb, hashInviteCode(code))
      : null;

  // Convite que nasceu de um pedido de acesso: já sabemos o nick e o e-mail.
  const request = invite ? await requestForInvite(getDb() as AnyDb, invite.id) : null;

  return (
    <Entrada chamada="Te chamaram pro mix">
      <Card as="h1" title="Entrar na Resenha">
        {invite ? (
          <>
            <p className="mb-4 text-sm text-zinc-300">
              {request ? (
                <>Seu pedido foi aprovado! Confira o nick e crie sua senha.</>
              ) : (
                <>
                  Você foi convidado como <strong className="text-zinc-100">{roleLabel[invite.role]}</strong>. Crie sua
                  conta com e-mail e senha.
                </>
              )}
            </p>
            <SignupForm code={code} request={request} confirms={!request && emailConfirmationRequired()} />
          </>
        ) : pending ? (
          <>
            <p className="mb-4 text-sm text-zinc-300">
              Este convite já criou uma conta para <strong className="text-zinc-100">{maskEmail(pending.email)}</strong>,
              que ainda não confirmou o e-mail.
            </p>
            <div className="mb-6">
              <ResendConfirmation />
            </div>
            <p className="mb-4 text-sm text-zinc-300">
              Errou o e-mail? Refaça o cadastro abaixo. A conta antiga é trocada por esta e o convite continua valendo.
            </p>
            <SignupForm code={code} />
          </>
        ) : (
          <Alert kind="error">Este convite não existe, já foi usado ou venceu. Peça um novo a um admin.</Alert>
        )}
      </Card>
    </Entrada>
  );
}
