import { redirect } from "next/navigation";
import { getCurrentPlayer } from "@/lib/auth";
import { Card } from "@/components/ui";
import { LoginForm } from "./login-form";

export const metadata = { title: "Entrar · RESENHA HUB" };

export default async function LoginPage() {
  if (await getCurrentPlayer().catch(() => null)) redirect("/");
  return (
    <div className="mx-auto max-w-sm">
      <Card title="Entrar">
        <LoginForm />
        <p className="mt-4 text-sm text-zinc-500">Ainda não tem conta? Peça um convite a um admin da Resenha.</p>
      </Card>
    </div>
  );
}
