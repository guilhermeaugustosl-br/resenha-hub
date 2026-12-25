"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { Button } from "@/components/ui";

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
    <div className="flex flex-wrap items-center gap-1 rounded-controle border border-zinc-700 bg-zinc-950 p-1 pl-3">
      <code
        className={`min-w-16 flex-1 truncate font-mono text-base ${shown ? "text-zinc-100" : "tracking-[0.3em] text-zinc-400"}`}
        aria-label={shown ? undefined : `${label}: escondida`}
      >
        {shown ? value : "••••••"}
      </code>
      {secret && (
        <Button type="button" variant="leve" onClick={() => setShown((s) => !s)} aria-pressed={shown} className="px-3">
          {shown ? "Esconder" : "Mostrar"}
        </Button>
      )}
      <Button
        type="button"
        variant="secundario"
        onClick={async () => {
          if (await copy(value)) {
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }
        }}
        className={`px-3 ${copied ? "border-ok! text-ok!" : ""}`}
        aria-label={`Copiar ${label}`}
      >
        {copied && <Icon name="ok" className="chega size-4" />}
        {copied ? "Copiado!" : "Copiar"}
      </Button>
      <span role="status" className="sr-only">
        {copied ? `${label} copiado` : ""}
      </span>
    </div>
  );
}
