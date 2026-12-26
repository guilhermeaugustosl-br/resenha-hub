"use client";

import { useId, useRef, type ReactNode } from "react";
import { SubmitButton } from "@/components/submit-button";
import { buttonClass } from "@/components/ui";

/**
 * Botão que pergunta antes: abre uma janela por cima da página (o resto fica
 * escurecido) e só roda a ação depois do "Sim". Para o que não tem volta.
 * `yesVariant` troca o vermelho do "Sim" quando a ação é o fim normal, não um estrago.
 */
export function ConfirmButton({
  action,
  fields,
  title,
  text,
  yes,
  yesVariant = "perigo",
  pending,
  no,
  className,
  label,
  disabled,
  children,
}: {
  action: (form: FormData) => Promise<void>;
  fields: Record<string, string>;
  title: string;
  text: ReactNode;
  yes: string;
  yesVariant?: "principal" | "perigo";
  pending: string;
  no: string;
  className: string;
  /** Nome para leitor de tela, quando o botão é só um ícone. */
  label?: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className={className} aria-label={label} disabled={disabled}>
        {children}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        // Toque fora da caixa (no fundo escuro) fecha sem fazer nada.
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
        className="m-auto w-[min(92vw,22rem)] rounded-cartao border border-zinc-700 bg-zinc-950 p-0 text-zinc-100 shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-[2px]"
      >
        <form action={action} className="flex flex-col gap-4 p-5">
          {Object.entries(fields).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <h2 id={titleId} className="font-display text-xl font-bold uppercase text-cream">
            {title}
          </h2>
          <div className="flex flex-col gap-2 text-sm text-zinc-300">{text}</div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" autoFocus onClick={() => dialog.current?.close()} className={buttonClass("secundario")}>
              {no}
            </button>
            <SubmitButton pending={pending} className={buttonClass(yesVariant)}>
              {yes}
            </SubmitButton>
          </div>
        </form>
      </dialog>
    </>
  );
}
