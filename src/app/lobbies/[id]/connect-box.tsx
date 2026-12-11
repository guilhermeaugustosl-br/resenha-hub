"use client";

import { useState } from "react";

/** Comando de conexão (com senha): só é renderizado para quem tem vaga confirmada. */
export function ConnectBox({
  name,
  command,
  steamUrl,
}: {
  name: string;
  command: string;
  steamUrl: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <section className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <a
          href={steamUrl}
          className="rounded-md bg-emerald-500 px-4 py-2 font-semibold text-zinc-950 hover:bg-emerald-400"
        >
          Conectar no servidor
        </a>
        <span className="text-xs text-zinc-400">
          Abre o CS2 pela Steam já entrando em <strong>{name}</strong>.
        </span>
      </div>
      <p className="mb-2 text-sm text-zinc-300">
        Se não abrir, cole no console do CS2:
      </p>
      <div className="flex gap-2">
        <code className="flex-1 overflow-x-auto rounded-md bg-zinc-950 px-3 py-2 font-mono text-sm">
          {command}
        </code>
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(command);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
          className="rounded-md bg-amber-500 px-3 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
        >
          {copied ? "Copiado" : "Copiar"}
        </button>
      </div>
      <p className="mt-2 text-xs text-zinc-500">
        Não repasse: só os 10 confirmados veem isto.
      </p>
    </section>
  );
}
