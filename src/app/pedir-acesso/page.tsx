import Link from "next/link";
import { redirect } from "next/navigation";
import { LINK } from "@/components/data";
import { Entrada } from "@/components/entrada";
import { Card } from "@/components/ui";
import { getCurrentPlayer } from "@/lib/auth";
import { RequestForm } from "./request-form";

export const metadata = { title: "Pedir acesso · RESENHA HUB" };

export default async function RequestAccessPage() {
  if (await getCurrentPlayer().catch(() => null)) redirect("/");
  return (
    <Entrada chamada="Quer jogar com a gente?">
      <Card as="h1" title="Pedir acesso">
        <RequestForm />
        <p className="mt-4 text-sm text-zinc-300">
          Já tem conta?{" "}
          <Link href="/login" className={LINK}>
            Entrar
          </Link>
        </p>
      </Card>
    </Entrada>
  );
}
