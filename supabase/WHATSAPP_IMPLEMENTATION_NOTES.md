# WhatsApp no Verbo — notas de implementação e segurança

Branch de trabalho: `feat/whatsapp-consent-foundation`

## Escopo desta etapa

- Criar uma base de consentimento explícito para mensagens de marketing pelo WhatsApp.
- Reaproveitar o telefone já mantido em `auth.users.raw_user_meta_data.phone_contact`.
- Registrar concessão e revogação em histórico append-only.
- Permitir consulta do próprio status e alteração somente por RPC autenticada.
- Não conectar a Evolution API, não criar fila de mensagens e não disparar mensagens nesta etapa.

## Consentimento

O checkbox é opcional e começa desmarcado. O texto atual autoriza somente dicas, conteúdos e novidades do Verbo pelo WhatsApp. O cadastro captura a autorização no metadata e um trigger separado em `auth.users` registra a concessão apenas se houver telefone E.164 válido. A tela de perfil consulta o status e permite conceder ou revogar. A função `set_whatsapp_marketing_consent` exige usuário autenticado, valida o telefone e grava o histórico.

Nenhum usuário existente é considerado autorizado por já possuir telefone, participar da Comunidade, ter conta ou ter recebido e-mail.

## Achados de segurança mapeados para correção em etapas próprias

1. `profiles` tem uma política SELECT pública com `USING (true)`, além de políticas de leitura própria. Isso pode expor e-mails e outros dados do perfil. Não foi removida nesta etapa porque precisamos mapear primeiro os consumidores da tabela, especialmente Comunidade, diretório e telas administrativas.
2. `events` permite INSERT para o papel `public`. Esses eventos são enviados pelo cliente e, portanto, não podem ser considerados prova confiável de cadastro, limite atingido, checkout ou pagamento, nem devem disparar automações de WhatsApp.
3. Há políticas UPDATE redundantes em `profiles`, inclusive uma política antiga sem `WITH CHECK`. A consolidação exige validar os fluxos de avatar, perfil e atualização de plano.
4. O linter sinaliza funções SECURITY DEFINER executáveis por usuários autenticados. Algumas verificam administrador dentro do corpo; outras são RPCs de aluno. Não se deve revogar em lote sem revisar cada autorização e os fluxos que dependem delas.
5. `register_ambassador_click` está executável por `anon`; isso parece compatível com rastreamento público de links, mas precisa de validação de abuso, rate limit e integridade dos parâmetros.
6. Duas funções têm search_path mutável e algumas RPCs de avaliação aparecem com search_path vazio. Corrigir individualmente após revisar suas dependências e testes.
7. A proteção de senha vazada do Supabase Auth está desativada e deve ser habilitada nas configurações do Auth.

## Próximas etapas antes de produção

- Mapear todos os usos de `profiles` e substituir leituras públicas por uma view pública mínima ou endpoint controlado; depois remover a política pública.
- Revisar e consolidar UPDATE de `profiles` sem permitir alteração de plano, papel, flags administrativas ou IDs de assinatura pelo cliente.
- Separar eventos de produto do cliente dos eventos confiáveis de servidor. Apenas eventos autenticados/validados poderão entrar na fila.
- Revisar cada SECURITY DEFINER e conceder EXECUTE somente aos papéis necessários; verificar `user_roles` como fonte de autorização administrativa.
- Mover segredos hardcoded para Supabase Vault/Secrets e rotacionar os valores comprometidos, sem reproduzi-los em logs ou código.
- Validar a migration e o fluxo de consentimento em ambiente de desenvolvimento antes de aplicar em produção.
- Só depois adicionar Evolution API, fila, webhooks autenticados, idempotência, rate limit, pausa global e atribuição de conversões.

## Critérios de liberação

- Usuário sem consentimento nunca entra em segmento de envio.
- Opt-out bloqueia novos envios imediatamente e fica registrado no histórico.
- Troca de telefone com consentimento exige confirmação explícita para o novo número.
- Eventos gravados pelo cliente nunca iniciam mensagens sozinhos.
- Nenhuma migration desta etapa deve ser aplicada em produção sem validação em ambiente de desenvolvimento.
