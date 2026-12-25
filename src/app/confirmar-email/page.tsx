import Link from "next/link";
import { cookies } from "next/headers";
import { maskEmail, PENDING_EMAIL_COOKIE } from "@/lib/email-confirmation";
import { ResendConfirmation } from "@/components/resend-confirmation";
import { Alert, Card } from "@/components/ui";
import { LINK } from "@/components/data";

export const metadata = { title: "Confirme seu e-mail · RESENHA HUB", robots: { index: false } };

export default async function ConfirmEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ envio?: string }>;
}) {
  const { envio } = await searchParams;
  const email = (await cookies()).get(PENDING_EMAIL_COOKIE)?.value;
  return (
    <div className="mx-auto max-w-md">
      <Card as="h1" title="Confirme seu e-mail">
        {envio === "falhou" ? (
          <div className="mb-4">
            <Alert kind="error">
              Sua conta foi criada, mas o e-mail não saiu agora. Tente reenviar abaixo daqui a pouco.
            </Alert>
          </div>
        ) : (
          <p className="mb-4 text-sm text-zinc-300">
            Conta criada! Mandamos um link para{" "}
            <strong className="text-zinc-100">{email ? maskEmail(email) : "o seu e-mail"}</strong>. Abra o link para
            ativar a conta. Só depois disso dá para entrar.
          </p>
        )}
        <ul className="mb-5 list-disc space-y-1 pl-5 text-sm text-zinc-300">
          <li>Pode levar alguns minutos. Não está no spam? Olhe também a aba Promoções.</li>
          <li>
            Errou o e-mail? Abra de novo o seu link de convite e refaça o cadastro. O convite continua valendo até a
            conta ser confirmada.
          </li>
        </ul>
        <ResendConfirmation email={email} />
        <p className="mt-5 text-sm text-zinc-300">
          Já confirmou?{" "}
          <Link href="/login" className={LINK}>
            Entrar
          </Link>
        </p>
      </Card>
    </div>
  );
}
