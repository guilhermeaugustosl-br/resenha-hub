/** Partes do robô sem WhatsApp, para testar sem número. */

/** Quantos avisos já enviados ficam guardados (só para não repetir). */
export const KEEP_SENT = 500;

/** Só os avisos bem formados que ainda não foram enviados. */
export function pendingMessages(body, sent) {
  const list = Array.isArray(body?.messages) ? body.messages : [];
  const seen = new Set(sent);
  return list.filter(
    (m) => typeof m?.id === "string" && typeof m?.text === "string" && m.text.trim() && !seen.has(m.id),
  );
}

export function rememberSent(sent, id) {
  return [...sent.filter((s) => s !== id), id].slice(-KEEP_SENT);
}

/** O que fazer quando a conexão com o WhatsApp cai. */
export function onClose(code) {
  // 401 saiu do aparelho, 403 número bloqueado, 440 outro robô com a mesma sessão, 411 sessão inválida.
  if (code === 401 || code === 403 || code === 411 || code === 440) return "stop";
  return "retry";
}

/** Espera entre tentativas: 5 s, 10 s, 20 s... até 5 min. */
export function retryDelay(attempt) {
  return Math.min(5_000 * 2 ** Math.max(0, attempt), 300_000);
}

/** Pergunta ao site o que falta mandar. Erro volta como texto para a tela. */
export async function fetchMessages({ site, token, fetchImpl = fetch }) {
  let res;
  try {
    res = await fetchImpl(`${site}/api/whatsapp/avisos`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
      redirect: "error",
    });
  } catch {
    return { error: "Não consegui falar com o site. Tento de novo daqui a pouco." };
  }
  if (res.status === 401)
    return { error: "O site recusou o token. Confira se WHATSAPP_BOT_TOKEN na Vercel é igual ao daqui e se houve Redeploy." };
  if (!res.ok) return { error: `O site respondeu com erro ${res.status}. Tento de novo daqui a pouco.` };
  try {
    return { body: await res.json() };
  } catch {
    return { error: "O site respondeu algo que não entendi. Tento de novo daqui a pouco." };
  }
}

/**
 * Uma rodada: manda no grupo o que falta. Cada envio é anotado na hora, para
 * uma queda no meio não repetir o que já saiu. O que falhar fica para a próxima.
 */
export async function runRound({ body, sent, send, save, pause = async () => {} }) {
  let list = sent;
  let count = 0;
  for (const m of pendingMessages(body, sent)) {
    if (count) await pause();
    await send(m.text);
    list = rememberSent(list, m.id);
    await save(list);
    count++;
  }
  return { sent: list, count };
}
