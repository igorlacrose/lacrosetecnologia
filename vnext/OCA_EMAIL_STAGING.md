# OCA Administrativo — piloto supervisionado de e-mail

Incremento experimental do VNext, apenas em homologação. Não altera schema, frontend, produção, OCA comercial ou integrações existentes. Não é um worker contínuo nem libera operação autônoma.

## Fluxo
1. Operador seleciona uma mensagem em caixa de teste dedicada, com label específico.
2. Gmail API (gmail.readonly) confere identidade da caixa e label; somente mensagem text/plain simples, sem anexos, HTML, multipart ou spam/lixeira.
3. Responses API extrai nome e e-mail em JSON estruturado, sem ferramentas, com store=false. Não interpreta consentimento como autorização. Dados ausentes ou inventados bloqueiam a proposta.
4. Proposta local privada, com hash e identificadores estáveis de mensagem e thread.
5. Operador verifica a mensagem original, identidade do solicitante, base legal, prova de autorização e destino de homologação; só então submete o hash original e referência interna da prova.
6. Reusa emissor HMAC existente, restrito ao loopback 4176. Repetir a mesma proposta e referência se houver timeout. Receptor deduplica por evento e protege divergências por 409. O resultado é lead/interação, não conversão em cliente.

## Pré-requisitos e bloqueios
- Node 24 em Linux/WSL, diretório privado em filesystem Linux com permissões 0700 e armazenamento cifrado; não usar pasta sincronizada, repositório, histórico de shell com secrets ou unidade Windows montada.
- Somente mailbox e dados sintéticos para este piloto. Antes de dados reais, revisar Google API Services User Data Policy/Limited Use, autorizações OAuth, LGPD, minimização, retenção, tratamento por terceiros e política de dados OpenAI (store=false não equivale a retenção zero).
- Provisionar token OAuth de acesso temporário com gmail.readonly para conta de teste e label específico; o piloto não implementa refresh token, OAuth onboarding ou agendamento. Provisionar chave OpenAI de projeto restrito, modelo compatível com JSON schema e limites financeiros. Obter credenciais por gerenciador de segredos; jamais via código, chat ou argumentos CLI.
- Configurar no ambiente protegido OCA_EMAIL_STAGING_ONLY=yes, OCA_GMAIL_MAILBOX, OCA_GMAIL_LABEL_ID, OCA_GMAIL_ACCESS_TOKEN, OPENAI_API_KEY, OCA_OPENAI_MODEL e VNEXT_OCA_HMAC_KEY. O receptor VNext deve estar ativo no mesmo host em homologação, com tenant e ator técnico autorizados e chave dedicada.
- A referência de consentimento é declarada pelo operador, não validada por ledger nesta fase. A interface autenticada/MFA e o ledger de aprovação persistente devem preceder uso real; não promover a produção o mecanismo de identidade técnica existente sem revisão independente.
- Nenhum processamento de anexo, envio de e-mail, cadastro automático de cliente ou varredura de caixa. Não conectar mailbox pessoal/produção. Identificadores por thread podem reunir solicitações distintas: divergências exigem revisão. Arquivos de proposta têm PII e devem ser removidos de forma compatível com política de retenção após conciliação. Guardar evidência de aprovação e resultado em sistema autorizado, sem duplicar dados em logs.

## Ensaio manual
No diretório vnext, com ambiente configurado de forma segura:
    node --test test/oca-email-staging.test.mjs
    node oca-email-staging.mjs prepare ID_DA_MENSAGEM /diretorio-privado/proposta.json
Revisar a proposta em ambiente privado e conferir o SHA-256. Não editar a proposta; se mudar o conteúdo, revisar novamente.
    node oca-email-staging.mjs submit /diretorio-privado/proposta.json SHA256_ORIGINAL REFERENCIA_INTERNA
Conferir lead/interação e auditoria no VNext. Repetir com o mesmo hash e referência: deve retornar duplicate; testar também conflito e tenant incorreto.
Os testes automatizados simulam Gmail e OpenAI. Não demonstram OAuth real, execução do receptor hospedado, nem segurança completa. Não realizar merge/deploy sem CI e homologação real com dados sintéticos.

## Próxima entrega
Fila persistente com leases e idempotência antes da chamada à IA, aprovação MFA vinculada ao hash e prova, papel dedicado com menor privilégio e painel OCA no VNext. Depois, OAuth seguro, scheduler com limites de custo, pausa e tratamento de falhas; só então expandir para documentos e cadastros de clientes.