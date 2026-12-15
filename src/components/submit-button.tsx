"use client";

import type { ComponentProps, ReactNode } from "react";
import { useFormStatus } from "react-dom";

/**
 * Botão de formulário que trava (e troca o texto por `pending`, se houver)
 * enquanto a ação roda.
 * Evita toque duplo no celular (entrar duas vezes, salvar placar duas vezes).
 */
export function SubmitButton({
  children,
  pending: pendingLabel,
  disabled,
  className = "",
  ...props
}: ComponentProps<"button"> & { pending?: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      aria-busy={pending || undefined}
      className={`aria-busy:cursor-wait aria-busy:opacity-60 ${className}`}
      {...props}
    >
      {pending && <span aria-hidden className="spinner mr-1.5 size-[0.9em] align-[-0.1em]" />}
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
