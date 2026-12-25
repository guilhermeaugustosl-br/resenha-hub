"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { LogoMark } from "@/components/logo";
import { Alert, Button, buttonClass } from "@/components/ui";
import { detectPlatform } from "@/lib/install-app";
import type { ShareResult } from "@/lib/share-result";
import { drawResultImage } from "./result-image";

type Ready = { file: File; url: string; canShare: boolean };
type Status = "idle" | "busy" | "shared" | "downloaded" | "offer" | "error";

function download({ url, file }: Ready) {
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
}

/**
 * "Compartilhar resultado": gera a arte no navegador. No celular abre o
 * compartilhamento do aparelho com o arquivo; no computador baixa a imagem.
 */
export function ShareResultButton({ data }: { data: ShareResult }) {
  const marks = useRef<HTMLSpanElement>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [ready, setReady] = useState<Ready | null>(null);

  // Solta a imagem da memória ao trocar por outra ou sair da página.
  useEffect(() => () => void (ready && URL.revokeObjectURL(ready.url)), [ready]);

  async function share(r: Ready) {
    try {
      // Só o arquivo: com texto junto, alguns apps descartam a imagem.
      await navigator.share({ files: [r.file] });
      setStatus("shared");
    } catch (e) {
      // Fechou a janela de compartilhar: não é erro.
      if (e instanceof DOMException && e.name === "AbortError") setStatus("idle");
      // O navegador recusou (ex.: passou tempo demais desde o toque): a pessoa toca de novo ou baixa.
      else setStatus("offer");
    }
  }

  async function run() {
    setStatus("busy");
    let r: Ready;
    try {
      const [logo, trophy, star] = marks.current!.querySelectorAll("svg");
      const blob = await drawResultImage(data, { logo, trophy, star });
      const file = new File([blob], data.fileName, { type: "image/png" });
      r = { file, url: URL.createObjectURL(blob), canShare: !!navigator.canShare?.({ files: [file] }) };
    } catch (e) {
      console.error("compartilhar resultado:", e);
      setStatus("error");
      return;
    }
    setReady(r);
    if (detectPlatform(navigator.userAgent, navigator.maxTouchPoints) === "desktop") {
      download(r);
      setStatus("downloaded");
    } else if (r.canShare) await share(r);
    else setStatus("offer");
  }

  return (
    <section aria-label="Compartilhar resultado" className="flex flex-col gap-3">
      <span ref={marks} hidden>
        <LogoMark />
        <Icon name="trofeu" />
        <Icon name="estrela" />
      </span>
      <Button variant="secundario" onClick={run} disabled={status === "busy"} className="w-full sm:w-auto sm:self-center">
        <Icon name="compartilha" />
        {status === "busy" ? "Gerando imagem…" : "Compartilhar resultado"}
      </Button>
      {status === "shared" && <Alert kind="ok">Imagem enviada para o app que você escolheu.</Alert>}
      {status === "downloaded" && <Alert kind="ok">Imagem baixada. Agora é só mandar no grupo.</Alert>}
      {status === "error" && <Alert kind="error">Não deu para gerar a imagem. Confira a internet e tente de novo.</Alert>}
      {status === "offer" && ready && (
        <div className="painel flex flex-col items-center gap-4 p-4 sm:p-6">
          <Alert kind="info">
            {ready.canShare
              ? "A imagem está pronta. Toque em Escolher o app para mandar no grupo."
              : "Este navegador não compartilha imagens. Baixe e mande no grupo pelo WhatsApp."}
          </Alert>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={ready.url} alt="Prévia da imagem do resultado" className="w-full max-w-xs rounded-controle" />
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            {ready.canShare && <Button onClick={() => share(ready)}>Escolher o app</Button>}
            <a href={ready.url} download={ready.file.name} className={buttonClass(ready.canShare ? "secundario" : "principal")}>
              <Icon name="baixa" />
              Baixar imagem
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
