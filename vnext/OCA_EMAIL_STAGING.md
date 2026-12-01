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

## Incremento — OAuth offline e serviço contínuo (substitui a limitação de token temporário do worker)

O novo entrypoint `node run-oca-email-service-staging.mjs` usa a mesma fila persistente e a mesma identidade técnica restrita. Não inicia servidor HTTP nem depende de sessão do navegador. O loop é sequencial: uma rodada por vez, intervalo padrão de 60 segundos (30–900 segundos configuráveis), espera de pelo menos cinco minutos quando pausado, ocioso, limitado ou descoberta truncada. Erros de comunicação têm espera exponencial até 15 minutos; autorização inválida recorrente ou erro OAuth permanente encerra o processo com código 78. SIGTERM/SIGINT interrompem a espera e encerram após a rodada atual, fechando o pool. Uma chamada já iniciada pode terminar. Não instalar múltiplas réplicas nesta etapa.

### Credenciais e provisionamento (somente conta sintética)

O serviço exige OCA_EMAIL_STAGING_ONLY=yes, OCA_EMAIL_CONTINUOUS=yes, VNEXT_OCA_EMAIL_DATABASE_URL (login técnico dedicado de homologação), OCA_GOOGLE_CLIENT_ID, OCA_GOOGLE_CLIENT_SECRET, OCA_GOOGLE_REFRESH_TOKEN, OPENAI_API_KEY, OCA_OPENAI_MODEL e opcional OCA_EMAIL_POLL_MS. O access token anterior não é necessário para o novo entrypoint. Forneça tudo por secret manager do ambiente de execução; não criar arquivo .env versionado, não copiar secrets para chat, argumentos, logs, frontend ou workflow de PR. O comando de rodada única anterior permanece disponível para diagnóstico.

Provisionar um cliente OAuth dedicado no Google Cloud e autorizar explicitamente a conta de teste, com acesso offline e somente https://www.googleapis.com/auth/gmail.readonly. Não reutilizar cliente OAuth com permissões combinadas. O fluxo interativo de autorização inicial (consentimento, state/PKCE, callback HTTPS e persistência segura) ainda não foi implementado no LKZ ADM. A obtenção inicial do refresh token exige ação autorizada do titular e mecanismo de provisionamento seguro. Não colar token em ferramenta de terceiros. O modo de teste externo do Google pode expirar refresh tokens em sete dias; não confundir renovação de access token com duração ilimitada da autorização. O serviço usa o endpoint HTTPS fixo do Google, rejeita redirects e escopo diferente/ausente na resposta, conserva access tokens apenas na memória e renova antes do vencimento. Se o Google retornar refresh token diferente, bloqueia e exige reprovisionamento seguro, sem perder silenciosamente a rotação. Revogação, credencial inválida ou escopo excessivo bloqueiam novas rodadas. Uma resposta não compatível também bloqueia ou aciona espera; confirmar o contrato real do provedor durante homologação.

### Implantação prevista

Escolher host Linux ou plataforma de worker persistente isolada, conta de serviço sem privilégios, Node 24, npm ci --ignore-scripts, checkout imutável aprovado. Injetar secrets no backend, restringir egress a endpoints Google/OpenAI e banco TLS de homologação, restringir leitura de processos/dumps, usar filesystem somente leitura onde possível, monitorar logs mínimos (status e razão categórica, sem PII). Configurar supervisor para reiniciar falhas transitórias com backoff e NÃO reiniciar automaticamente código 78. Confirmar que SIGTERM possui janela de desligamento suficiente para a rodada; lease recupera interrupções abruptas. Não executar em hospedagem estática, GitHub Actions agendado ou frontend. Não habilitar produção ou uso com dados reais. O limite de tentativas é reserva operacional, não garantia de custo monetário.

Testes: `node --test test/oca-email-service.test.mjs` verifica cache, escopo, revogação, backoff, interrupção e autorização perdida com respostas sintéticas. CI também mantém testes de fila, worker, PostgreSQL 17 real descartável e regressões. Nenhum serviço de nuvem foi provisionado nem conta real autorizada. Antes de ativar: CI verde, migrações e login técnico conferidos no ambiente dedicado, autorização Google, credenciais protegidas, orçamento/monitoramento, validação real de escopo, teste com mensagem sintética, pausa e revogação. Revisar retenção, truncamento de descoberta, recuperação e LGPD antes de qualquer dado real.

Referência oficial: https://developers.google.com/identity/protocols/oauth2/web-server e https://developers.google.com/identity/protocols/oauth2.

## Gate operacional — antes da primeira ativação

Executar nesta ordem, mantendo produção fora do escopo:

1. Verificar CI do commit exato, histórico de migrações gerenciadas e compatibilidade de dependências. Preservar migrações posteriores de outros módulos. Não reexecutar db/001–020 nem executar o migrador standalone sobre Supabase gerenciado.
2. Verificar backup recente e restaurável do projeto dedicado de homologação; se indisponível, realizar exportação lógica segura e ensaio de restauração em ambiente isolado. O snapshot do repositório não é backup dos dados. Não prosseguir com DDL hospedado enquanto isso não estiver comprovado. Preservar também configuração e grants/roles necessários. Usar a documentação oficial de backup/restore, pois disponibilidade varia por plano.
3. Aplicar somente as novas migrações versionadas 021 e 022 pelo fluxo gerenciado, depois verificar histórico, RLS, grants, índices, triggers e ausência de acessos anon/cross-tenant. Identidade nova deve permanecer NOLOGIN até provisionamento específico.
4. Configurar uma caixa Gmail sintética dedicada, label do usuário e cliente OAuth exclusivo com escopo gmail.readonly. Titular autoriza explicitamente acesso offline. Segredos no secret manager do host; nenhuma credencial em Git/chat/terminal histórico. Não conectar a caixa pessoal nem usar tokens de outro aplicativo.
5. Provisionar binding desabilitado e login dedicado com TLS, sem permissões adicionais e sem credencial administrativa. Executar, com OCA_EMAIL_STAGING_ONLY=yes e OCA_EMAIL_CONTINUOUS desativado:

       node oca-email-preflight.mjs

   A verificação exige papel técnico restrito e binding único pausado. Renova token, consulta somente metadados do perfil e label Gmail e consulta a identidade do modelo OpenAI pelo endpoint de metadados. Não lista/abre mensagens, não realiza inferência, não modifica banco, não ativa worker e não comprova compatibilidade do modelo com JSON schema. Falha ou escopo indevido bloqueia. O resultado contém apenas estados categóricos, messageReads=0, inferenceCalls=0, canActivate=false. Teste automatizado: node --test test/oca-email-preflight.test.mjs.
6. Após aprovação explícita da primeira rodada de homologação, preparar exatamente um e-mail fictício simples com nome e endereço de teste, label autorizado e orçamento restrito de API. Habilitar binding exclusivamente no banco de homologação; executar uma rodada, confirmar candidato e ausência de lead antes da revisão. Aprovar com sessão humana MFA e verificar lead, interação e auditoria; repetir e conferir idempotência. Testar rejeição, pausa, falha de autorização e outro tenant. Pausar novamente no encerramento.
7. Só após o teste real bem-sucedido, implantar a instância contínua em um host persistente autorizado e monitorado. Confirmar custo/limites do provedor antes de contratar recursos. Verificar supervisor, SIGTERM, revogação, retenção, cobertura da descoberta, backup e recuperação. Não confundir CI verde com homologação operacional.

Se a implantação falhar: pausar, interromper serviço, revogar/rotacionar credenciais específicas se necessário, preservar auditoria e evidências, reverter o checkout aprovado. Restaurar somente mediante procedimento revisado em banco isolado, nunca apagar tabelas do CRM. Nenhum deploy ou migração hospedada é efeito deste documento.

Referências: https://supabase.com/docs/guides/platform/backups ; https://developers.google.com/identity/protocols/oauth2 ; https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.labels/get .
