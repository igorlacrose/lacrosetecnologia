begin;

-- Local/QA preparation only. Does not replay 020, enable LOGIN or authorize spend.
do $$ begin
  if not exists(select 1 from pg_roles where rolname='lkz_vnext_whatsapp_sender') then
    create role lkz_vnext_whatsapp_sender nologin noinherit;
  end if;
  if not exists(select 1 from pg_roles where rolname='lkz_vnext_whatsapp_runtime') then
    create role lkz_vnext_whatsapp_runtime nologin noinherit;
  end if;
end $$;
grant lkz_vnext_whatsapp_sender to lkz_vnext_whatsapp_runtime;
grant usage on schema lkz_vnext,auth to lkz_vnext_whatsapp_sender;

alter table lkz_vnext.whatsapp_crm_inbox add column message_at timestamptz;
grant insert(message_at) on lkz_vnext.whatsapp_crm_inbox to lkz_vnext_reminder_bridge;
-- Existing rows have no provider timestamp and must never open a service window.
alter table lkz_vnext.whatsapp_crm_inbox add constraint crm_message_time
  check(message_at is null or message_at <= received_at);

create table lkz_vnext.whatsapp_crm_outbox (
  tenant_id uuid not null references lkz_vnext.tenants(id),
  id uuid not null,
  actor_id uuid not null default auth.uid(),
  client_id uuid not null,
  connection_id uuid not null,
  template_id uuid not null,
  template_revision integer not null,
  variables jsonb not null check(jsonb_typeof(variables)='object'),
  meta_template jsonb check(meta_template is null or jsonb_typeof(meta_template)='object'),
  peer_phone text not null check(peer_phone ~ '^\+[1-9][0-9]{7,14}$'),
  body text not null check(length(body) between 1 and 3000),
  state text not null default 'queued' check(state in
    ('queued','dispatching','accepted','sent','delivered','read','failed','uncertain','blocked')),
  meta_message_id text check(meta_message_id ~ '^[A-Za-z0-9._:=/-]{1,255}$'),
  failure_code text check(length(failure_code)<=80),
  reserved_brl_cents integer not null default 0 check(reserved_brl_cents>=0),
  budget_month date,
  approval_ref text check(length(approval_ref)<=100),
  attempted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(tenant_id,id),
  unique(tenant_id,connection_id,meta_message_id),
  foreign key(tenant_id,client_id) references lkz_vnext.clients(tenant_id,id),
  foreign key(tenant_id,connection_id) references lkz_vnext.whatsapp_connections(tenant_id,id),
  foreign key(tenant_id,template_id,template_revision)
    references lkz_vnext.crm_message_versions(tenant_id,id,revision)
);
create index whatsapp_outbox_recent on lkz_vnext.whatsapp_crm_outbox(tenant_id,created_at desc);
alter table lkz_vnext.whatsapp_crm_outbox enable row level security;
revoke all on lkz_vnext.whatsapp_crm_outbox from public,anon,authenticated;
grant select on lkz_vnext.whatsapp_crm_outbox to authenticated;
grant insert(tenant_id,id,client_id,connection_id,template_id,template_revision,
  variables,meta_template,peer_phone,body) on lkz_vnext.whatsapp_crm_outbox to authenticated;
create policy outbox_read on lkz_vnext.whatsapp_crm_outbox for select to authenticated
  using(lkz_vnext.has_access(tenant_id,array['admin','operator']));
create policy outbox_enqueue on lkz_vnext.whatsapp_crm_outbox for insert to authenticated
  with check(actor_id=auth.uid() and lkz_vnext.has_access(tenant_id,array['admin','operator']));

-- Sender can read only the CRM resources needed to revalidate each attempt.
grant select on lkz_vnext.whatsapp_crm_outbox to lkz_vnext_whatsapp_sender;
grant update(state,meta_message_id,failure_code,reserved_brl_cents,budget_month,
  approval_ref,attempted_at,updated_at) on lkz_vnext.whatsapp_crm_outbox to lkz_vnext_whatsapp_sender;
create policy outbox_sender on lkz_vnext.whatsapp_crm_outbox for all to lkz_vnext_whatsapp_sender
  using(true) with check(true);
grant select on lkz_vnext.clients,lkz_vnext.client_relationships,lkz_vnext.crm_message_versions,
  lkz_vnext.tenants,lkz_vnext.whatsapp_crm_inbox,lkz_vnext.whatsapp_opt_outs,
  lkz_vnext.whatsapp_connections,lkz_vnext.memberships to lkz_vnext_whatsapp_sender;
-- PostgreSQL requires UPDATE on at least one column for SELECT FOR UPDATE.
-- Only timestamps are granted; consent, phone, token and billing stay read-only.
grant update(updated_at) on lkz_vnext.client_relationships,lkz_vnext.whatsapp_connections
  to lkz_vnext_whatsapp_sender;
create policy sender_profile_lock on lkz_vnext.client_relationships for update to lkz_vnext_whatsapp_sender
  using(true) with check(true);
create policy sender_connection_lock on lkz_vnext.whatsapp_connections for update to lkz_vnext_whatsapp_sender
  using(true) with check(true);
do $$ declare r text; begin
  foreach r in array array['clients','client_relationships','crm_message_versions','tenants',
    'whatsapp_crm_inbox','whatsapp_opt_outs','whatsapp_connections','memberships'] loop
    execute format('create policy crm_sender_read on lkz_vnext.%I for select to lkz_vnext_whatsapp_sender using(true)',r);
  end loop;
end $$;

create table lkz_vnext.whatsapp_crm_status_events (
  tenant_id uuid not null,
  meta_phone_number_id text not null,
  meta_message_id text not null check(meta_message_id ~ '^[A-Za-z0-9._:=/-]{1,255}$'),
  status text not null check(status in ('sent','delivered','read','failed')),
  event_at timestamptz not null,
  request_id uuid,
  error_code integer check(error_code>=0),
  billable boolean,
  received_at timestamptz not null default now(),
  primary key(tenant_id,meta_phone_number_id,meta_message_id,status,event_at),
  check(event_at<=received_at)
);
alter table lkz_vnext.whatsapp_crm_status_events enable row level security;
revoke all on lkz_vnext.whatsapp_crm_status_events from public,anon,authenticated;
grant insert(tenant_id,meta_phone_number_id,meta_message_id,status,event_at,request_id,error_code,billable)
  on lkz_vnext.whatsapp_crm_status_events to lkz_vnext_reminder_bridge;
create policy status_append on lkz_vnext.whatsapp_crm_status_events for insert to lkz_vnext_reminder_bridge
  with check(exists(select 1 from lkz_vnext.whatsapp_connections c
    where c.tenant_id=whatsapp_crm_status_events.tenant_id
      and c.meta_phone_number_id=whatsapp_crm_status_events.meta_phone_number_id));

create schema if not exists lkz_vnext_private;
revoke all on schema lkz_vnext_private from public,anon,authenticated;
-- Trigger-only projection; no callable privileged RPC in an exposed schema.
create function lkz_vnext_private.project_crm_status() returns trigger
language plpgsql security definer set search_path='' as $$
declare candidate lkz_vnext.whatsapp_crm_outbox; projected text; failure text;
begin
  if tg_table_name='whatsapp_crm_status_events' then
    select o.* into candidate from lkz_vnext.whatsapp_crm_outbox o
      join lkz_vnext.whatsapp_connections c on (c.tenant_id,c.id)=(o.tenant_id,o.connection_id)
      where o.tenant_id=new.tenant_id and c.meta_phone_number_id=new.meta_phone_number_id
        and (o.meta_message_id=new.meta_message_id or
          (o.meta_message_id is null and o.id=new.request_id
            and o.state in ('dispatching','uncertain')))
      for update of o;
    if candidate.id is null then return new; end if;
    if candidate.meta_message_id is null then
      update lkz_vnext.whatsapp_crm_outbox set meta_message_id=new.meta_message_id
        where tenant_id=candidate.tenant_id and id=candidate.id;
      candidate.meta_message_id:=new.meta_message_id;
    end if;
  else candidate:=new;
  end if;
  select e.status,e.error_code::text into projected,failure
    from lkz_vnext.whatsapp_crm_status_events e
    join lkz_vnext.whatsapp_connections c on c.tenant_id=e.tenant_id
      and c.meta_phone_number_id=e.meta_phone_number_id
    where e.tenant_id=candidate.tenant_id and c.id=candidate.connection_id
      and e.meta_message_id=candidate.meta_message_id
    order by case e.status when 'read' then 4 when 'delivered' then 3
      when 'failed' then 2 else 1 end desc,e.event_at desc limit 1;
  if projected is not null then
    update lkz_vnext.whatsapp_crm_outbox set state=projected,
      failure_code=case when projected='failed' then failure else null end,updated_at=now()
      where tenant_id=candidate.tenant_id and id=candidate.id;
  end if;
  return new;
end $$;
revoke all on function lkz_vnext_private.project_crm_status() from public,anon,authenticated;
create trigger crm_status_project after insert on lkz_vnext.whatsapp_crm_status_events
  for each row execute function lkz_vnext_private.project_crm_status();
create trigger crm_status_reconcile after update of meta_message_id on lkz_vnext.whatsapp_crm_outbox
  for each row when(new.meta_message_id is not null)
  execute function lkz_vnext_private.project_crm_status();

create function lkz_vnext_private.audit_crm_outbox() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into lkz_vnext.audit(tenant_id,actor_id,entity,record_id,operation)
    values(new.tenant_id,new.actor_id,'whatsapp_crm_outbox',new.id,
      case when tg_op='INSERT' then 'QUEUED' else upper(new.state) end);
  return new;
end $$;
revoke all on function lkz_vnext_private.audit_crm_outbox() from public,anon,authenticated;
create trigger crm_outbox_audit after insert or update of state on lkz_vnext.whatsapp_crm_outbox
  for each row execute function lkz_vnext_private.audit_crm_outbox();
commit;
