import Link from "next/link";
import { useId, type ComponentProps, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";
import { PasswordInput } from "@/components/password-input";

/*
 * Peças base do site. `Field`, `Button`, `Alert` e `Card` sem opção nenhuma têm a
 * aparência de sempre; `novo` e `variant` ligam o visual do Design System, e a troca é
 * feita tela por tela. Guia de uso: docs/identidade-visual.md.
 */

/* ---------------------------------------------------------------- campos */

const CONTROL =
  "block min-h-11 w-full rounded-controle border border-linha-campo bg-zinc-950 px-3 text-base text-zinc-100 focus:border-amber-500 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-ruim";

type FieldText = { label: string; name: string; error?: string; hint?: ReactNode };

type ControlProps = FieldText & {
  id?: string;
  className?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: ComponentProps<"input">["aria-invalid"];
};

/** Atributos do campo: id único, aparência e a ligação com a dica e o erro. Soma o que a tela passar. */
function useControl({ id, name, error, hint, className = "", ...aria }: ControlProps) {
  const auto = useId();
  const controlId = id ?? `${name}-${auto}`;
  const describedBy = [hint && `${controlId}-hint`, error && `${controlId}-err`, aria["aria-describedby"]];
  return {
    id: controlId,
    name,
    className: `${CONTROL} ${className}`,
    "aria-invalid": error ? true : aria["aria-invalid"],
    "aria-describedby": describedBy.filter(Boolean).join(" ") || undefined,
  };
}

function FieldShell({
  id,
  label,
  error,
  hint,
  required,
  children,
}: Omit<FieldText, "name"> & { id: string; required?: boolean; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-medium text-zinc-100">
        {label}
        {/* O leitor de tela já avisa pelo `required` do campo. */}
        {required && (
          <span aria-hidden className="font-normal text-zinc-400">
            {" "}
            (obrigatório)
          </span>
        )}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="mt-2 text-meta text-zinc-400">
          {hint}
        </p>
      )}
      {/* Fica sempre na página: assim o leitor de tela anuncia o erro quando ele aparece. */}
      <div aria-live="polite">
        {error && (
          <p id={`${id}-err`} className="mt-2 flex items-start gap-1.5 text-sm text-ruim">
            <Icon name="alerta" className="mt-0.5 size-4" />
            <span className="min-w-0 wrap-anywhere">{error}</span>
          </p>
        )}
      </div>
    </div>
  );
}

function NewField({ label, error, hint, ...input }: ComponentProps<"input"> & FieldText) {
  const control = useControl({ ...input, label, error, hint });
  const Input = input.type === "password" ? PasswordInput : "input";
  return (
    <FieldShell id={control.id} label={label} error={error} hint={hint} required={input.required}>
      <Input {...input} {...control} />
    </FieldShell>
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
  if (novo) return <NewField label={label} name={name} error={error} hint={hint} {...input} />;
  const id = input.id ?? `f-${name}`;
  const Input = input.type === "password" ? PasswordInput : "input";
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

export function Select({ label, error, hint, ...select }: ComponentProps<"select"> & FieldText) {
  const control = useControl({ ...select, label, error, hint });
  return (
    <FieldShell id={control.id} label={label} error={error} hint={hint} required={select.required}>
      <select {...select} {...control} />
    </FieldShell>
  );
}

export function Textarea({ label, error, hint, ...textarea }: ComponentProps<"textarea"> & FieldText) {
  const control = useControl({ ...textarea, label, error, hint });
  return (
    <FieldShell id={control.id} label={label} error={error} hint={hint} required={textarea.required}>
      <textarea rows={4} {...textarea} {...control} className={`py-2.5 ${control.className}`} />
    </FieldShell>
  );
}

/* ---------------------------------------------------------------- botões */

/* `not-disabled` e não `enabled`: as mesmas classes vão no ButtonLink, que é um <a>. */
const VARIANT = {
  /** A ação da tela. Um por bloco. */
  principal:
    "bg-linear-to-b from-amber-400 to-amber-500 text-zinc-950 shadow-[inset_0_1px_0_rgb(255_226_160/0.4),inset_0_-2px_0_var(--color-amber-700)] not-disabled:hover:from-amber-300 not-disabled:hover:to-amber-400",
  secundario: "border border-linha-campo bg-zinc-900 text-zinc-100 not-disabled:hover:border-amber-500 not-disabled:hover:text-amber-300",
  /** Sem contorno, para ação de apoio. */
  leve: "text-zinc-300 not-disabled:hover:bg-superficie-alta not-disabled:hover:text-zinc-100",
  confirmar: "bg-ok text-zinc-950 not-disabled:hover:bg-ok/90",
  perigo: "border border-ruim text-ruim not-disabled:hover:bg-ruim/10",
} as const;

export type ButtonVariant = keyof typeof VARIANT;

/** Classes do botão novo, para usar também no `SubmitButton`. */
export function buttonClass(variant: ButtonVariant = "principal", size: "md" | "lg" = "md") {
  const tamanho = size === "lg" ? "min-h-13 px-8 py-2 text-[1.375rem]" : "min-h-11 px-4 py-2 text-lg";
  return `btn max-w-full rounded-controle text-center leading-tight motion-reduce:transform-none! disabled:cursor-not-allowed disabled:opacity-50 ${tamanho} ${VARIANT[variant]}`;
}

/** `size` só existe junto de `variant`: o botão de sempre tem um tamanho só. */
type ButtonLook = { variant: ButtonVariant; size?: "md" | "lg" } | { variant?: undefined; size?: never };

export function Button({ variant, size, className = "", ...props }: ComponentProps<"button"> & ButtonLook) {
  const look = variant
    ? buttonClass(variant, size)
    : "rounded-md bg-amber-500 px-4 py-2 font-display text-base font-bold uppercase tracking-wider text-zinc-950 shadow-[0_0_0_1px_rgb(0_0_0/0.2),0_6px_20px_-8px_rgb(232_159_26/0.6)] hover:bg-amber-400 disabled:opacity-50";
  return <button className={`${look} ${className}`} {...props} />;
}

/**
 * Link com cara de botão: para navegar, não para executar ação.
 * Link não trava: quando a ação não está disponível, use `<Button variant disabled>`.
 */
export function ButtonLink({
  variant,
  size,
  className = "",
  ...props
}: Omit<ComponentProps<typeof Link>, "aria-disabled"> & {
  variant?: ButtonVariant;
  size?: "md" | "lg";
  "aria-disabled"?: never;
}) {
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
        <div className="min-w-0 wrap-anywhere">{children}</div>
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
    <span className={`inline-flex min-h-6 max-w-full items-center gap-2 rounded-controle px-2 py-0.5 text-meta font-semibold ${TONE[tone]}`}>
      {dot && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />}
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </span>
  );
}
