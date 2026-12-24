#!/usr/bin/env bash
# Sobe o Postgres e o Realtime oficiais do Supabase em Docker, só para o teste
# dos dois capitães (e2e/draft-dois-capitaes.spec.ts). Tudo local e descartável:
# recria os contêineres a cada vez. Uso: eval "$(bash e2e/support/realtime.sh)"
set -euo pipefail
JWT=super-secret-jwt-token-for-e2e-only-32chars
{
  docker rm -f resenha-e2e-realtime resenha-e2e-db || true
  docker network create resenha-e2e || true
  docker run -d --name resenha-e2e-db --network resenha-e2e -p 127.0.0.1:5433:5432 \
    -e POSTGRES_PASSWORD=postgres supabase/postgres:17.12.0.013
  # Pela rede (-h), não pelo socket: durante a preparação ele só atende no socket.
  db() { docker exec -e PGPASSWORD=postgres resenha-e2e-db psql -h 127.0.0.1 -U supabase_admin -d postgres "$@"; }
  for _ in $(seq 60); do db -c "create schema if not exists _realtime" && break; sleep 1; done
  docker run -d --name resenha-e2e-realtime --network resenha-e2e -p 127.0.0.1:4000:4000 \
    -e PORT=4000 -e APP_NAME=realtime -e SEED_SELF_HOST=true -e RLIMIT_NOFILE=10000 -e "DNS_NODES=''" \
    -e DB_HOST=resenha-e2e-db -e DB_PORT=5432 -e DB_USER=supabase_admin -e DB_PASSWORD=postgres -e DB_NAME=postgres \
    -e "DB_AFTER_CONNECT_QUERY=SET search_path TO _realtime" -e DB_ENC_KEY=supabaserealtime \
    -e API_JWT_SECRET=$JWT -e METRICS_JWT_SECRET=$JWT -e "SECRET_KEY_BASE=$(printf 'e2e%.0s' {1..22})" \
    -e "ERL_AFLAGS=-proto_dist inet_tcp" supabase/realtime:v2.196.0
  for _ in $(seq 60); do curl -fs --noproxy '*' -o /dev/null http://127.0.0.1:4000/healthcheck && break; sleep 1; done
  curl -fs --noproxy '*' -o /dev/null http://127.0.0.1:4000/healthcheck
} >&2
echo "export DATABASE_URL=postgresql://supabase_admin:postgres@127.0.0.1:5433/postgres"
echo "export E2E_REALTIME_URL=http://127.0.0.1:4000 E2E_JWT_SECRET=$JWT"
