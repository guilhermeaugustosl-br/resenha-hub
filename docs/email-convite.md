# E-mail do pedido de acesso

Quando um admin aprova em `/admin/pedidos`, o site pede ao Supabase o e-mail **Invite user**
(`inviteUserByEmail`), com `/convite/<código>` como destino. Se o envio falhar, a aprovação vale do mesmo jeito e
o admin vê o link para mandar ele mesmo.

## Para o e-mail chegar (painel do Supabase, uma vez só)

1. **Authentication → SMTP**: ligar um SMTP próprio. O de fábrica recusa quem não é da equipe do projeto.
2. **Authentication → URL Configuration → Redirect URLs**: `https://resenha-hub.vercel.app/**`. Sem isso, o botão do
   e-mail abre a página inicial em vez do cadastro.
3. **Authentication → Email Templates → Invite user**:
   - Assunto: `Seu acesso ao RESENHA HUB foi aprovado`
   - Corpo:

```html
<h2>Seu acesso foi aprovado</h2>
<p>Um admin da Resenha CS2 aprovou seu pedido. Abra o link para criar sua senha. Ele vale por 7 dias.</p>
<p><a href="{{ .ConfirmationURL }}">Criar minha senha</a></p>
<p>Não pediu acesso? Pode ignorar este e-mail.</p>
```

O token do Supabase dentro do link vence antes (padrão: 1 hora), mas o Supabase ainda leva a pessoa ao
`/convite/<código>`, que é o que vale por 7 dias.
