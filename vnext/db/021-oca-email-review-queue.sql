begin;
-- Supervised OCA inbox. No service identity, scheduler or outbound communication.
create table lkz_vnext.oca_email_proposals (
  tenant_id uuid not null references lkz_vnext.tenants(id),
  id uuid not null,
  source_digest text not null check(source_digest ~ '^[0-9a-f]{64}$'),
  name text not null check(length(btrim(name)) between 1 and 160 and name !~ '[[:cntrl:]]'),
  email text not null check(email=lower(btrim(email)) and length(email)<=254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+$' and email !~ '[[:cntrl:]]'),
  actor_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key(tenant_id,id),
  unique(tenant_id,source_digest)
);
create table lkz_vnext.oca_email_decisions (
  tenant_id uuid not null,
  id uuid not null,
  decision text not null check(decision in ('approved','rejected')),
  review_ref text not null check(review_ref ~ '^[A-Za-z0-9_-]{8,100}$'),
  actor_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key(tenant_id,id),
  foreign key(tenant_id,id) references lkz_vnext.oca_email_proposals(tenant_id,id)
);
create index oca_email_proposals_recent on lkz_vnext.oca_email_proposals(tenant_id,created_at desc,id);
alter table lkz_vnext.oca_email_proposals enable row level security;
alter table lkz_vnext.oca_email_decisions enable row level security;
revoke all on lkz_vnext.oca_email_proposals,lkz_vnext.oca_email_decisions from public,anon,authenticated;
grant select on lkz_vnext.oca_email_proposals,lkz_vnext.oca_email_decisions to authenticated;
grant insert(tenant_id,id,source_digest,name,email) on lkz_vnext.oca_email_proposals to authenticated;
grant insert(tenant_id,id,decision,review_ref) on lkz_vnext.oca_email_decisions to authenticated;
create policy oca_proposal_read on lkz_vnext.oca_email_proposals for select to authenticated
using(lkz_vnext.has_access(tenant_id,array['admin','operator']));
create policy oca_decision_read on lkz_vnext.oca_email_decisions for select to authenticated
using(lkz_vnext.has_access(tenant_id,array['admin','operator']));
create policy oca_proposal_insert on lkz_vnext.oca_email_proposals for insert to authenticated
with check(actor_id=auth.uid() and lkz_vnext.has_access(tenant_id,array['admin','operator']));
create policy oca_decision_insert on lkz_vnext.oca_email_decisions for insert to authenticated
with check(actor_id=auth.uid() and lkz_vnext.has_access(tenant_id,array['admin']));
-- Append-only decisions. Only a successfully inserted approval can create a lead.
-- Existing CRM RLS applies as the human administrator; no fabricated AAL2.
create function lkz_vnext.apply_oca_email_decision()
returns trigger language plpgsql security invoker set search_path='' as $$
declare p lkz_vnext.oca_email_proposals%rowtype;
declare l lkz_vnext.leads%rowtype;
begin
  if not lkz_vnext.has_access(new.tenant_id,array['admin']) or new.actor_id is distinct from auth.uid() then
    raise exception 'OCA review denied' using errcode='42501';
  end if;
  if new.decision='rejected' then return new; end if;
  select * into strict p from lkz_vnext.oca_email_proposals where tenant_id=new.tenant_id and id=new.id;
  -- Use the message event (not its thread) as the idempotency reference.
  insert into lkz_vnext.leads(tenant_id,oca_reference,name,email)
    values(p.tenant_id,p.id,p.name,p.email) on conflict(tenant_id,oca_reference) do nothing;
  select * into strict l from lkz_vnext.leads where tenant_id=p.tenant_id and oca_reference=p.id;
  if l.name is distinct from p.name or l.email is distinct from p.email then
    raise exception 'OCA reference conflict' using errcode='23505';
  end if;
  insert into lkz_vnext.interactions(tenant_id,lead_id,channel,note)
    values(p.tenant_id,l.id,'oca','OCA e-mail: revisão humana; referência interna '||new.review_ref);
  return new;
end;
$$;
revoke all on function lkz_vnext.apply_oca_email_decision() from public,anon,authenticated;
create trigger oca_apply_decision after insert on lkz_vnext.oca_email_decisions
for each row execute function lkz_vnext.apply_oca_email_decision();
create trigger oca_proposal_audit after insert on lkz_vnext.oca_email_proposals
for each row execute function lkz_vnext.audit_crm_change();
create trigger oca_decision_audit after insert on lkz_vnext.oca_email_decisions
for each row execute function lkz_vnext.audit_crm_change();
commit;
