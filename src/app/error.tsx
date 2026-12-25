"use client";

import { Button, ButtonLink } from "@/components/ui";
import { useEffect } from "react";

/** Erro inesperado em qualquer página: mensagem em português e "tentar de novo". */
export default function Error({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <section
      role="alert"
      className="mx-auto flex max-w-md flex-col items-center gap-4 painel p-6 text-center"
    >
      <h1 className="text-2xl font-bold">Algo deu errado</h1>
      <p className="text-zinc-300">
        Pode ser a internet oscilando ou o servidor demorando. Tente de novo; se
        continuar, avise um admin no grupo.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button onClick={() => retry()}>Tentar de novo</Button>
        <ButtonLink variant="secundario" href="/">
          Ir para o início
        </ButtonLink>
      </div>
    </section>
  );
}
