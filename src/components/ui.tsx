import type { ComponentProps, ReactNode } from "react";

export function Field({
  label,
  name,
  error,
  hint,
  ...input
}: ComponentProps<"input"> & { label: string; name: string; error?: string; hint?: ReactNode }) {
  const id = input.id ?? `f-${name}`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-zinc-300">
        {label}
      </label>
      <input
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
      className={`btn btn-glow bg-amber-500 px-5 py-2.5 text-base text-zinc-950 hover:bg-amber-400 disabled:opacity-50 ${className}`}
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
    <section className="relative surface border-t-4 border-t-amber-500 p-5 sm:p-6">
      <h1 className="mb-4 text-4xl leading-none font-bold">{title}</h1>
      {children}
    </section>
  );
}
