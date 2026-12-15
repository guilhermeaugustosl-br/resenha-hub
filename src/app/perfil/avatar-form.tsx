"use client";

import { startTransition, useActionState, useRef, useState, useTransition } from "react";
import { applySteamAvatar, removeAvatar, uploadAvatar } from "@/app/actions/profile";
import type { FormState } from "@/app/actions/types";
import { PlayerAvatar } from "@/components/player-avatar";
import { Alert } from "@/components/ui";
import { AVATAR_SIZE } from "@/lib/avatar";

/** Recorta no centro, reduz para AVATAR_SIZE e gera WebP (ou JPEG se o navegador não gerar WebP). */
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = AVATAR_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
  bmp.close();
  const toBlob = (type: string) =>
    new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, 0.85));
  const webp = await toBlob("image/webp");
  if (webp?.type === "image/webp") return webp;
  const jpeg = await toBlob("image/jpeg");
  if (!jpeg) throw new Error("encode");
  return jpeg;
}

const linkBtn = "text-sm text-amber-400 underline disabled:opacity-50";

export function AvatarForm({
  nickname,
  avatarUrl,
  hasSteamId,
}: {
  nickname: string;
  avatarUrl: string | null;
  hasSteamId: boolean;
}) {
  const [upState, upAction, upPending] = useActionState<FormState, FormData>(uploadAvatar, {});
  const [steamState, steamAction, steamPending] = useActionState<FormState, FormData>(applySteamAvatar, {});
  const [rmState, rmAction, rmPending] = useActionState<FormState, FormData>(removeAvatar, {});
  const [localError, setLocalError] = useState<string | null>(null);
  const [last, setLast] = useState<"up" | "steam" | "rm" | null>(null);
  const [preparing, startPreparing] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  const state = last === "up" ? upState : last === "steam" ? steamState : last === "rm" ? rmState : {};
  const busy = upPending || steamPending || rmPending || preparing;

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setLocalError(null);
    if (!file.type.startsWith("image/")) {
      setLocalError("Escolha um arquivo de imagem.");
      return;
    }
    startPreparing(async () => {
      let blob: Blob;
      try {
        blob = await shrink(file);
      } catch {
        setLocalError("Não consegui abrir essa imagem. Tente outra (JPG ou PNG).");
        return;
      }
      const fd = new FormData();
      fd.set("avatar", blob, blob.type === "image/webp" ? "foto.webp" : "foto.jpg");
      // Depois de um await o React pede um novo startTransition para a ação.
      startTransition(() => {
        setLast("up");
        upAction(fd);
      });
    });
  }

  return (
    <div className="mb-5 flex items-center gap-4 border-b border-zinc-800 pb-5">
      <PlayerAvatar
        nickname={nickname}
        url={avatarUrl}
        className="size-20 bg-amber-500 text-4xl text-zinc-950 ring-4 ring-amber-500/25"
      />
      <div className="flex min-w-0 flex-col items-start gap-1.5">
        <span className="text-sm font-medium text-zinc-300">Foto de perfil</span>
        <input ref={input} type="file" accept="image/*" className="sr-only" tabIndex={-1} onChange={onPick} aria-label="Escolher foto" />
        <button type="button" className={linkBtn} disabled={busy} onClick={() => input.current?.click()}>
          {preparing || upPending ? "Enviando…" : avatarUrl ? "Trocar foto" : "Enviar foto"}
        </button>
        {hasSteamId ? (
          <form action={steamAction} onSubmit={() => setLast("steam")}>
            <button className={linkBtn} disabled={busy}>
              {steamPending ? "Buscando…" : "Usar a foto da Steam"}
            </button>
          </form>
        ) : (
          <span className="text-xs text-zinc-500">Salve o SteamID64 abaixo para usar a foto da Steam.</span>
        )}
        {avatarUrl && (
          <form action={rmAction} onSubmit={() => setLast("rm")}>
            <button className="text-sm text-zinc-500 underline hover:text-zinc-300 disabled:opacity-50" disabled={busy}>
              Remover foto
            </button>
          </form>
        )}
        {localError && <Alert kind="error">{localError}</Alert>}
        {!localError && state.error && <Alert kind="error">{state.error}</Alert>}
        {!localError && state.ok && <Alert kind="ok">{state.ok}</Alert>}
      </div>
    </div>
  );
}
