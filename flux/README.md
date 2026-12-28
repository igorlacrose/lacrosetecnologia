# Lacrose FluX — Local Beta 05

PWA de controle financeiro local, em `/flux/`. Sem login, sem nuvem, sem chamadas de rede (`connect-src 'none'`).

Rodapé do menu com link para lacrosetecnologia.com.br; `stretch.js` faz o efeito elástico nas bordas da rolagem (desligado com "reduzir movimento"). Ícone e rodapé usam a logo A da Lacrose Tecnologia.

## Funções
Painel, meta de economia 2027 (meta fixa, aportes, retirada de emergência, estimativa de rendimento),
lançamentos com edição, limites por categoria, relatórios, CSV e backup JSON.

## Dados (IndexedDB, por navegador)
- `lacrose-flux-local-beta-01` / `transactions`: lançamentos, formato inalterado desde a Beta 02.
- `lacrose-flux-meta`: `moves` (aportes e retiradas) e `config` (meta, limites, aplicação).

O backup continua no formato versão 2 (o LKZ ADM o lê sem alteração); a meta vai no campo extra `goal`, com checksum próprio.

## Rollback
Reverter o commit. A Beta 02 continua abrindo os lançamentos; a meta fica preservada no banco separado, mas
não aparece nela, e ela ignora o campo `goal` ao restaurar. Ao reverter, suba também o nome do cache em `sw.js`.

## Riscos e pendências
- Sem criptografia nem senha: quem usa o mesmo navegador vê os dados.
- Ano da meta fixo em 2027; taxas de referência de 28/12/2026 ficam no código e são editáveis na tela.
- Falta testar instalação PWA e Safari em iPhone físico.
- `LEIA-ME.txt`, `pwa.js` e `service-worker.js` são da geração anterior e não são usados por `index.html`.
