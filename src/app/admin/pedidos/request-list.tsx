"use client";

import { useActionState, useEffect, useRef } from "react";
import { approveAccessRequest, rejectAccessRequest } from "@/app/actions/access-requests";
import type { FormState } from "@/app/actions/types";
import { CopyButton, inviteMessage } from "@/app/admin/convites/invite-form";
import { Empty, LIST } from "@/components/data";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Badge, buttonClass } from "@/components/ui";
import type { AccessRequestRow } from "@/lib/access-requests";

const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

const STATE = {
  pending: { tone: "ouro", label: "Esperando" },
  waiting: { tone: "azul", label: "Aprovado" },
  joined: { tone: "ok", label: "Entrou" },
  expired: { tone: "neutro", label: "Link vencido" },
  rejected: { tone: "ruim", label: "Recusado" },
} as const;

export function RequestList({ pending, decided }: { pending: AccessRequestRow[]; decided: AccessRequestRow[] }) {
  // O resultado fica aqui em cima: a linha aprovada muda de lista e levaria o link junto.
  const [state, approve, busy] = useActionState<FormState, FormData>(approveAccessRequest, {});
  const result = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.ok || state.error) result.current?.scrollIntoView({ block: "center" });
  }, [state]);

  const row = (r: AccessRequestRow) => {
    const s = STATE[r.state];
    return (
      <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
        <div className="min-w-0 flex-1 basis-60">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <strong className="text-base text-zinc-100 wrap-anywhere">{r.nickname}</strong>
            <Badge tone={s.tone}>{s.label}</Badge>
          </p>
          <p className="text-zinc-300 wrap-anywhere">{r.email}</p>
          {r.message && <p className="mt-1 text-zinc-100 wrap-anywhere">“{r.message}”</p>}
          <p className="mt-1 text-meta text-zinc-400">
            {r.decidedAt
              ? `${r.state === "rejected" ? "recusado" : "aprovado"} por ${r.decidedBy ?? "—"} em ${fmt.format(r.decidedAt)}`
              : `pediu em ${fmt.format(r.createdAt)}`}
            {r.state === "waiting" && (r.emailed ? " · e-mail enviado, falta criar a senha" : " · e-mail não saiu, mande o link")}
          </p>
          {r.notes.map((n) => (
            <p key={n} className="mt-1 text-amber-300">
              {n}
            </p>
          ))}
        </div>
        {r.state !== "joined" && (
          <div className="flex gap-3 max-sm:w-full max-sm:*:flex-1">
            {r.state === "pending" && (
              <form action={rejectAccessRequest}>
                <input type="hidden" name="id" value={r.id} />
                <SubmitButton pending="Recusando…" disabled={busy} aria-label={`Recusar ${r.nickname}`} className={`w-full ${buttonClass("perigo")}`}>
                  Recusar
                </SubmitButton>
              </form>
            )}
            <form action={approve}>
              <input type="hidden" name="id" value={r.id} />
              <SubmitButton
                pending={r.state === "pending" || r.state === "rejected" ? "Aprovando…" : "Gerando…"}
                disabled={busy}
                aria-label={`${r.state === "pending" || r.state === "rejected" ? "Aprovar" : "Mandar outro link para"} ${r.nickname}`}
                className={`w-full ${buttonClass(r.state === "pending" ? "principal" : "secundario")}`}
              >
                {r.state === "pending" || r.state === "rejected" ? "Aprovar" : "Mandar outro link"}
              </SubmitButton>
            </form>
          </div>
        )}
      </li>
    );
  };

  return (
    <>
      <div ref={result} className="empty:hidden">
        {state.error && <Alert kind="error">{state.error}</Alert>}
        {state.ok && state.link && (
          <div className="flex flex-col gap-3">
            <Alert kind={state.emailed ? "ok" : "info"}>{state.ok}</Alert>
            <div className="flex flex-wrap items-center gap-3">
              <input
                readOnly
                value={state.link}
                aria-label="Link de convite"
                className="min-h-11 min-w-0 basis-full rounded-controle border border-linha-campo bg-zinc-950 px-3 font-mono text-sm sm:flex-1 sm:basis-auto"
              />
              {/* `key`: link novo começa sem o "Copiado" do anterior. */}
              <CopyButton key={state.link} text={inviteMessage(state.link)} label="Copiar mensagem" />
              {!state.emailed && (
                <a
                  href={`mailto:${encodeURIComponent(state.mailTo ?? "")}?subject=${encodeURIComponent("Seu acesso ao RESENHA HUB")}&body=${encodeURIComponent(inviteMessage(state.link))}`}
                  className={buttonClass("principal")}
                >
                  Abrir no meu e-mail
                </a>
              )}
            </div>
            <p className="text-sm text-zinc-300">O link só serve para esse e-mail e não aparece de novo depois que você sair desta tela.</p>
          </div>
        )}
      </div>
      <section>
        <h2 className="section-title mb-3 text-xl">Esperando resposta</h2>
        {pending.length ? <ul className={LIST}>{pending.map(row)}</ul> : <Empty>Nenhum pedido esperando.</Empty>}
      </section>
      {decided.length > 0 && (
        <section>
          <h2 className="section-title mb-3 text-xl">Já respondidos</h2>
          <ul className={LIST}>{decided.map(row)}</ul>
        </section>
      )}
    </>
  );
}
