#!/bin/bash
# Cria o servidor de TeamSpeak da Resenha na Oracle Cloud (só recursos Always Free).
# Rode no Cloud Shell da Oracle (ícone >_ no topo do console). Nada é instalado no seu PC.
# Pode rodar de novo: o que já existe é reaproveitado, nada é duplicado nem apagado.
set -euo pipefail
NAME=resenha-ts
SHAPE=VM.Standard.E2.1.Micro
KEY=$HOME/.ssh/$NAME
RAW=${RAW:-https://raw.githubusercontent.com/guilhermeaugustosl-br/resenha-hub/main/teamspeak}
C=${OCI_TENANCY:?Rode este comando dentro do Cloud Shell da Oracle}
say() { printf '\n\033[1;33m%s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31m%s\033[0m\n' "$*"; exit 1; }
# Consulta que devolve um id, ou vazio.
id() { local r; r=$("$@" --raw-output 2>/dev/null) || r=; [ "$r" = null ] && r=; echo "$r"; }

WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT
curl -fsSL "$RAW/instalar-ts.sh" -o "$WORK/instalar-ts.sh" || die "Não consegui baixar o instalador. No topo do Cloud Shell, em Network, escolha 'Public network' e rode de novo."

say "1/4 Rede e portas"
VCN=$(id oci network vcn list -c "$C" --display-name $NAME --lifecycle-state AVAILABLE --query 'data[0].id')
[ -n "$VCN" ] || VCN=$(oci network vcn create -c "$C" --display-name $NAME --cidr-blocks '["10.20.0.0/16"]' \
  --wait-for-state AVAILABLE --query data.id --raw-output)
RT=$(oci network vcn get --vcn-id "$VCN" --query 'data."default-route-table-id"' --raw-output)
SL=$(oci network vcn get --vcn-id "$VCN" --query 'data."default-security-list-id"' --raw-output)
IGW=$(id oci network internet-gateway list -c "$C" --vcn-id "$VCN" --query 'data[0].id')
[ -n "$IGW" ] || IGW=$(oci network internet-gateway create -c "$C" --vcn-id "$VCN" --display-name $NAME --is-enabled true \
  --wait-for-state AVAILABLE --query data.id --raw-output)
oci network route-table update --rt-id "$RT" --force \
  --route-rules "[{\"destination\":\"0.0.0.0/0\",\"destinationType\":\"CIDR_BLOCK\",\"networkEntityId\":\"$IGW\"}]" >/dev/null
# 22 SSH (só com a chave), 9987 voz, 30033 arquivos do TS, 10443 acesso do site (criptografado, só com a chave).
cat > "$WORK/in.json" <<'J'
[{"protocol":"6","source":"0.0.0.0/0","tcpOptions":{"destinationPortRange":{"min":22,"max":22}}},
 {"protocol":"17","source":"0.0.0.0/0","udpOptions":{"destinationPortRange":{"min":9987,"max":9987}}},
 {"protocol":"6","source":"0.0.0.0/0","tcpOptions":{"destinationPortRange":{"min":30033,"max":30033}}},
 {"protocol":"6","source":"0.0.0.0/0","tcpOptions":{"destinationPortRange":{"min":10443,"max":10443}}},
 {"protocol":"1","source":"0.0.0.0/0","icmpOptions":{"type":3,"code":4}}]
J
oci network security-list update --security-list-id "$SL" --force --ingress-security-rules "file://$WORK/in.json" >/dev/null
SUB=$(id oci network subnet list -c "$C" --vcn-id "$VCN" --query 'data[0].id')
[ -n "$SUB" ] || SUB=$(oci network subnet create -c "$C" --vcn-id "$VCN" --display-name $NAME --cidr-block 10.20.0.0/24 \
  --wait-for-state AVAILABLE --query data.id --raw-output)

say "2/4 Máquina grátis ($SHAPE)"
mkdir -p "$HOME/.ssh"; [ -f "$KEY" ] || ssh-keygen -q -t ed25519 -N '' -C $NAME -f "$KEY"
VM=$(id oci compute instance list -c "$C" --display-name $NAME \
  --query "data[?\"lifecycle-state\"!='TERMINATED' && \"lifecycle-state\"!='TERMINATING'] | [0].id")
if [ -z "$VM" ]; then
  IMG=$(id oci compute image list -c "$C" --operating-system "Canonical Ubuntu" --operating-system-version 24.04 \
    --shape $SHAPE --sort-by TIMECREATED --sort-order DESC --query 'data[0].id')
  [ -n "$IMG" ] || die "A Oracle não listou o Ubuntu 24.04 para a máquina grátis nesta região."
  for AD in $(oci iam availability-domain list -c "$C" --query 'data[].name | join(`" "`, @)' --raw-output); do
    echo "Tentando em $AD..."
    if VM=$(oci compute instance launch -c "$C" --availability-domain "$AD" --shape $SHAPE --display-name $NAME \
      --image-id "$IMG" --subnet-id "$SUB" --assign-public-ip true --ssh-authorized-keys-file "$KEY.pub" \
      --user-data-file "$WORK/instalar-ts.sh" --wait-for-state RUNNING --query data.id --raw-output 2>"$WORK/err"); then
      break
    fi
    VM=; grep -E '"(code|message)"' "$WORK/err" || tail -5 "$WORK/err"
  done
  [ -n "$VM" ] || die "A Oracle não liberou a máquina agora. Se acima apareceu 'Out of host capacity', é falta de vaga na região: rode o mesmo comando mais tarde. Nada foi cobrado."
fi

say "3/4 Instalando o TeamSpeak (leva uns 5 minutos)"
IP=$(oci compute instance list-vnics --instance-id "$VM" --query 'data[0]."public-ip"' --raw-output)
echo "Máquina no ar: $IP"
S="ssh -i $KEY -o StrictHostKeyChecking=accept-new -o ConnectTimeout=8 -o BatchMode=yes -o LogLevel=ERROR ubuntu@$IP"
for i in $(seq 60); do
  $S sudo test -f /root/resenha-ts.txt 2>/dev/null && break
  [ "$i" = 60 ] && { $S sudo tail -20 /var/log/resenha-ts.log || true; die "A instalação não terminou. Espere uns minutos e rode o mesmo comando de novo."; }
  printf .; sleep 10
done

say "4/4 Pronto! Copie os dados abaixo. São secretos: não mande em chat nenhum."
$S sudo cat /root/resenha-ts.txt
