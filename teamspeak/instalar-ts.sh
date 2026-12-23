#!/bin/bash
# Instala o TeamSpeak 3 da Resenha numa máquina Ubuntu (roda como root).
# É chamado sozinho pelo criar-servidor-oracle.sh; também serve para qualquer
# VPS Ubuntu: sudo bash instalar-ts.sh
# Pode rodar de novo sem perder nada: o que já existe fica como está.
# No fim, os dados de acesso ficam em /root/resenha-ts.txt (só o root lê).
set -euo pipefail
IMAGE=${TS_IMAGE:-teamspeak:3.13}
DIR=/opt/resenha-ts
OUT=/root/resenha-ts.txt
umask 077
mkdir -p $DIR/certs $DIR/data
[ "$(readlink -f "$0")" = $DIR/instalar-ts.sh ] || cp "$0" $DIR/instalar-ts.sh
exec > >(tee -a /var/log/resenha-ts.log) 2>&1

echo "== Docker"
if ! command -v docker >/dev/null; then
  export DEBIAN_FRONTEND=noninteractive
  for i in 1 2 3 4 5; do
    apt-get -o DPkg::Lock::Timeout=300 update -q && apt-get -o DPkg::Lock::Timeout=300 install -yq docker.io && break
    sleep 15
  done
fi
command -v docker >/dev/null || { echo "ERRO: o Docker não instalou"; exit 1; }

echo "== Firewall da máquina"
# A imagem Ubuntu da Oracle bloqueia tudo menos SSH; o MatchZy e o CS2 não passam por aqui.
if command -v iptables >/dev/null; then
  for r in "udp 9987" "tcp 30033" "tcp 10443"; do
    set -- $r
    iptables -C INPUT -p "$1" --dport "$2" -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p "$1" --dport "$2" -j ACCEPT
  done
  command -v netfilter-persistent >/dev/null && netfilter-persistent save || true
fi

# 1 GB de memória: um pouco de swap evita susto durante atualizações.
if [ -z "${SKIP_SWAP:-}" ] && [ ! -f /swapfile ]; then
  fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap -q /swapfile && swapon /swapfile &&
    echo "/swapfile none swap sw 0 0" >> /etc/fstab || true
fi

echo "== Certificado e senha"
[ -f $DIR/certs/cert.pem ] || openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes \
  -keyout $DIR/certs/key.pem -out $DIR/certs/cert.pem -days 3650 -subj "/CN=resenha-ts" 2>/dev/null
[ -f $DIR/admin ] || openssl rand -hex 24 > $DIR/admin
# 9987 é o usuário do TeamSpeak dentro do contêiner.
chown -R 9987:9987 $DIR/certs $DIR/data
ADMIN=$(cat $DIR/admin)

cat > $DIR/subir.sh <<S
#!/bin/bash
# Sobe (ou recria) o contêiner. O query sem criptografia só escuta na própria máquina.
docker rm -f resenha-ts >/dev/null 2>&1
exec docker run -d --name resenha-ts --restart unless-stopped --network host \\
  --log-opt max-size=5m --log-opt max-file=2 \\
  -e TS3SERVER_LICENSE=accept -v $DIR/data:/var/ts3server -v $DIR/certs:/certs:ro $IMAGE \\
  ts3server query_protocols=raw,https query_ip=127.0.0.1 query_https_ip=0.0.0.0 \\
  query_https_certificate_file=/certs/cert.pem query_https_private_key_file=/certs/key.pem \\
  serveradmin_password=\$(cat $DIR/admin)
S
cat > /etc/cron.weekly/resenha-ts <<S
#!/bin/bash
# Atualiza o TeamSpeak quando sai versão nova (os dados ficam em $DIR/data).
# A licença grátis vem embutida em cada versão e tem validade: não desligue isto.
old=\$(docker image inspect -f '{{.Id}}' $IMAGE 2>/dev/null)
docker pull -q $IMAGE >/dev/null || exit 0
[ "\$old" = "\$(docker image inspect -f '{{.Id}}' $IMAGE)" ] || $DIR/subir.sh
S
chmod 700 $DIR/subir.sh /etc/cron.weekly/resenha-ts

echo "== TeamSpeak"
docker image inspect "$IMAGE" >/dev/null 2>&1 || docker pull -q "$IMAGE"
[ "$(docker inspect -f '{{.State.Running}}' resenha-ts 2>/dev/null)" = true ] || $DIR/subir.sh >/dev/null

# Fala com o TS pela porta local. Cada linha da entrada é um comando.
q() {
  exec 3<>/dev/tcp/127.0.0.1/10011
  { printf 'login serveradmin %s\nuse sid=1\n' "$ADMIN"; cat; echo quit; } >&3
  timeout 20 cat <&3 | tr -d '\r'
  exec 3<&-
}
for i in $(seq 60); do
  (exec 3<>/dev/tcp/127.0.0.1/10011) 2>/dev/null && (exec 3<>/dev/tcp/127.0.0.1/10443) 2>/dev/null && break
  [ "$i" = 60 ] && { echo "ERRO: o TeamSpeak não subiu"; docker logs --tail 30 resenha-ts; exit 1; }
  sleep 2
done
sleep 2

if [ ! -f "$OUT" ]; then
  echo "== Canais e acesso do site"
  # Limite de comandos mais folgado: o site conecta de IPs que mudam sempre.
  q >/dev/null <<'Q'
instanceedit serverinstance_serverquery_flood_commands=60 serverinstance_serverquery_flood_time=3
serveredit virtualserver_name=RESENHA\sCS2 virtualserver_maxclients=32 virtualserver_welcomemessage=Bem-vindo\sà\sResenha!\sLigue\sseu\sTS\sno\ssite:\shttps:\/\/resenha-hub.vercel.app\/perfil
channeledit cid=1 channel_name=Resenha
channelcreate channel_name=Time\sA channel_flag_permanent=1 channel_order=1
Q
  A=$(echo 'channelfind pattern=Time\sA' | q | grep -o 'cid=[0-9]*' | head -1 | cut -d= -f2)
  echo "channelcreate channel_name=Time\\sB channel_flag_permanent=1 channel_order=$A" | q >/dev/null

  # Rodando de novo: as chaves antigas do site e de admin (não usada) deixam de valer.
  printf 'use 0\napikeylist cldbid=*\nuse sid=1\nprivilegekeylist\n' | q | tr '|' '\n' > $DIR/old
  {
    echo "use 0"
    grep 'scope=write' $DIR/old | grep -o ' id=[0-9]*\|^id=[0-9]*' | tr -d ' ' | sed 's/^/apikeydel /' || true
    echo "use sid=1"
    grep -o 'token=[^ ]*' $DIR/old | sed 's/^/privilegekeydelete /' || true
  } | q >/dev/null
  rm -f $DIR/old

  # Usuário só do site: vê quem está online, cutuca, manda mensagem e move. Nada além disso.
  # (Se rodar de novo depois de uma falha, reaproveita o grupo e o usuário.)
  R=$(printf 'servergroupadd name=RESENHA\\sHUB type=2\nservergrouplist\nuse 0\nqueryloginadd client_login_name=resenhahub\nqueryloginlist\n' | q | tr '|' '\n')
  SG=$(grep 'name=RESENHA\\sHUB' <<<"$R" | grep -o 'sgid=[0-9]*' | head -1 | cut -d= -f2)
  DB=$(grep 'client_login_name=resenhahub' <<<"$R" | grep -o 'cldbid=[0-9]*' | head -1 | cut -d= -f2)
  R=$(
    {
      for p in b_virtualserver_select b_virtualserver_client_list b_virtualserver_channel_list \
        b_channel_join_permanent b_channel_join_semi_permanent b_channel_join_temporary \
        b_channel_join_ignore_password b_channel_join_ignore_maxclients; do
        echo "servergroupaddperm sgid=$SG permsid=$p permvalue=1 permnegated=0 permskip=1"
      done
      for p in i_client_move_power i_client_poke_power i_client_private_textmessage_power i_channel_join_power; do
        echo "servergroupaddperm sgid=$SG permsid=$p permvalue=100 permnegated=0 permskip=1"
      done
      echo "servergroupaddclient sgid=$SG cldbid=$DB"
      echo servergrouplist
      # O usuário é da instância (não de um servidor virtual), por isso o "use 0".
      echo "use 0"
      echo "apikeyadd scope=write lifetime=0 cldbid=$DB"
    } | q
  )
  KEY=$(grep -o 'apikey=[^ ]*' <<<"$R" | head -1 | cut -d= -f2- || true)
  # Grupo de donos deste servidor (type=1; o type=0 é só modelo).
  AD=$(tr '|' '\n' <<<"$R" | grep 'name=Server\\sAdmin type=1' | grep -o 'sgid=[0-9]*' | cut -d= -f2)
  TOKEN=$(echo "privilegekeyadd tokentype=0 tokenid1=$AD tokenid2=0" | q | grep -o 'token=[^ ]*' | cut -d= -f2- || true)
  [ -n "$KEY" ] && [ -n "$TOKEN" ] || { echo "ERRO: não consegui configurar o TeamSpeak"; echo "$R" | grep -v 'apikey=' | grep 'error id=[1-9]' || true; exit 1; }
  IP=${PUBLIC_IP:-$(curl -fsS4 -m 10 https://api.ipify.org || curl -fsS4 -m 10 https://ifconfig.me)}
  CERT=$(grep -v -- ----- $DIR/certs/cert.pem | tr -d '\n')
  {
    echo "Endereço do TS (para a galera): $IP"
    echo
    echo "CHAVE DE ADMIN (uso único, no programa do TeamSpeak):"
    echo "$TOKEN"
    echo
    echo "TEAMSPEAK_KEY (cole na Vercel):"
    echo "ts1|$IP|10443|$KEY|$CERT"
  } > "$OUT.tmp"
  mv "$OUT.tmp" "$OUT"
fi
echo "== Pronto"
