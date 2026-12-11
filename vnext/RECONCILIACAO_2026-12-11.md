# VNext — reconciliação de migrações em 11/12/2026

## Checkpoint de homologação

- Base preservada: PR #117, commit 4d4651b275c433d2b11ea7d5b1a0b4216f64dba4, descendente da QA 2325c356ef649229c499070356b865e2417c2e41.
- As duas migrações de WhatsApp abaixo foram recuperadas do histórico de migrações do Supabase de homologação. SQL preservado, com normalização de finais de linha. Nenhuma credencial ou dado de cliente foi importado.
- Arquivos 021 e 022 do OCA foram comparados com o histórico remoto: conteúdo idêntico após normalização de finais de linha e espaços nas extremidades.

| Histórico Supabase | Arquivo standalone |
| --- | --- |
| 20261130193000 vnext_whatsapp_crm_dispatch | db/023-whatsapp-crm-dispatch.sql |
| 20261130193008 vnext_whatsapp_connection_lifecycle | db/024-whatsapp-connection-lifecycle.sql |
| 20261202114715 vnext_021_oca_email_review_queue | db/021-oca-email-review-queue.sql |
| 20261202114749 vnext_022_oca_email_worker | db/022-oca-email-worker.sql |

A numeração 023/024 mantém os arquivos já aprovados 021/022 e seus checksums. As migrações recuperadas dependem de 010, 012, 013, 019 e 020, e não referenciam as tabelas do OCA e-mail. O teste de regressão deve verificar a nova ordem em banco descartável.

## Limites

- O banco gerenciado já contém todas essas migrações. **Não reaplicar nem executar migrate:staging contra o Supabase gerenciado.**
- A recuperação da estrutura outbox/status/lifecycle não implementa o executor de envio, nem valida webhook real. Não conceder LOGIN ao runtime WhatsApp, Meta, lembretes ou OCA sem revisão de segurança, configuração e autorização específicas.
- Os controles de RLS e estado da conexão são necessários, mas não suficientes para despacho: validar consentimento e revogação por canal, janela de atendimento, modelo Meta aprovado e variáveis, titularidade e faturamento, limites de gastos, duplicidade, concorrência e tratamento de falhas/replays no servidor antes de cada envio.
- O papel de envio tem leitura de recursos sensíveis para a futura revalidação. Revisar escopo e segredos antes de habilitar. Não assumir que inserir uma linha na outbox autoriza envio.
- Usar número de teste, preservar WhatsApp Business comercial. Nenhuma chamada Meta paga, nenhuma migração nova no Supabase, nenhuma publicação em produção nesta reconciliação.
- Aguardar CI do novo commit; backup externo restaurável e testes reais ainda são gates.
