# OCA Administrativo — piloto supervisionado de e-mail

**Somente homologação, dados sintéticos.** Incremento aditivo ao LKZ ADM VNext. Não é um worker contínuo nem libera operação autônoma. O OCA comercial, seu emissor HMAC e suas rotas permanecem preservados.

## Fluxo

1. Operador seleciona uma mensagem sintética em caixa de teste dedicada, com label específico.
2. Gmail API (gmail.readonly) confere identidade da caixa e label; somente mensagem text/plain simples, sem anexos, HTML, multipart ou spam/lixeira.
3. Responses API extrai nome e e-mail em JSON estruturado, sem ferramentas, com store=false. Não interpreta consentimento como autorização. Dados ausentes ou inventados bloqueiam a proposta.
4. O extrator gera proposta local privada com hash e identificadores estáveis. O terminal não efetua cadastros.
5. Na aba OCA do VNext, importar o JSON para a fila. O operador verifica o hash e o conteúdo com a mensagem original. A proposta fica imutável e vinculada à empresa selecionada; o arquivo não prova sua origem sozinho.
6. Administrador com MFA confere mensagem original, identidade, base legal e evidência. Registra decisão definitiva e referência interna da prova. A aprovação cria lead e interação em uma única transação, com o identificador estável da mensagem (não da conversa). A rejeição não cria lead. Não converte em cliente, não envia e-mail e não envia WhatsApp.
7. Conferir fila, Leads, Atendimentos e Auditoria. Repetir o mesmo pedido/decisão não cria registros adicionais. Referência incompatível é conflito.

## Persistência e autorização

A migração aditiva db/021-oca-email-review-queue.sql cria propostas e decisões append-only. RLS exige membership ativa e AAL2; admin/operator podem ler e inserir propostas, somente admin pode decidir. Viewer, anon, sessão AAL1 e acesso entre empresas são negados. O trigger de aprovação usa SECURITY INVOKER e as regras CRM existentes, sem service_role ou fabricação de claims. O actor é determinado pelo banco. A decisão é única por proposta; o banco registra inserção/decisão/lead/interação na auditoria existente. Não há UPDATE ou DELETE para usuários autenticados.

Rotas internas sob o workspace autenticado:
- GET /api/oca/review-queue?tenant=UUID (paginado com after).
- POST /api/oca/review-queue?tenant=UUID (proposta original JSON).
- POST /api/oca/review-queue/ID?tenant=UUID (decision e reviewRef).

O admin pode aprovar sua própria proposta neste piloto de empresa pequena; não é segregação de funções de quatro olhos. A referência de revisão é declaração humana, não prova validada por ledger independente. Não tratar importação JSON como evidência criptográfica de origem Gmail. Não habilitar uso com dados reais antes de implementar proveniência verificável, política de autorização e retenção. A deduplicação protege a repetição do mesmo evento/digest fornecido; não identifica pessoas distintas pelo nome nem deduplica solicitações independentes do mesmo cliente. A auditoria existente não armazena conteúdo da mensagem.

## Pré-requisitos e bloqueios

- Node 24 em Linux/WSL, diretório privado em filesystem Linux com permissões 0700 e armazenamento cifrado; não usar pasta sincronizada, repositório, histórico de shell com secrets ou unidade Windows montada.
- Somente mailbox e dados sintéticos. Antes de dados reais, revisar Google API Services User Data Policy/Limited Use, autorizações OAuth, LGPD, minimização, retenção, tratamento por terceiros e política de dados OpenAI (store=false não equivale a retenção zero).
- Provisionar token OAuth temporário gmail.readonly para conta de teste e label específico; sem refresh token, OAuth onboarding, agendamento ou worker contínuo nesta entrega. Provisionar chave OpenAI de projeto restrito, modelo compatível com JSON schema e limites financeiros. Obter credenciais por gerenciador de segredos; nunca via código, chat ou argumentos CLI.
- Configurar OCA_EMAIL_STAGING_ONLY=yes, OCA_GMAIL_MAILBOX, OCA_GMAIL_LABEL_ID, OCA_GMAIL_ACCESS_TOKEN, OPENAI_API_KEY, OCA_OPENAI_MODEL no ambiente protegido. Não é necessário fornecer a chave HMAC ao extrator.
- A migração segue o migrador transacional próprio do VNext (vnext/db), não a pasta de migrações Supabase CLI. Aplicar apenas em banco descartável/isolado primeiro. Para Supabase gerenciado, não usar npm run migrate:staging, conforme README; exige migração gerenciada revisada, backup e validação do histórico. Nenhuma migração hospedada foi aplicada por esta entrega.
- Antes de qualquer ativação real, conferir autenticação TOTP real, segurança do backend, concorrência PostgreSQL 17, RLS/advisors, restauração, rollback, segredo, limites e custos. Arquivos de proposta e cadastros contêm PII: retenção e descarte controlados. A fila ainda não permite purga administrativa; requer procedimento de retenção antes de produção.

## Ensaio
No diretório vnext:
    npm ci --ignore-scripts
    node --test test/oca-email-staging.test.mjs test/oca-email-queue.test.mjs
    npm test
    npm run preview
A prévia local usa dados sintéticos e identidade fictícia. Validar a mesma sequência depois com Auth real e banco dedicado de homologação.
Com credenciais de teste em ambiente seguro:
    node oca-email-staging.mjs prepare ID_DA_MENSAGEM /diretorio-privado/proposta.json
Confira o SHA-256 original, a mensagem de teste e importe o JSON pela aba OCA. Não editar o arquivo. Não usar a CLI para enviar lead direto.
Os testes simulam Gmail/OpenAI e usam PostgreSQL embarcado; não comprovam OAuth real, aplicação em banco hospedado, execução contínua nem aprovação de produção.

## Próxima entrega
Ingestão autenticada com origem verificável, fila de extração antes da chamada à IA, leases, limites de tentativas/custo, pausa e papel técnico restrito, OAuth com armazenamento/rotação de segredo, scheduler em nuvem e métricas reais. Testes de concorrência e homologação integral. Só então expandir para documentos e cadastro de clientes.

Rollback: manter snapshot do banco de homologação e commit anterior; parar o piloto, preservar propostas e auditoria, reverter código e restaurar em base isolada. Não apagar CRM nem executar rollback destrutivo automático.

## Incremento 022 — captação automática de e-mail (piloto)

Migração aditiva 022 cria uma identidade PostgreSQL técnica NOLOGIN, sem herança, sem privilégios elevados e sem associação a outros papéis; nenhum binding, segredo ou habilitação é criado. A única caixa de teste é vinculada a um tenant pela administração do banco. RLS usa session_user, não claims fabricadas. O worker não pode escrever em CRM, propostas humanas, decisões ou configurações; não usa service_role. Não habilitar LOGIN antes de revisão de grants, credenciais protegidas, conexão TLS, teste de papéis e isolamento no PostgreSQL 17. Nunca aplicar na produção.

O comando `node run-oca-email-staging.mjs` executa uma rodada: verifica a identidade da caixa Gmail, lista mensagens recentes de sete dias com label autorizado, pagina até cinco vezes (20 por página), deduplica por mensagem/digest no banco, reserva uma tentativa em transação antes da extração e processa no máximo uma mensagem. Se houver mais páginas, retorna truncated=true e exige tratamento operacional; não garante cobertura completa da caixa. Não altera mensagens no Gmail. As mensagens são novamente conferidas antes do modelo. Conteúdo não suportado ou ambíguo vai para manual_review; não é descartado como cadastro. Nenhum corpo é persistido, apenas referências e candidato mínimo. Não há leitura de anexos ou HTML.

Leases de dois minutos e token de posse impedem conclusão por worker atrasado. Tentativas expiradas são retomadas até três vezes; falha transitória aguarda cinco minutos. Reserva diária UTC é serializada por advisory lock no código confiável e contabilizada antes da chamada, inclusive se falhar; padrão 5, faixa 1–20. Não é teto monetário garantido e o papel técnico, se comprometido, não é um mecanismo de quota antifraude. Configure orçamento no provedor, rate limit, alertas e acesso exclusivo às chaves. O worker não deve compartilhar conexão administrativa. A fila pode crescer, ainda exige retenção/purga e limite de armazenamento.

Candidatos aparecem automaticamente na fila existente. A decisão do administrador AAL2 materializa a proposta e cria o lead/interação em uma transação. Propostas manuais continuam possíveis e não provam origem. A origem do worker é confiável somente enquanto credenciais e runtime estiverem protegidos; não é assinatura de autenticidade do remetente. O painel apresenta contagens e permite pausar novas extrações; reabilitação só pelo administrador do banco. A pausa não cancela chamadas de rede já iniciadas. Não há execução autônoma de cadastro.

Configuração futura de homologação: backup, aplicação revisada da migração 022 pelo mecanismo correto, cadastro de binding único de mailbox sintética/label/tenant com enabled=false, provisionamento separado de login técnico com menor privilégio, teste de RLS e TLS, depois autorização explícita para enabled=true. O comando requer OCA_EMAIL_STAGING_ONLY=yes, VNEXT_OCA_EMAIL_DATABASE_URL (login técnico dedicado), OCA_GMAIL_ACCESS_TOKEN, OPENAI_API_KEY e OCA_OPENAI_MODEL, todos providos por ambiente seguro. O código ainda usa token temporário; não existe fluxo OAuth de refresh nem agendador implantado. Antes de execução contínua, implementar refresh seguro, scheduler, backoff do provedor, observabilidade e retenção. Testes específicos: `node --test test/oca-email-worker.test.mjs` e suíte VNext. Dados reais, produção e ativação externa permanecem bloqueados.

Referências oficiais: https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list e https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/get.
