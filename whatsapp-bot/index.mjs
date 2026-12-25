/**
 * Robô do WhatsApp do RESENHA HUB. Lê os avisos no site e manda no grupo.
 * Não oficial: o número pode ser banido. Use um número só para isto. Ver README.md.
 */
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import makeWASocket, { useMultiFileAuthState as openSession } from "@whiskeysockets/baileys";
import qrcode from "qrcode-terminal";
import { fetchMessages, onClose, retryDelay, runRound } from "./lib.mjs";

const DIR = fileURLToPath(new URL("./dados/", import.meta.url));
const SITE = (process.env.RESENHA_SITE ?? "https://resenha-hub.vercel.app").replace(/\/+$/, "");
const EVERY_MS = 30_000;

const say = (text) => console.log(`[${new Date().toLocaleTimeString("pt-BR")}] ${text}`);

async function readJson(name, fallback) {
  try {
    return JSON.parse(await readFile(DIR + name, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return fallback;
    throw new Error(`Não consegui ler dados/${name}: ${e.message}`);
  }
}

/** Grava num arquivo ao lado e troca: queda de luz não deixa metade escrita. */
async function writeJson(name, value) {
  await writeFile(`${DIR + name}.tmp`, JSON.stringify(value, null, 2), { mode: 0o600 });
  await rename(`${DIR + name}.tmp`, DIR + name);
}

// O Baileys registra muita coisa, inclusive números. Nada disso aparece na tela.
const silent = { level: "silent", child: () => silent };
for (const k of ["trace", "debug", "info", "warn", "error", "fatal"]) silent[k] = () => {};

await mkdir(DIR, { recursive: true, mode: 0o700 });
const config = await readJson("config.json", {});
if (!config.token) {
  config.token = randomBytes(32).toString("base64url");
  await writeJson("config.json", config);
  console.log("\nToken criado. Cadastre na Vercel como WHATSAPP_BOT_TOKEN e faça Redeploy:\n");
  console.log(`  ${config.token}\n`);
  console.log("Não mande esse token para ninguém. Ele também fica em dados/config.json.\n");
}
let sent = await readJson("enviados.json", []);

async function chooseGroup(sock) {
  const groups = Object.values(await sock.groupFetchAllParticipating()).sort((a, b) => a.subject.localeCompare(b.subject));
  if (!groups.length) {
    say("Este número não está em nenhum grupo. Coloque ele no grupo de teste e rode npm start de novo.");
    process.exit(1);
  }
  console.log("\nEm qual grupo mandar os avisos?\n");
  groups.forEach((g, i) => console.log(`  ${i + 1}. ${g.subject}`));
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  let picked;
  while (!picked) picked = groups[Number(await rl.question("\nNúmero do grupo: ")) - 1];
  rl.close();
  config.groupId = picked.id;
  config.groupName = picked.subject;
  await writeJson("config.json", config);
}

/** Fica conectado até cair. Devolve o código da queda e se chegou a conectar. */
async function session() {
  const { state, saveCreds } = await openSession(`${DIR}sessao`);
  const sock = makeWASocket({ auth: state, logger: silent, markOnlineOnConnect: false, syncFullHistory: false });
  sock.ev.on("creds.update", saveCreds);

  const closed = new AbortController();
  let opened = false;
  const end = new Promise((resolve) => {
    sock.ev.on("connection.update", (u) => {
      if (u.qr) {
        console.log("\nNo celular do robô: WhatsApp Business > Aparelhos conectados > Conectar aparelho.\n");
        qrcode.generate(u.qr, { small: true });
      }
      if (u.connection === "open") {
        opened = true;
        loop().catch((e) => {
          say(`Parei esta conexão: ${e.message}`);
          sock.end(e);
        });
      }
      if (u.connection === "close") {
        closed.abort();
        resolve({ code: u.lastDisconnect?.error?.output?.statusCode, opened });
      }
    });
  });

  async function loop() {
    if (!config.groupId) await chooseGroup(sock);
    say(`Conectado. Avisos vão para o grupo "${config.groupName}". Deixe esta janela aberta.`);
    let lastError = "";
    while (!closed.signal.aborted) {
      const { body, error } = await fetchMessages({ site: SITE, token: config.token });
      if (closed.signal.aborted) break;
      if (error && error !== lastError) say(error);
      if (!error && lastError) say("O site voltou a responder.");
      lastError = error ?? "";
      let wait = EVERY_MS;
      if (body) {
        try {
          const r = await runRound({
            body,
            sent,
            send: (text) => sock.sendMessage(config.groupId, { text }),
            save: async (list) => {
              sent = list;
              await writeJson("enviados.json", list);
            },
            pause: () => sleep(3_000),
          });
          if (r.count) say(r.count === 1 ? "1 aviso enviado." : `${r.count} avisos enviados.`);
        } catch (e) {
          if (closed.signal.aborted) break;
          // Sem insistir a toda hora: insistência é o que faz número ser bloqueado.
          say(`Não consegui mandar no grupo (${e.message}). O robô ainda está no grupo? Tento de novo em 5 min.`);
          wait = 300_000;
        }
      }
      await sleep(wait, undefined, { signal: closed.signal }).catch(() => {});
    }
  }

  return end;
}

let attempt = 0;
for (;;) {
  const { code, opened } = await session();
  if (onClose(code) === "stop") {
    if (code === 440) say("Outro robô abriu esta mesma sessão. Deixe só um ligado.");
    else if (code === 403) say("O WhatsApp bloqueou este número. Veja o aviso no celular do robô.");
    else say("O WhatsApp desconectou este aparelho. Apague a pasta dados/sessao e rode npm start para ler o QR Code de novo.");
    process.exit(1);
  }
  attempt = opened ? 0 : attempt + 1;
  // 515 é o reinício normal logo depois de ler o QR Code.
  const wait = code === 515 ? 1_000 : retryDelay(attempt);
  if (code !== 515) say(`A conexão caiu. Tento de novo em ${Math.round(wait / 1000)} s.`);
  await sleep(wait);
}
