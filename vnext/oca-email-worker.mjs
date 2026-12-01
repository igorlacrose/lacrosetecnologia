import { randomUUID } from 'node:crypto';
import { emailSource,listPilotMessages,prepareEmail } from './oca-email-staging.mjs';

const role='lkz_vnext_oca_email_runtime';
const lock=async(tx,tenant)=>tx.query("select pg_advisory_xact_lock(hashtextextended($1,0))",['oca-email:'+tenant]);
const settings=async tx=>(await tx.query('select tenant_id,mailbox,label_id,enabled,daily_attempt_limit from lkz_vnext.oca_email_worker_settings')).rows[0];
export async function assertOcaEmailWorker(db){
  await db.transaction(async tx=>{
    const {rows:[r]}=await tx.query("select current_user as runtime_name,session_user as session_name,rolsuper,rolbypassrls,rolcreaterole,rolcreatedb,rolinherit,(select count(*) from pg_roles p where p.rolname<>current_user and pg_has_role(current_user,p.oid,'MEMBER')) as memberships from pg_roles where rolname=current_user");
    if(r?.runtime_name!==role||r.session_name!==role||r.rolsuper||r.rolbypassrls||r.rolcreaterole||r.rolcreatedb||r.rolinherit||Number(r.memberships))throw new Error('invalid_worker_role');
    const {rows:[check]}=await tx.query("select count(*)::int as count,coalesce(bool_and(row_security_active(c.oid)),false) as enforced from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='lkz_vnext' and c.relname in ('oca_email_jobs','oca_email_attempts','oca_email_worker_settings')");
    if(Number(check.count)!==3||!check.enforced)throw new Error('worker_rls_required');
  });
}

export async function runOcaEmailCycle({db,gmailToken,getGmailToken,apiKey,model,request=fetch}) {
  await assertOcaEmailWorker(db);
  const s=await db.transaction(settings);
  if(!s?.enabled)return {status:'paused'};
  if(getGmailToken)gmailToken=await getGmailToken();
  const discovery=await listPilotMessages({mailbox:s.mailbox,labelId:s.label_id,gmailToken,request});
  await db.transaction(async tx=>{
    await lock(tx,s.tenant_id);
    if(!(await settings(tx))?.enabled)return;
    for(const messageId of discovery.ids){
      const id=emailSource(s.mailbox,messageId);
      await tx.query('insert into lkz_vnext.oca_email_jobs(tenant_id,id,message_id,source_digest) values($1,$2,$3,$4) on conflict do nothing',[s.tenant_id,id.eventId,messageId,id.sourceDigest]);
    }
  });
  const job=await db.transaction(async tx=>{
    await lock(tx,s.tenant_id);
    const policy=await settings(tx);
    if(!policy?.enabled)return null;
    await tx.query("update lkz_vnext.oca_email_jobs set state='failed',lease_token=null,lease_until=null where tenant_id=$1 and state='processing' and attempts=3 and lease_until<=now()",[s.tenant_id]);
    const {rows:[usage]}=await tx.query("select count(*)::int as total from lkz_vnext.oca_email_attempts where tenant_id=$1 and reserved_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC'",[s.tenant_id]);
    if(Number(usage.total)>=policy.daily_attempt_limit)return null;
    const token=randomUUID();
    const {rows:[j]}=await tx.query("with next as (select id from lkz_vnext.oca_email_jobs where tenant_id=$1 and attempts<3 and ((state='queued' and next_attempt_at<=now()) or (state='processing' and lease_until<=now())) order by created_at,id limit 1 for update skip locked) update lkz_vnext.oca_email_jobs j set state='processing',attempts=attempts+1,lease_token=$2,lease_until=now()+interval '2 minutes' from next where j.tenant_id=$1 and j.id=next.id returning j.id,j.message_id,j.source_digest,j.attempts,j.lease_token",[s.tenant_id,token]);
    if(!j)return null;
    await tx.query('insert into lkz_vnext.oca_email_attempts(tenant_id,job_id,attempt_no) values($1,$2,$3)',[s.tenant_id,j.id,j.attempts]);
    return j;
  });
  if(!job)return {status:'idle_or_limited',truncated:discovery.truncated};
  let state='failed',name=null,email=null,authLost=false;
  try{
    const result=await prepareEmail({messageId:job.message_id,mailbox:s.mailbox,labelId:s.label_id,gmailToken,apiKey,model,request,
      beforeModel:()=>db.transaction(async tx=>{
        if(!(await settings(tx))?.enabled)return false;
        const {rows}=await tx.query("select id from lkz_vnext.oca_email_jobs where tenant_id=$1 and id=$2 and lease_token=$3 and state='processing' and lease_until>now()",[s.tenant_id,job.id,job.lease_token]);
        return rows.length===1;
      })});
    if(result.status==='awaiting_review'){
      if(result.proposal.eventId!==job.id||result.proposal.sourceDigest!==job.source_digest)throw new Error('source_mismatch');
      state='awaiting_review';name=result.proposal.name;email=result.proposal.email;
    }else state=result.status==='not_registration'?'ignored':'manual_review';
  }catch(error){
    authLost=error.message==='gmail_unauthorized';
    if(['unsupported_mime','unsupported_body','message_not_allowed'].includes(error.message))state='manual_review';
    else state=job.attempts<3?'queued':'failed';
  }
  const completed=await db.transaction(async tx=>{
    const {rows}=await tx.query("update lkz_vnext.oca_email_jobs set state=$4,name=$5,email=$6,lease_token=null,lease_until=null,next_attempt_at=now()+interval '5 minutes' where tenant_id=$1 and id=$2 and lease_token=$3 and state='processing' and lease_until>now() returning id",[s.tenant_id,job.id,job.lease_token,state,name,email]);
    return rows.length===1;
  });
  return {status:completed?state:'lease_lost',truncated:discovery.truncated,...(authLost?{authLost:true}:{})};
}
