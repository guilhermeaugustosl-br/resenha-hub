import Link from "next/link";
import { useId, type ComponentProps, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";
import { PasswordInput } from "@/components/password-input";

/*
 * Peças base do site: campos, botões, avisos, cartões e selos.
 * Guia de uso: docs/identidade-visual.md.
 */

/* ---------------------------------------------------------------- campos */

const CONTROL =
  "block min-h-11 w-full rounded-controle border border-linha-campo bg-zinc-950 px-3 text-base text-zinc-100 focus:border-amber-500 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:nao aria-invalid:border-ruim";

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
      <div className="mb-2 flex flex-wrap items-baseline gap-x-1.5 text-sm">
        <label htmlFor={id} className="font-medium text-zinc-100">
          {label}
        </label>
        {/* Fora do rótulo, para o nome do campo ficar limpo. O leitor de tela já avisa pelo `required`. */}
        {required && (
          <span aria-hidden className="text-zinc-400">
            (obrigatório)
          </span>
        )}
      </div>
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

export function Field({ label, error, hint, ...input }: ComponentProps<"input"> & FieldText) {
  const control = useControl({ ...input, label, error, hint });
  const Input = input.type === "password" ? PasswordInput : "input";
  return (
    <FieldShell id={control.id} label={label} error={error} hint={hint} required={input.required}>
      <Input {...input} {...control} />
    </FieldShell>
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

/** Caixa de marcar. A linha inteira é tocável. */
export function Check({ label, error, hint, className = "", ...input }: Omit<ComponentProps<"input">, "type"> & { label: ReactNode; error?: string; hint?: ReactNode }) {
  const auto = useId();
  const id = input.id ?? auto;
  return (
    <div className={className}>
      <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3 py-1 text-sm text-zinc-100 has-disabled:cursor-not-allowed has-disabled:opacity-50">
        <input
          {...input}
          type="checkbox"
          aria-invalid={error ? true : undefined}
          aria-describedby={[hint && `${id}-hint`, error && `${id}-err`].filter(Boolean).join(" ") || undefined}
          className="size-5 shrink-0 accent-amber-500"
        />
        <span className="min-w-0">{label}</span>
      </label>
      {hint && (
        <p id={`${id}-hint`} className="pl-8 text-meta text-zinc-400">
          {hint}
        </p>
      )}
      <div aria-live="polite">
        {error && (
          <p id={`${id}-err`} className="mt-1 pl-8 text-sm text-ruim">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- botões */

/* `not-disabled` e não `enabled`: as mesmas classes vão no ButtonLink, que é um <a>. */
const VARIANT = {
  /** A ação da tela. Um por bloco. */
  principal:
    "bg-linear-to-b from-amber-400 to-amber-500 text-zinc-950 shadow-[inset_0_1px_0_rgb(255_226_160/0.4),inset_0_-2px_0_var(--color-amber-700)] not-disabled:hover:from-amber-300 not-disabled:hover:to-amber-400",
  secundario: "border border-linha-campo bg-zinc-900 text-zinc-100 shadow-[inset_0_-2px_0_rgb(0_0_0/0.35)] not-disabled:hover:border-amber-500 not-disabled:hover:text-amber-300",
  /** Sem contorno, para ação de apoio. */
  leve: "text-zinc-300 not-disabled:hover:bg-superficie-alta not-disabled:hover:text-zinc-100",
  confirmar: "bg-ok text-zinc-950 shadow-[inset_0_1px_0_rgb(255_255_255/0.3),inset_0_-2px_0_rgb(0_0_0/0.25)] not-disabled:hover:bg-ok/90",
  perigo: "border border-ruim text-ruim not-disabled:hover:bg-ruim/10",
} as const;

export type ButtonVariant = keyof typeof VARIANT;

/** Classes do botão, para usar também no `SubmitButton`. */
export function buttonClass(variant: ButtonVariant = "principal", size: "sm" | "md" | "lg" = "md") {
  const tamanho = {
    /** Apoio discreto: a área de toque passa 6px da borda em cima e embaixo (44px). */
    sm: "relative min-h-8 px-3 py-1 text-sm after:absolute after:inset-x-0 after:-inset-y-1.5",
    md: "min-h-11 px-4 py-2 text-lg",
    lg: "min-h-13 px-8 py-2 text-[1.375rem]",
  }[size];
  return `btn max-w-full rounded-controle text-center leading-tight motion-reduce:transform-none! disabled:cursor-not-allowed disabled:opacity-50 ${tamanho} ${VARIANT[variant]}`;
}

export function Button({
  variant,
  size,
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant; size?: "md" | "lg" }) {
  return <button className={`${buttonClass(variant, size)} ${className}`} {...props} />;
}

/**
 * Link com cara de botão: para navegar, não para executar ação.
 * Link não trava: quando a ação não está disponível, use `<Button disabled>`.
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

export function Alert({ kind, children }: { kind: keyof typeof ALERT; children: ReactNode }) {
  const a = ALERT[kind];
  return (
    <div role={kind === "error" ? "alert" : "status"} className={`flex items-start gap-3 rounded-controle border bg-zinc-900 px-4 py-3 text-sm text-zinc-100 ${a.border}`}>
      <Icon name={a.icon} className={`chega size-5 ${a.text}`} />
      <div className="min-w-0 wrap-anywhere">{children}</div>
    </div>
  );
}

/** Cartão com título. `as="h1"` quando o cartão é a página inteira (entrar, criar lobby). */
export function Card({ title, as: Title = "h2", children }: { title: string; as?: "h1" | "h2"; children: ReactNode }) {
  return (
    <Panel>
      <Title className={`mb-4 leading-tight font-bold ${Title === "h1" ? "text-3xl" : "text-xl"}`}>{title}</Title>
      {children}
    </Panel>
  );
}

/** Cartão. `destaque` é o bloco principal da página: no máximo um. */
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
