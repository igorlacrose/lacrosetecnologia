begin;
-- Signed lifecycle events may close the gate, never authorize or reopen sending.
create table lkz_vnext.whatsapp_connection_events (
  tenant_id uuid not null references lkz_vnext.tenants(id),
  meta_waba_id text not null check(meta_waba_id ~ '^[0-9]{5,30}$'),
  meta_phone_number_id text not null check(meta_phone_number_id ~ '^[0-9]{5,30}$'),
  event_type text not null check(event_type in ('PARTNER_REMOVED','ACCOUNT_DELETED',
    'ACCOUNT_OFFBOARDED','ACCOUNT_RESTRICTION','ACCOUNT_VIOLATION','DISABLED_UPDATE')),
  event_at timestamptz not null,
  received_at timestamptz not null default now(),
  primary key(tenant_id,meta_waba_id,meta_phone_number_id,event_type,event_at),
  check(event_at<=received_at)
);
alter table lkz_vnext.whatsapp_connection_events enable row level security;
revoke all on lkz_vnext.whatsapp_connection_events from public,anon,authenticated;
grant select(phone_display) on lkz_vnext.whatsapp_connections to lkz_vnext_reminder_bridge;
grant insert(tenant_id,meta_waba_id,meta_phone_number_id,event_type,event_at)
  on lkz_vnext.whatsapp_connection_events to lkz_vnext_reminder_bridge;
create policy connection_event_append on lkz_vnext.whatsapp_connection_events
  for insert to lkz_vnext_reminder_bridge with check(exists(
    select 1 from lkz_vnext.whatsapp_connections c
    where c.tenant_id=whatsapp_connection_events.tenant_id
      and c.meta_waba_id=whatsapp_connection_events.meta_waba_id
      and c.meta_phone_number_id=whatsapp_connection_events.meta_phone_number_id));

create function lkz_vnext_private.close_whatsapp_gate() returns trigger
language plpgsql security definer set search_path='' as $$
declare changed record; target_state text;
begin
  target_state:=case when new.event_type in ('PARTNER_REMOVED','ACCOUNT_DELETED','ACCOUNT_OFFBOARDED')
    then 'revoked' else 'suspended' end;
  for changed in update lkz_vnext.whatsapp_connections c
    set connection_state=case when c.connection_state='revoked' then 'revoked' else target_state end,
      updated_at=now()
    where c.tenant_id=new.tenant_id and c.meta_waba_id=new.meta_waba_id
      and c.meta_phone_number_id=new.meta_phone_number_id and c.connection_state<>'revoked'
      and (target_state='revoked' or c.connection_state<>'suspended')
    returning c.id
  loop
    insert into lkz_vnext.audit(tenant_id,actor_id,entity,record_id,operation)
      values(new.tenant_id,'00000000-0000-4000-8000-000000000000',
        'whatsapp_connections',changed.id,'META_'||new.event_type);
  end loop;
  return new;
end $$;
revoke all on function lkz_vnext_private.close_whatsapp_gate() from public,anon,authenticated;
create trigger close_connection_gate after insert on lkz_vnext.whatsapp_connection_events
  for each row execute function lkz_vnext_private.close_whatsapp_gate();
commit;
