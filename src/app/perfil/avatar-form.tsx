"use client";

import { startTransition, useActionState, useRef, useState, useTransition } from "react";
import { applySteamAvatar, removeAvatar, uploadAvatar } from "@/app/actions/profile";
import type { FormState } from "@/app/actions/types";
import { PlayerAvatar } from "@/components/player-avatar";
import { Alert, Button } from "@/components/ui";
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
    <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-zinc-700 pb-6">
      <PlayerAvatar
        nickname={nickname}
        url={avatarUrl}
        className="size-20 bg-amber-500 text-4xl text-zinc-950"
      />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
        <span className="text-sm font-medium text-zinc-100">Foto de perfil</span>
        <input ref={input} type="file" accept="image/*" className="sr-only" tabIndex={-1} onChange={onPick} aria-label="Escolher foto" />
        <Button type="button" variant="secundario" disabled={busy} onClick={() => input.current?.click()}>
          {preparing || upPending ? "Enviando…" : avatarUrl ? "Trocar foto" : "Enviar foto"}
          </Button>
        {hasSteamId ? (
          <form action={steamAction} onSubmit={() => setLast("steam")}>
            <Button variant="leve" disabled={busy}>
                {steamPending ? "Buscando…" : "Usar a foto da Steam"}
              </Button>
          </form>
        ) : (
          <span className="text-meta text-zinc-400">Salve o SteamID64 abaixo para usar a foto da Steam.</span>
        )}
        {avatarUrl && (
          <form action={rmAction} onSubmit={() => setLast("rm")}>
            <Button variant="leve" disabled={busy}>
              Remover foto
            </Button>
          </form>
        )}
        {localError && <Alert kind="error">{localError}</Alert>}
        {!localError && state.error && <Alert kind="error">{state.error}</Alert>}
        {!localError && state.ok && <Alert kind="ok">{state.ok}</Alert>}
      </div>
    </div>
  );
}
