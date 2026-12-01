begin;
-- Single-mailbox staging worker. No login, credentials, bindings or enabled policy created.
create role lkz_vnext_oca_email_runtime nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
grant usage on schema lkz_vnext to lkz_vnext_oca_email_runtime;
create table lkz_vnext.oca_email_worker_settings (
 tenant_id uuid primary key references lkz_vnext.tenants(id),
 id uuid not null default gen_random_uuid(),
 runtime_name name not null unique check(runtime_name='lkz_vnext_oca_email_runtime'),
 mailbox text not null check(mailbox=lower(btrim(mailbox)) and length(mailbox)<=254 and mailbox ~ '^[^[:space:]@]+@[^[:space:]@]+$'),
 label_id text not null check(label_id ~ '^Label_[A-Za-z0-9_-]{1,120}$'),
 enabled boolean not null default false,
 daily_attempt_limit integer not null default 5 check(daily_attempt_limit between 1 and 20)
);
create table lkz_vnext.oca_email_jobs (
 tenant_id uuid not null references lkz_vnext.oca_email_worker_settings(tenant_id),
 id uuid not null,
 message_id text not null check(message_id ~ '^[A-Za-z0-9_-]{1,128}$'),
 source_digest text not null check(source_digest ~ '^[0-9a-f]{64}$'),
 state text not null default 'queued' check(state in ('queued','processing','awaiting_review','ignored','manual_review','failed')),
 attempts integer not null default 0 check(attempts between 0 and 3),
 lease_token uuid, lease_until timestamptz,
 next_attempt_at timestamptz not null default now(),
 name text check(length(btrim(name)) between 1 and 160 and name !~ '[[:cntrl:]]'),
 email text check(email=lower(btrim(email)) and length(email)<=254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+$' and email !~ '[[:cntrl:]]'),
 created_at timestamptz not null default now(),
 primary key(tenant_id,id),unique(tenant_id,message_id),unique(tenant_id,source_digest),
 check((state='processing')=(lease_token is not null and lease_until is not null)),
 check((state='awaiting_review' and name is not null and email is not null) or (state<>'awaiting_review' and name is null and email is null))
);
create index oca_job_ready on lkz_vnext.oca_email_jobs(tenant_id,state,next_attempt_at,created_at);
create table lkz_vnext.oca_email_attempts (
 tenant_id uuid not null,
 job_id uuid not null,
 attempt_no integer not null check(attempt_no between 1 and 3),
 reserved_at timestamptz not null default now(),
 primary key(tenant_id,job_id,attempt_no),
 foreign key(tenant_id,job_id) references lkz_vnext.oca_email_jobs(tenant_id,id)
);
create index oca_attempt_day on lkz_vnext.oca_email_attempts(tenant_id,reserved_at);
alter table lkz_vnext.oca_email_worker_settings enable row level security;
alter table lkz_vnext.oca_email_jobs enable row level security;
alter table lkz_vnext.oca_email_attempts enable row level security;
revoke all on lkz_vnext.oca_email_worker_settings,lkz_vnext.oca_email_jobs,lkz_vnext.oca_email_attempts from public,anon,authenticated,lkz_vnext_oca_email_runtime;
grant select on lkz_vnext.oca_email_worker_settings to authenticated,lkz_vnext_oca_email_runtime;
grant update(enabled) on lkz_vnext.oca_email_worker_settings to authenticated;
grant select on lkz_vnext.oca_email_jobs to authenticated,lkz_vnext_oca_email_runtime;
grant insert(tenant_id,id,message_id,source_digest),update(state,attempts,lease_token,lease_until,next_attempt_at,name,email) on lkz_vnext.oca_email_jobs to lkz_vnext_oca_email_runtime;
grant select,insert(tenant_id,job_id,attempt_no) on lkz_vnext.oca_email_attempts to lkz_vnext_oca_email_runtime;
create policy oca_setting_admin_read on lkz_vnext.oca_email_worker_settings for select to authenticated using(lkz_vnext.has_access(tenant_id,array['admin','operator']));
create policy oca_setting_admin_update on lkz_vnext.oca_email_worker_settings for update to authenticated using(lkz_vnext.has_access(tenant_id,array['admin'])) with check(not enabled and lkz_vnext.has_access(tenant_id,array['admin']));
create policy oca_setting_worker_read on lkz_vnext.oca_email_worker_settings for select to lkz_vnext_oca_email_runtime using(runtime_name=session_user);
create policy oca_job_human_read on lkz_vnext.oca_email_jobs for select to authenticated using(lkz_vnext.has_access(tenant_id,array['admin','operator']));
create policy oca_job_worker_read on lkz_vnext.oca_email_jobs for select to lkz_vnext_oca_email_runtime using(exists(select 1 from lkz_vnext.oca_email_worker_settings s where s.tenant_id=oca_email_jobs.tenant_id and s.runtime_name=session_user));
create policy oca_job_worker_insert on lkz_vnext.oca_email_jobs for insert to lkz_vnext_oca_email_runtime with check(exists(select 1 from lkz_vnext.oca_email_worker_settings s where s.tenant_id=oca_email_jobs.tenant_id and s.runtime_name=session_user and s.enabled));
create policy oca_job_worker_update on lkz_vnext.oca_email_jobs for update to lkz_vnext_oca_email_runtime using(exists(select 1 from lkz_vnext.oca_email_worker_settings s where s.tenant_id=oca_email_jobs.tenant_id and s.runtime_name=session_user)) with check(exists(select 1 from lkz_vnext.oca_email_worker_settings s where s.tenant_id=oca_email_jobs.tenant_id and s.runtime_name=session_user));
create policy oca_attempt_read on lkz_vnext.oca_email_attempts for select to lkz_vnext_oca_email_runtime using(exists(select 1 from lkz_vnext.oca_email_worker_settings s where s.tenant_id=oca_email_attempts.tenant_id and s.runtime_name=session_user));
create policy oca_attempt_insert on lkz_vnext.oca_email_attempts for insert to lkz_vnext_oca_email_runtime with check(exists(select 1 from lkz_vnext.oca_email_worker_settings s where s.tenant_id=oca_email_attempts.tenant_id and s.runtime_name=session_user and s.enabled));
create trigger oca_settings_audit after update on lkz_vnext.oca_email_worker_settings for each row execute function lkz_vnext.audit_crm_change();
commit;
