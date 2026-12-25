# Backup diário do banco

Todo dia às 6h (Brasília) o Worker `resenha-backup` busca `/api/backup` e guarda
`resenha-hub-AAAA-MM-DD.sql.gz.age` no bucket privado `resenha-backups` do R2.
O arquivo sai do site já criptografado para a chave pública `BACKUP_RECIPIENT`.
**Só a chave privada abre, e ela não fica em nenhum serviço: sem ela, não há como restaurar.**

- Cada cópia fica 30 dias e, nos primeiros 28, ninguém consegue apagá-la (bucket lock).
- Cada cópia guardada aparece em `/admin/auditoria`. Mais de 36 h sem uma nova, o gerenciamento avisa os admins.
- Vai na cópia: todas as tabelas do site e as contas de login (com a senha embaralhada pelo Supabase).
- Não vai: sessões abertas (todo mundo entra de novo), fotos de perfil enviadas e o Vault.
- As senhas dos servidores vão criptografadas com a `SECRETS_KEY` da Vercel. Se ela for perdida,
  é só cadastrar as senhas de novo.

## Ligar

1. R2: bucket `resenha-backups`, lock de 28 dias, apagar com 30 dias.
2. Vercel (Production): `BACKUP_TOKEN` (aleatório, 32+ caracteres) e `BACKUP_RECIPIENT` (`age1...`). Redeploy.
3. Worker: `npx wrangler deploy` nesta pasta e `npx wrangler secret put BACKUP_TOKEN` com o mesmo valor.

## Restaurar

Baixe o arquivo do bucket pelo painel do Cloudflare. Precisa do [age](https://age-encryption.org) e do `psql`.

```bash
age -d -i chave-do-backup.txt resenha-hub-2026-12-26.sql.gz.age | gunzip > copia.sql

# Só em projeto novo do Supabase: cria a estrutura com as migrações da mesma época da cópia.
for f in drizzle/*.sql; do psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"; done

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f copia.sql
rm copia.sql
```

`copia.sql` **substitui** tudo o que está nas tabelas do site, numa transação só: se der erro,
nada muda. Use a conexão direta ou de sessão (porta 5432). Antes de restaurar por cima do banco
em uso, teste num projeto novo.
