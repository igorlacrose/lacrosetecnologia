-- LKZ ADM: sessão com MFA de administrador dura no máximo 5 dias, mesmo com o aparelho "lembrado".
-- O navegador já aplica o prazo; esta rotina encerra no servidor (o token atual vence em até 1 h).
create extension if not exists pg_cron;
select cron.schedule(
  'lkz-adm-sessao-5-dias',
  '17 * * * *',
  $$delete from auth.sessions s using public.profiles p
    where p.id = s.user_id and p.role in ('master','admin') and s.aal = 'aal2'
      and s.created_at < now() - interval '5 days'$$
);
