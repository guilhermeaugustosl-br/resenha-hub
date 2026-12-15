"use client";

import { useState } from "react";

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Navegador sem permissão de área de transferência: seleciona um campo escondido.
    const el = document.createElement("textarea");
    el.value = text;
    el.setAttribute("readonly", "");
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand("copy");
    el.remove();
    return ok;
  }
}

/** Valor com botão de copiar. Senha fica escondida até tocar em "Mostrar". */
export function CopyField({ value, secret = false, label }: { value: string; secret?: boolean; label: string }) {
  const [shown, setShown] = useState(!secret);
  const [copied, setCopied] = useState(false);

  return (
    <div className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/70 p-1.5 pl-3">
      <code
        className={`min-w-0 flex-1 truncate font-mono text-base text-cream ${shown ? "" : "tracking-[0.3em] text-zinc-500"}`}
        aria-label={shown ? undefined : `${label}: escondida`}
      >
        {shown ? value : "••••••"}
      </code>
      {secret && (
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          className="btn min-h-9 rounded-md px-2.5 text-xs text-zinc-400 hover:text-zinc-100"
          aria-pressed={shown}
        >
          {shown ? "Esconder" : "Mostrar"}
        </button>
      )}
      <button
        type="button"
        onClick={async () => {
          if (await copy(value)) {
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }
        }}
        className={`btn min-h-9 rounded-md border px-3 text-xs ${
          copied
            ? "border-emerald-700 bg-emerald-950/60 text-emerald-300"
            : "border-amber-500/40 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20"
        }`}
        aria-label={`Copiar ${label}`}
      >
        {copied ? "Copiado!" : "Copiar"}
      </button>
      <span role="status" className="sr-only">
        {copied ? `${label} copiado` : ""}
      </span>
    </div>
  );
}
