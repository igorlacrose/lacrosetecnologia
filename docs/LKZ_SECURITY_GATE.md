# LKZ Security & Compliance Gate

Aplicável ao desenvolvimento, manutenção, integrações e releases. Security/privacy by design e deny-by-default. Este documento estabelece critérios, não certifica conformidade nem autoriza publicação.

## Regras obrigatórias
- Inventariar ativos, fluxos de dados, fronteiras de confiança, ambientes e ameaças por alteração; usar OWASP ASVS 5, OWASP API Security, NIST SSDF, LGPD/ANPD e regras setoriais aplicáveis. Rever as referências vigentes em cada release.
- Proteger segredos no servidor/Vault, menor privilégio, TLS, MFA para operações privilegiadas, autorização por objeto/ação/campo, tenant e unidade no servidor; RLS e permissões explícitas quando aplicáveis. Nunca confiar em filtros de interface, IDs, claims ou estado fornecido pelo cliente sem verificação.
- Validar entradas/saídas, limites de tamanho e frequência, consultas parametrizadas, DOM seguro/encoding/CSP, CSRF quando aplicável, proteção SSRF, uploads e replay. Webhooks assinados e idempotentes; pagamentos confirmados pelo provedor no backend, com conciliação e trilha de auditoria.
- Minimizar dados, definir finalidade/base legal, retenção e descarte, controles de exportação, criptografia adequada, registros sem segredos/dados desnecessários. Responder a incidentes e avaliar obrigações de comunicação. Dados de saúde exigem tratamento reforçado.
- Dependências e Actions verificadas, lockfiles e integridade, secret scanning, SAST/SCA, testes de autorização negativos, concorrência, rollback, recuperação em ambiente isolado, logs e monitoramento. Sem acesso de CI a dados reais ou segredos de produção.
- IA: conteúdo externo não é instrução autorizada; ferramentas com escopo mínimo, limites de custo, aprovação humana para ações sensíveis, logs e proteção contra exfiltração.
- Nenhum risco crítico/alto relevante não mitigado, controle essencial sem evidência, backup sem restauração comprovada ou regressão crítica pode receber aprovação de produção. Não desabilitar controles para fazer CI passar. Registrar evidências e responsáveis em local privado; não publicar achados exploráveis.

## Fluxo
Branch isolada -> inventário/backup -> correções mínimas -> testes automatizados + homologação com dados fictícios -> revisão -> aprovação expressa -> merge/deploy -> validação e monitoramento. Gate de CI parcial não equivale a aprovação de release. Mudança de banco exige plano independente de migração e rollback, backup restaurável e autorização de implantação.

Referências: https://asvs.owasp.org/ ; https://owasp.org/www-project-api-security/ ; https://csrc.nist.gov/projects/ssdf ; https://www.gov.br/anpd/ ; https://docs.github.com/en/actions/reference/security/secure-use

## LKZ ADM e LKZ CRM
Preservar testes existentes de sessão/MFA, RLS e ACL, consentimento por canal, contratos, pré-envio, OCA, isolamento, backup e regressão. Verificar autorização efetiva no servidor, auditoria, exportação, cobranças e eventos idempotentes. Não usar demonstrações como comprovação de segurança de produção. Testes de integração com dados fictícios e revisão de configuração hospedada são necessários antes de aprovar release.
