/**
 * Backup diário do banco do RESENHA HUB. Roda sozinho (cron): busca em
 * /api/backup a cópia já criptografada e guarda no R2. Não tem endereço
 * público e não consegue abrir o arquivo.
 *
 * O segundo horário só trabalha se o primeiro falhou.
 */
const worker = {
  async scheduled(event, env) {
    const day = new Date(event.scheduledTime).toISOString().slice(0, 10);
    const key = `resenha-hub-${day}.sql.gz.age`;
    const auth = { Authorization: `Bearer ${env.BACKUP_TOKEN}` };
    const url = `${env.SITE_URL}/api/backup`;

    let saved = await env.BACKUPS.head(key);
    if (!saved) {
      const res = await fetch(url, { headers: auth });
      if (!res.ok) throw new Error(`site respondeu ${res.status}`);
      const file = await res.arrayBuffer();
      const start = new TextDecoder().decode(file.slice(0, 21));
      if (start !== "age-encryption.org/v1") throw new Error("resposta não é um backup criptografado");
      if (file.byteLength !== Number(res.headers.get("X-Backup-Size"))) throw new Error("backup chegou incompleto");
      saved = await env.BACKUPS.put(key, file);
    }
    const done = await fetch(url, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ key, size: saved.size }),
    });
    if (!done.ok) throw new Error(`guardado, mas o site não registrou (${done.status})`);
  },
};

export default worker;
