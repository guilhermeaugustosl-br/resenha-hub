import Link from "next/link";
import { Alert, Card } from "@/components/ui";
import { ForgotForm } from "./forgot-form";

export const metadata = { title: "Esqueci minha senha · RESENHA HUB" };

export default async function ForgotPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  const { erro } = await searchParams;
  return (
    <div className="mx-auto max-w-sm">
      <Card title="Esqueci minha senha">
        {erro === "link" && (
          <div className="mb-4">
            <Alert kind="error">Esse link venceu ou já foi usado. Peça um novo abaixo.</Alert>
          </div>
        )}
        <p className="mb-4 text-sm text-zinc-400">
          Digite o e-mail da sua conta. Vamos mandar um link para você criar uma senha nova.
        </p>
        <ForgotForm />
        <p className="mt-4 text-sm text-zinc-500">
          Lembrou?{" "}
          <Link href="/login" className="text-amber-400 underline">
            Voltar para o login
          </Link>
        </p>
      </Card>
    </div>
  );
}
