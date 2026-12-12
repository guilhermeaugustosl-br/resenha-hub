import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { CONFIRM_NEXT } from "@/lib/email-confirmation";
import { safeNext } from "@/lib/safe-next";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Destino do link que o Supabase manda por e-mail (troca de senha e
 * confirmação do cadastro). Aceita o formato com `code` (padrão) e com
 * `token_hash` (template próprio).
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  let next = safeNext(url.searchParams.get("next"));
  if (type === "signup" || type === "email" || type === "invite") next = CONFIRM_NEXT;

  const supabase = await createSupabaseServerClient();
  let ok = false;
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    ok = !error;
    // Link de cadastro que caiu na página inicial (o proxy supõe troca de
    // senha): o tipo de login da sessão diz que era confirmação de e-mail.
    if (ok && data.session && isSignupSession(data.session.access_token)) next = CONFIRM_NEXT;
  } else if (tokenHash && type) {
    ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;
  }

  const dest = url.clone();
  dest.search = "";
  if (!ok && next === CONFIRM_NEXT) {
    // Confirmação do cadastro. Se o Supabase devolveu um `code`, o e-mail já foi
    // confirmado lá; só não deu para abrir a sessão aqui (link aberto em outro
    // navegador ou celular). Aí basta entrar com e-mail e senha.
    dest.pathname = "/login";
    const failed = url.searchParams.has("error") || url.searchParams.has("error_code") || !code;
    dest.searchParams.set("aviso", failed ? "link-vencido" : "email-confirmado");
    return NextResponse.redirect(dest);
  }
  if (ok) {
    dest.pathname = next;
  } else {
    dest.pathname = "/esqueci-senha";
    dest.searchParams.set("erro", "link");
  }
  return NextResponse.redirect(dest);
}

/** A sessão veio de um link de confirmação de cadastro? (claim `amr` do token) */
function isSignupSession(accessToken: string): boolean {
  try {
    const payload = JSON.parse(Buffer.from(accessToken.split(".")[1], "base64url").toString());
    const amr: { method?: string }[] = Array.isArray(payload.amr) ? payload.amr : [];
    return amr.some((a) => a.method === "email/signup" || a.method === "invite");
  } catch {
    return false;
  }
}
