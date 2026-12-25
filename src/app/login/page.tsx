import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentPlayer } from "@/lib/auth";
import { Entrada } from "@/components/entrada";
import { Alert, ButtonLink, Card } from "@/components/ui";
import { LINK } from "@/components/data";
import { LoginForm } from "./login-form";

export const metadata = { title: "Entrar · RESENHA HUB" };

const AVISOS: Record<string, { kind: "ok" | "error"; text: string }> = {
  "email-confirmado": { kind: "ok", text: "E-mail confirmado! Agora é só entrar com seu e-mail e senha." },
  "conta-excluida": { kind: "ok", text: "Sua conta foi excluída. Valeu por jogar com a gente!" },
  "conta-excluida-email": {
    kind: "error",
    text: "Sua conta foi excluída e não entra mais, mas não conseguimos apagar seu e-mail agora. Fale com um admin para terminar.",
  },
  "link-vencido": {
    kind: "error",
    text: "Esse link de confirmação venceu ou já foi usado. Entre com seu e-mail e senha: se ainda faltar confirmar, aparece o botão para mandar outro.",
  },
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ aviso?: string }> }) {
  if (await getCurrentPlayer().catch(() => null)) redirect("/");
  const aviso = AVISOS[(await searchParams).aviso ?? ""];
  return (
    <Entrada>
      <Card as="h1" title="Entrar">
        {aviso && (
          <div className="mb-4">
            <Alert kind={aviso.kind}>{aviso.text}</Alert>
          </div>
        )}
        <LoginForm />
        <p className="mt-2 text-sm">
          <Link href="/esqueci-senha" className={`inline-flex min-h-11 items-center ${LINK}`}>
            Esqueci minha senha
          </Link>
        </p>
        <div className="mt-4 flex flex-col gap-3 border-t border-zinc-700 pt-4">
          <p className="text-sm text-zinc-300">Ainda não tem conta? Peça para entrar e um admin da Resenha olha o seu pedido.</p>
          <ButtonLink href="/pedir-acesso" variant="secundario">
            Pedir acesso
          </ButtonLink>
        </div>
      </Card>
    </Entrada>
  );
}
