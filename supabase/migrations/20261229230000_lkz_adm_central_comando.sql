-- Despesas lançadas na central de comando. Só operador ativo (master/admin) com MFA.
-- Exclusão é lógica: a linha fica, marcada, para auditoria. Não movimenta dinheiro.
create table public.central_despesas (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  categoria text not null check (categoria in ('imposto','custo','operacional','marketing')),
  descricao text not null check (length(btrim(descricao)) between 2 and 120 and descricao !~ '[[:cntrl:]]'),
  valor numeric(12,2) not null check (valor > 0 and valor <= 9999999),
  produto text not null default 'flux' check (produto in ('flux')),
  criado_por uuid not null default auth.uid(),
  criado_em timestamptz not null default now(),
  excluida_em timestamptz
);
create index central_despesas_data on public.central_despesas (data) where excluida_em is null;
alter table public.central_despesas enable row level security;
revoke all on public.central_despesas from public, anon, authenticated;
grant select on public.central_despesas to authenticated;
grant insert (data, categoria, descricao, valor) on public.central_despesas to authenticated;
grant update (excluida_em) on public.central_despesas to authenticated;
create policy central_despesas_ler on public.central_despesas for select
  to authenticated using ((select lkz_adm_private.is_operator()));
create policy central_despesas_lancar on public.central_despesas for insert
  to authenticated with check ((select lkz_adm_private.is_operator()) and criado_por = (select auth.uid()));
create policy central_despesas_excluir on public.central_despesas for update
  to authenticated using ((select lkz_adm_private.is_operator()) and excluida_em is null)
  with check ((select lkz_adm_private.is_operator()) and excluida_em is not null);
