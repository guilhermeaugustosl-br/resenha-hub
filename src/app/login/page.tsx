import Image from "next/image";
import Link from "next/link";
import bonecoCafe from "@/assets/boneco-cafe.webp";
import { redirect } from "next/navigation";
import { getCurrentPlayer } from "@/lib/auth";
import { Alert, Card } from "@/components/ui";
import { LoginForm } from "./login-form";

export const metadata = { title: "Entrar · RESENHA HUB" };

const AVISOS: Record<string, { kind: "ok" | "error"; text: string }> = {
  "email-confirmado": { kind: "ok", text: "E-mail confirmado! Agora é só entrar com seu e-mail e senha." },
  "link-vencido": {
    kind: "error",
    text: "Esse link de confirmação venceu ou já foi usado. Entre com seu e-mail e senha: se ainda faltar confirmar, aparece o botão para mandar outro.",
  },
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ aviso?: string }> }) {
  if (await getCurrentPlayer().catch(() => null)) redirect("/");
  const aviso = AVISOS[(await searchParams).aviso ?? ""];
  return (
    <div className="mx-auto max-w-sm">
      {/* O mascote espia por cima do cartão. */}
      <Image src={bonecoCafe} alt="" priority sizes="260px" className="mx-auto -mb-3 h-auto w-[230px] sm:w-[260px]" />
      <Card title="Entrar">
        {aviso && (
          <div className="mb-4">
            <Alert kind={aviso.kind}>{aviso.text}</Alert>
          </div>
        )}
        <LoginForm />
        <p className="mt-4 text-sm">
          <Link href="/esqueci-senha" className="text-amber-400 underline">
            Esqueci minha senha
          </Link>
        </p>
        <p className="mt-4 text-sm text-zinc-500">Ainda não tem conta? Peça um convite a um admin da Resenha.</p>
      </Card>
    </div>
  );
}
