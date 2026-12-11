"use client";

import Link from "next/link";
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
      className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-xl border border-zinc-800 bg-zinc-900/60 p-6 text-center"
    >
      <h1 className="text-xl font-bold">Algo deu errado</h1>
      <p className="text-sm text-zinc-400">
        Pode ser a internet oscilando ou o servidor demorando. Tente de novo; se
        continuar, avise um admin no grupo.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <button
          onClick={() => retry()}
          className="min-h-11 rounded-md bg-amber-500 px-5 py-2 font-semibold text-zinc-950 hover:bg-amber-400"
        >
          Tentar de novo
        </button>
        <Link
          href="/"
          className="flex min-h-11 items-center rounded-md border border-zinc-700 px-5 py-2 font-semibold hover:border-amber-500"
        >
          Ir para o início
        </Link>
      </div>
    </section>
  );
}
