import Link from "next/link";
import { Entrada } from "@/components/entrada";
import { Alert, Card } from "@/components/ui";
import { LINK } from "@/components/data";
import { ForgotForm } from "./forgot-form";

export const metadata = { title: "Esqueci minha senha · RESENHA HUB" };

export default async function ForgotPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  const { erro } = await searchParams;
  return (
    <Entrada>
      <Card as="h1" title="Esqueci minha senha">
        {erro === "link" && (
          <div className="mb-4">
            <Alert kind="error">Esse link venceu ou já foi usado. Peça um novo abaixo.</Alert>
          </div>
        )}
        <p className="mb-4 text-sm text-zinc-300">
          Digite o e-mail da sua conta. Vamos mandar um link para você criar uma senha nova.
        </p>
        <ForgotForm />
        <p className="mt-4 text-sm text-zinc-300">
          Lembrou?{" "}
          <Link href="/login" className={LINK}>
            Voltar para o login
          </Link>
        </p>
      </Card>
    </Entrada>
  );
}
