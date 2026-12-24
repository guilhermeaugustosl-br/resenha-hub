import type { ComponentProps, ReactNode } from "react";
import { PasswordInput } from "@/components/password-input";

export function Field({
  label,
  name,
  error,
  hint,
  ...input
}: ComponentProps<"input"> & { label: string; name: string; error?: string; hint?: ReactNode }) {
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

export function Button({ className = "", ...props }: ComponentProps<"button">) {
  return (
    <button
      className={`rounded-md bg-amber-500 px-4 py-2 font-display text-base font-bold uppercase tracking-wider text-zinc-950 shadow-[0_0_0_1px_rgb(0_0_0/0.2),0_6px_20px_-8px_rgb(232_159_26/0.6)] hover:bg-amber-400 disabled:opacity-50 ${className}`}
      {...props}
    />
  );
}

export function Alert({ kind, children }: { kind: "error" | "ok"; children: ReactNode }) {
  const cls = kind === "error" ? "border-red-800 bg-red-950/50 text-red-300" : "border-emerald-800 bg-emerald-950/50 text-emerald-300";
  return (
    <p role={kind === "error" ? "alert" : "status"} className={`rounded-md border px-3 py-2 text-sm ${cls}`}>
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
