-- Financeiro do dono: contas a pagar e a receber. Só registro; nada movimenta dinheiro.
-- Cada operador (com MFA) enxerga e altera apenas os próprios lançamentos.
create table public.financeiro_lancamentos (
  id uuid primary key default gen_random_uuid(),
  dono uuid not null default auth.uid(),
  escopo text not null check (escopo in ('pessoal','empresa')),
  tipo text not null check (tipo in ('entrada','saida')),
  descricao text not null check (length(descricao) between 2 and 200 and descricao !~ '[[:cntrl:]]'),
  categoria text not null check (length(categoria) between 1 and 80 and categoria !~ '[[:cntrl:]]'),
  centavos bigint not null check (centavos between 1 and 99999999900),
  vencimento date not null,
  pago_em date,
  origem text check (length(origem) <= 140),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  excluido_em timestamptz,
  unique (dono, origem)
);
create index financeiro_lancamentos_dono on public.financeiro_lancamentos (dono, vencimento) where excluido_em is null;
alter table public.financeiro_lancamentos enable row level security;
revoke all on public.financeiro_lancamentos from public, anon, authenticated;
grant select on public.financeiro_lancamentos to authenticated;
grant insert (escopo, tipo, descricao, categoria, centavos, vencimento, pago_em, origem) on public.financeiro_lancamentos to authenticated;
grant update (escopo, tipo, descricao, categoria, centavos, vencimento, pago_em, atualizado_em, excluido_em) on public.financeiro_lancamentos to authenticated;
create policy financeiro_do_dono on public.financeiro_lancamentos for all to authenticated
  using (dono = (select auth.uid()) and (select lkz_adm_private.is_operator()))
  with check (dono = (select auth.uid()) and (select lkz_adm_private.is_operator()));
