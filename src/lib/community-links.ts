/**
 * Links da comunidade (/comunidade): o que ficava na descrição do grupo do
 * WhatsApp, organizado em blocos. Regras puras (sem banco) para testar fácil.
 */
import { z } from "zod";

export const SECTIONS = [
  {
    id: "teamspeak",
    title: "TeamSpeak",
    subtitle: "Onde a resenha acontece na voz. Entra antes da partida para ninguém ficar perdido.",
  },
  {
    id: "servidor",
    title: "Servidor Mix / Treino",
    subtitle: "Servidor próprio da Resenha para mix, treino e aquecimento.",
  },
  {
    id: "comunidade",
    title: "Comunidade",
    subtitle: "Onde mais a galera se encontra.",
  },
] as const;

export type SectionId = (typeof SECTIONS)[number]["id"];

export const KINDS = [
  { id: "copy", label: "Texto para copiar (endereço, comando)" },
  { id: "password", label: "Senha (fica escondida até tocar)" },
  { id: "link", label: "Link (botão)" },
  { id: "video", label: "Vídeo do YouTube" },
] as const;

export type LinkKind = (typeof KINDS)[number]["id"];

export type CommunityLink = {
  id: string;
  section: SectionId;
  kind: LinkKind;
  label: string;
  value: string | null;
  url: string | null;
  note: string | null;
  position: number;
};

/** Só deixa sair link que abre site, Steam ou TeamSpeak. Nada de javascript:, data: etc. */
const SAFE_URL = /^(https?:\/\/[^\s]+|steam:\/\/[^\s]+|ts3server:\/\/[^\s]+)$/i;

export function isSafeUrl(url: string): boolean {
  if (!SAFE_URL.test(url)) return false;
  if (/^https?:/i.test(url)) {
    try {
      new URL(url);
    } catch {
      return false;
    }
  }
  return true;
}

/** Id do vídeo em links youtube.com/watch?v=, youtu.be/, /shorts/ ou /embed/. */
export function youtubeId(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www\.|m\.)/, "");
  let id: string | null = null;
  if (host === "youtu.be") id = u.pathname.slice(1);
  else if (host === "youtube.com") {
    id = u.searchParams.get("v") ?? u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1] ?? null;
  }
  return id && /^[\w-]{6,20}$/.test(id) ? id : null;
}

/** Nome curto do site para mostrar embaixo do botão (inventory.cstrike.app). */
export function siteName(url: string): string {
  if (/^steam:/i.test(url)) return "Abre na Steam";
  if (/^ts3server:/i.test(url)) return "Abre no TeamSpeak";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

const opt = (max: number, msg: string) =>
  z
    .string()
    .trim()
    .max(max, { error: msg })
    .transform((v) => (v === "" ? null : v));

export const communityLinkSchema = z
  .object({
    section: z.enum(SECTIONS.map((s) => s.id) as [SectionId, ...SectionId[]], { error: "Escolha o bloco." }),
    kind: z.enum(KINDS.map((k) => k.id) as [LinkKind, ...LinkKind[]], { error: "Escolha o tipo." }),
    label: z
      .string()
      .trim()
      .min(1, { error: "Dê um nome." })
      .max(80, { error: "Nome com no máximo 80 caracteres." }),
    value: opt(200, "Texto com no máximo 200 caracteres."),
    // "youtube.com/..." colado sem o começo ganha o https://.
    url: opt(500, "Link com no máximo 500 caracteres.")
      .transform((v) => (v && /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(v) ? `https://${v}` : v))
      .refine((v) => v === null || isSafeUrl(v), {
        error: "O link precisa começar com https://, steam:// ou ts3server://.",
      }),
    note: opt(200, "Observação com no máximo 200 caracteres."),
    position: z.coerce
      .number({ error: "Ordem inválida." })
      .int({ error: "Ordem inválida." })
      .min(0, { error: "Ordem inválida." })
      .max(999, { error: "Ordem inválida." })
      .default(0),
  })
  .superRefine((d, ctx) => {
    if ((d.kind === "link" || d.kind === "video") && !d.url)
      ctx.addIssue({ code: "custom", path: ["url"], message: "Esse tipo precisa do link." });
    if (d.kind === "video" && d.url && !youtubeId(d.url))
      ctx.addIssue({ code: "custom", path: ["url"], message: "Cole um link do YouTube." });
    if ((d.kind === "copy" || d.kind === "password") && !d.value)
      ctx.addIssue({ code: "custom", path: ["value"], message: "Esse tipo precisa do texto." });
  });

export type CommunityLinkInput = z.infer<typeof communityLinkSchema>;

/** Agrupa por bloco na ordem da página, cada bloco pela ordem escolhida. */
export function groupBySection(links: CommunityLink[]) {
  return SECTIONS.map((s) => ({
    ...s,
    links: links
      .filter((l) => l.section === s.id)
      .sort((a, b) => a.position - b.position || a.label.localeCompare(b.label, "pt-BR")),
  }));
}
