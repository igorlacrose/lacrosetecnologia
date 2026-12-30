-- LKZ ADM: inativar (reversível) e excluir cliente. Só operador com MFA; tudo auditado.
-- Excluir é recusado quando há proposta, documento, mensagem ou consentimento registrado: nesses casos, inative.
alter table public.contacts add column if not exists inactivated_at timestamptz;

create or replace function lkz_adm_private.set_client_active(p_id uuid, p_active boolean)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_at timestamptz;
begin
  if not coalesce(lkz_adm_private.is_operator(),false) or auth.uid() is null then
    raise exception 'Acesso administrativo com MFA obrigatório.' using errcode='42501';
  end if;
  if p_id is null or p_active is null then raise exception 'Parâmetros inválidos.' using errcode='22023'; end if;
  update public.contacts set inactivated_at=case when p_active then null else coalesce(inactivated_at,clock_timestamp()) end
    where id=p_id returning inactivated_at into v_at;
  if not found then raise exception 'Cliente inexistente.' using errcode='22023'; end if;
  insert into lkz_adm_private.operator_audit(actor_id,target_id,action)
    values(auth.uid(),p_id,case when p_active then 'client.reactivate' else 'client.inactivate' end);
  return jsonb_build_object('id',p_id,'inactivated_at',v_at);
end $$;

create or replace function lkz_adm_private.delete_client(p_id uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if not coalesce(lkz_adm_private.is_operator(),false) or auth.uid() is null then
    raise exception 'Acesso administrativo com MFA obrigatório.' using errcode='42501';
  end if;
  perform 1 from public.contacts where id=p_id for update;
  if not found then raise exception 'Cliente inexistente.' using errcode='22023'; end if;
  if exists(select 1 from lkz_adm_private.client_quotes where contact_id=p_id)
    or exists(select 1 from lkz_adm_private.signature_dossiers where contact_id=p_id)
    or exists(select 1 from lkz_adm_private.contract_text_previews where contact_id=p_id)
    or exists(select 1 from lkz_adm_private.crm_message_previews where contact_id=p_id)
    or exists(select 1 from lkz_adm_private.contact_consent_events where contact_id=p_id)
  then raise exception 'Cliente com histórico registrado. Inative em vez de excluir.' using errcode='23503'; end if;
  delete from lkz_adm_private.client_contract_drafts where contact_id=p_id; -- itens saem em cascata
  delete from public.contacts where id=p_id;
  -- A auditoria guarda só o identificador, sem dados pessoais.
  insert into lkz_adm_private.operator_audit(actor_id,target_id,action) values(auth.uid(),p_id,'client.delete');
  return jsonb_build_object('id',p_id,'deleted',true);
end $$;

create or replace function public.lkz_adm_set_client_active(p_id uuid, p_active boolean)
returns jsonb language sql set search_path to '' as $$ select lkz_adm_private.set_client_active(p_id,p_active); $$;
create or replace function public.lkz_adm_delete_client(p_id uuid)
returns jsonb language sql set search_path to '' as $$ select lkz_adm_private.delete_client(p_id); $$;

revoke all on function lkz_adm_private.set_client_active(uuid,boolean), lkz_adm_private.delete_client(uuid),
  public.lkz_adm_set_client_active(uuid,boolean), public.lkz_adm_delete_client(uuid) from public, anon, authenticated;
grant execute on function lkz_adm_private.set_client_active(uuid,boolean), lkz_adm_private.delete_client(uuid),
  public.lkz_adm_set_client_active(uuid,boolean), public.lkz_adm_delete_client(uuid) to authenticated;
