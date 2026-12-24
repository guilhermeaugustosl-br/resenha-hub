import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";
import { PasswordInput } from "@/components/password-input";

/*
 * Peças base do site. `Field`, `Button`, `Alert` e `Card` sem opção nenhuma têm a
 * aparência de sempre; `novo` e `variant` ligam o visual do Design System, e a troca é
 * feita tela por tela. Guia de uso: docs/identidade-visual.md.
 */

/* ---------------------------------------------------------------- campos */

const CONTROL =
  "min-h-11 w-full rounded-controle border border-linha-campo bg-zinc-950 px-3 text-base text-zinc-100 focus:border-amber-500 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-ruim";

type FieldText = { label: string; name: string; error?: string; hint?: ReactNode };

/** Ids e atributos que ligam o campo à dica e ao erro para o leitor de tela. */
function controlProps(id: string, error?: string, hint?: ReactNode) {
  return {
    id,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? `${id}-err` : hint ? `${id}-hint` : undefined,
  };
}

function FieldShell({ id, label, error, hint, children }: Omit<FieldText, "name"> & { id: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium text-zinc-100">
        {label}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-meta text-zinc-400">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-err`} className="flex items-center gap-1.5 text-sm text-ruim">
          <Icon name="alerta" className="size-4" />
          {error}
        </p>
      )}
    </div>
  );
}

export function Field({
  label,
  name,
  error,
  hint,
  novo,
  ...input
}: ComponentProps<"input"> & FieldText & { novo?: boolean }) {
  const id = input.id ?? `f-${name}`;
  const Input = input.type === "password" ? PasswordInput : "input";
  if (novo) {
    return (
      <FieldShell id={id} label={label} error={error} hint={hint}>
        <Input name={name} className={CONTROL} {...controlProps(id, error, hint)} {...input} />
      </FieldShell>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-zinc-300">
        {label}
      </label>
      <Input
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100 outline-none focus:border-amber-500 aria-invalid:border-red-500"
        {...input}
      />
      {hint && !error && <p className="text-xs text-zinc-500">{hint}</p>}
      {error && (
        <p id={`${id}-err`} className="text-xs text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}

export function Select({ label, name, error, hint, ...select }: ComponentProps<"select"> & FieldText) {
  const id = select.id ?? `f-${name}`;
  return (
    <FieldShell id={id} label={label} error={error} hint={hint}>
      <select name={name} className={CONTROL} {...controlProps(id, error, hint)} {...select} />
    </FieldShell>
  );
}

export function Textarea({ label, name, error, hint, ...textarea }: ComponentProps<"textarea"> & FieldText) {
  const id = textarea.id ?? `f-${name}`;
  return (
    <FieldShell id={id} label={label} error={error} hint={hint}>
      <textarea name={name} rows={4} className={`${CONTROL} py-2.5`} {...controlProps(id, error, hint)} {...textarea} />
    </FieldShell>
  );
}

/* ---------------------------------------------------------------- botões */

const VARIANT = {
  /** A ação da tela. Um por bloco. */
  principal:
    "bg-linear-to-b from-amber-400 to-amber-500 text-zinc-950 shadow-[inset_0_1px_0_rgb(255_226_160/0.4),inset_0_-2px_0_var(--color-amber-700)] hover:from-amber-300 hover:to-amber-400",
  secundario: "border border-linha-campo bg-zinc-900 text-zinc-100 hover:border-amber-500 hover:text-amber-300",
  /** Sem contorno, para ação de apoio. */
  leve: "text-zinc-300 hover:bg-superficie-alta hover:text-zinc-100",
  confirmar: "bg-ok text-zinc-950 hover:bg-ok/90",
  perigo: "border border-ruim text-ruim hover:bg-ruim/15",
} as const;

export type ButtonVariant = keyof typeof VARIANT;

/** Classes do botão novo, para usar também no `SubmitButton`. */
export function buttonClass(variant: ButtonVariant = "principal", size: "md" | "lg" = "md") {
  const tamanho = size === "lg" ? "min-h-13 px-8 text-[1.375rem]" : "min-h-11 px-4 text-lg";
  return `btn rounded-controle leading-none whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 ${tamanho} ${VARIANT[variant]}`;
}

export function Button({
  variant,
  size,
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant; size?: "md" | "lg" }) {
  const look = variant
    ? buttonClass(variant, size)
    : "rounded-md bg-amber-500 px-4 py-2 font-display text-base font-bold uppercase tracking-wider text-zinc-950 shadow-[0_0_0_1px_rgb(0_0_0/0.2),0_6px_20px_-8px_rgb(232_159_26/0.6)] hover:bg-amber-400 disabled:opacity-50";
  return <button className={`${look} ${className}`} {...props} />;
}

/** Link com cara de botão: para navegar, não para executar ação. */
export function ButtonLink({
  variant,
  size,
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: "md" | "lg" }) {
  return <Link className={`${buttonClass(variant, size)} ${className}`} {...props} />;
}

/* ------------------------------------------------- avisos, cartões e selos */

const ALERT: Record<"error" | "ok" | "info", { icon: IconName; border: string; text: string }> = {
  error: { icon: "alerta", border: "border-ruim/50", text: "text-ruim" },
  ok: { icon: "ok", border: "border-ok/50", text: "text-ok" },
  info: { icon: "info", border: "border-azul/60", text: "text-azul-hi" },
};

type AlertProps =
  | { kind: "error" | "ok"; novo?: boolean; children: ReactNode }
  /** Informação só existe no visual novo. */
  | { kind: "info"; novo: true; children: ReactNode };

export function Alert({ kind, novo, children }: AlertProps) {
  const role = kind === "error" ? "alert" : "status";
  if (novo) {
    const a = ALERT[kind];
    return (
      <div role={role} className={`flex items-start gap-3 rounded-controle border bg-zinc-900 px-4 py-3 text-sm text-zinc-100 ${a.border}`}>
        <Icon name={a.icon} className={`size-5 ${a.text}`} />
        <div className="min-w-0">{children}</div>
      </div>
    );
  }
  const cls = kind === "error" ? "border-red-800 bg-red-950/50 text-red-300" : "border-emerald-800 bg-emerald-950/50 text-emerald-300";
  return (
    <p role={role} className={`rounded-md border px-3 py-2 text-sm ${cls}`}>
      {children}
    </p>
  );
}

export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="relative overflow-hidden surface p-5 sm:p-6">
      <span aria-hidden className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-amber-500 to-transparent" />
      <h1 className="mb-4 text-2xl font-bold">{title}</h1>
      {children}
    </section>
  );
}

/** Cartão novo. `destaque` é o bloco principal da página: no máximo um. */
export function Panel({ destaque, className = "", ...props }: ComponentProps<"section"> & { destaque?: boolean }) {
  return <section className={`${destaque ? "painel-destaque" : "painel"} p-4 sm:p-6 ${className}`} {...props} />;
}

const TONE = {
  neutro: "bg-superficie-alta text-zinc-300",
  ouro: "bg-amber-500/15 text-amber-300",
  azul: "bg-azul/17 text-azul-hi",
  ok: "bg-ok/12 text-ok",
  ruim: "bg-ruim/12 text-ruim",
  /** Só para resultado de partida. */
  vitoria: "bg-vitoria/12 text-vitoria",
  derrota: "bg-derrota/12 text-derrota-hi",
} as const;

/** Selo de estado. O texto sempre diz o estado; a cor só reforça. */
export function Badge({ tone = "neutro", dot, children }: { tone?: keyof typeof TONE; dot?: boolean; children: ReactNode }) {
  return (
    <span className={`inline-flex h-6 items-center gap-2 rounded-controle px-2 text-meta font-semibold whitespace-nowrap ${TONE[tone]}`}>
      {dot && <span aria-hidden className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}
