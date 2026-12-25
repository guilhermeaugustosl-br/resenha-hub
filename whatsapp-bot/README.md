# Robô do WhatsApp

Manda no grupo o aviso de **lobby aberto**. Usa o [Baileys](https://github.com/WhiskeySockets/Baileys), que **não é
oficial**: o WhatsApp pode banir o número. Use um chip só para isto, nunca um número pessoal, e deixe o robô como
membro comum do grupo.

O robô pergunta ao site, a cada 30 segundos, o que falta mandar (`GET /api/whatsapp/avisos`). Ele não abre porta
nenhuma no PC e não lê as mensagens do grupo. Se ele cair, o sininho do site continua igual.

## Ligar pela primeira vez

Se o número é novo, use antes por alguns dias como um WhatsApp comum. Se a conta estiver **em análise**, espere o
resultado e não ligue o robô.

1. Instale o [Node.js](https://nodejs.org) 22 ou mais novo.
2. Baixe este repositório e abra um terminal na pasta `whatsapp-bot`.
3. Rode `npm ci --ignore-scripts` e depois `npm start`.
4. Na primeira vez aparece um **token**. Na Vercel, em *Settings > Environment Variables*, crie
   `WHATSAPP_BOT_TOKEN` com ele (só em *Production*) e faça *Redeploy*.
5. Leia o **QR Code** com o celular do robô: *WhatsApp Business > Aparelhos conectados > Conectar aparelho*.
6. Escolha o grupo pelo número. Comece por um **grupo de teste**.
7. Abra um lobby no site. O aviso sai em até uns 2 minutos.

Para desligar, feche a janela. Para ligar de novo, `npm start`.

## Trocar de grupo

Apague as linhas `groupId` e `groupName` de `dados/config.json` e rode `npm start`.

## A pasta `dados`

Guarda a sessão do WhatsApp, o token e a lista do que já foi enviado. **Quem tem essa pasta controla o número**: não
mande para ninguém. Ela fica fora do Git. Se vazar, remova o aparelho no celular do robô e troque o token na Vercel.

## Regras do aviso

- Só entra lobby **aberto** e com vaga, criado há mais de 1 e menos de 30 minutos. Lobby cancelado logo não avisa, e
  robô que ficou desligado não manda aviso velho.
- Cada lobby é avisado uma vez.
- O texto fica em `src/lib/whatsapp.ts`.

## Atualizar o Baileys

A versão é travada de propósito: já houve pacote falso com nome parecido roubando contas. Troque só pelo
`@whiskeysockets/baileys` oficial, com alguns dias de publicado.
