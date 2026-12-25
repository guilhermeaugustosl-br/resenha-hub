"use client";

import { useState, type ComponentProps } from "react";

// Campo de senha com o "olhinho". Só alterna o tipo do input; o valor digitado não sai do campo.
export function PasswordInput({ className = "", ...props }: ComponentProps<"input">) {
  const [visible, setVisible] = useState(false);
  const label = visible ? "Ocultar senha" : "Mostrar senha";
  return (
    <div className="relative">
      <input
        {...props}
        type={visible ? "text" : "password"}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        // O Edge tem um olhinho próprio, que ficaria em dobro.
        className={`w-full pr-11 [&::-ms-reveal]:hidden ${className}`}
      />
      <button
        type="button"
        aria-label={label}
        title={label}
        // Não tira o foco do campo (no celular, o teclado fecharia).
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setVisible((v) => !v)}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-controle text-zinc-400 hover:text-amber-300"
      >
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
          {visible && <path d="M4 4l16 16" />}
        </svg>
      </button>
    </div>
  );
}
