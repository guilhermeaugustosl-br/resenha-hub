"use client";

import { useLinkStatus } from "next/link";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui";

/** Com internet lenta, a rodinha mostra que o toque valeu. Tem lugar próprio, para o texto não andar. */
function Indo({ children }: { children: ReactNode }) {
  const { pending } = useLinkStatus();
  return (
    <span className="relative">
      {children}
      {pending && (
        <span aria-hidden className="surge absolute top-1/2 -left-6 -mt-2 flex text-base [animation-delay:120ms]">
          <span className="spinner" />
        </span>
      )}
    </span>
  );
}

/** A ação da página de chegada: o mesmo botão, com o mesmo brilho, em todo lugar em que aparece. */
export function BotaoAcesso({ size, className = "", children = "Pedir acesso" }: { size?: "lg"; className?: string; children?: ReactNode }) {
  return (
    <ButtonLink href="/pedir-acesso" size={size} className={`reluz ${className}`}>
      <Indo>{children}</Indo>
    </ButtonLink>
  );
}
