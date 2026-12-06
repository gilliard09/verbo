# Métricas de e-mail do Verbo

## Ativação do webhook do Resend
1. No Supabase, configure o secret `RESEND_WEBHOOK_SECRET` com o signing secret gerado pelo webhook do Resend.
2. No painel do Resend, crie um webhook para `https://auuancsrpqaununsuigy.supabase.co/functions/v1/resend-webhook`.
3. Selecione os eventos `email.sent`, `email.delivered`, `email.opened`, `email.clicked`, `email.bounced`, `email.complained` e `email.delivery_delayed`.
4. Ative o Click Tracking nas configurações do domínio do Resend. Sem isso, o provedor não envia eventos de clique.
5. Envie um e-mail de teste e confirme a chegada dos eventos na tabela `verbo_email_events`.

O endpoint valida a assinatura Svix do Resend e rejeita chamadas sem assinatura válida. Não desative essa validação nem publique o signing secret no frontend.

## Métricas e atribuição
- Aberturas são indicativas; Apple Mail e outros proxies podem inflar os números.
- Cliques únicos são calculados por mensagem; o total de cliques permanece disponível na tabela de mensagens.
- Compras Cakto são atribuídas ao último e-mail clicado nos 30 dias anteriores ao pagamento, desde que o e-mail esteja vinculado ao perfil do comprador.
- Eventos anteriores à implantação não são reconstruídos. Envios históricos existentes foram importados; aberturas e cliques antigos não foram inventados.
- E-mails sem tags de campanha recebidos pelo webhook entram em `sem-classificacao`. Marque campanhas novas com as tags `campaign`, `category` e, quando possível, `user_id`.
