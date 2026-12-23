# TeamSpeak da Resenha

O site separa os times nos canais do TeamSpeak quando eles são confirmados (e de
novo na liberação da partida) e junta todo mundo no fim ou no cancelamento.

## Criar o servidor na Oracle Cloud (grátis)

1. Crie a conta em https://www.oracle.com/cloud/free/ e entre no console.
2. Abra o **Cloud Shell** (ícone `>_` no topo) e cole:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/guilhermeaugustosl-br/resenha-hub/main/teamspeak/criar-servidor-oracle.sh | bash
   ```

3. No fim ele mostra o endereço do TS, a chave de admin (uso único) e a
   `TEAMSPEAK_KEY`. Cadastre a `TEAMSPEAK_KEY` na Vercel e faça um novo deploy.

Em outra VPS Ubuntu: `sudo bash instalar-ts.sh`; os dados ficam em
`/root/resenha-ts.txt`.

## Como funciona

- TeamSpeak 3 oficial em Docker, licença grátis (32 pessoas). Atualiza sozinho uma
  vez por semana; os dados ficam em `/opt/resenha-ts/data`.
- Portas: UDP 9987 (voz), TCP 30033 (arquivos), TCP 10443 (site), TCP 22 (SSH só com
  chave). A Vercel não tem IP fixo, então a 10443 não dá para limitar por IP: quem
  protege é a criptografia com certificado próprio e uma chave que só lista,
  cutuca, manda mensagem e move. O query sem criptografia só escuta na própria máquina.
- O site acha os canais pelo nome (`Time A`, `Time B`); o geral é o canal padrão do
  servidor. Pode enfeitar o nome, mas mantenha "Time A" e "Time B" nele.

## Trocar a chave do site (se vazar)

Na máquina: `sudo rm /root/resenha-ts.txt && sudo bash /opt/resenha-ts/instalar-ts.sh`
apaga as chaves antigas do site e gera outras. Depois troque a `TEAMSPEAK_KEY` na Vercel.
