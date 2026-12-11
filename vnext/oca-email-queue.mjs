const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const digest=/^[0-9a-f]{64}$/;
const reviewRef=/^[A-Za-z0-9_-]{8,100}$/;
const emailPattern=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store'}});
const invalid=()=>json({error:'Dados inválidos.'},400);
const deny=()=>json({error:'Ação sem permissão.'},403);
const keys=(obj,expected)=>obj && Object.keys(obj).sort().join(',')===expected;

// Called only by the authenticated workspace, in its RLS-bound transaction.
export async function serveOcaEmailQueue(tx, request, tenant, role, parts, data) {
  if (!['admin','operator'].includes(role)) return deny();
  if (request.method==='GET' && parts.length===2) {
    const after=new URL(request.url).searchParams.get('after');
    if (after!==null && !uuid.test(after)) return invalid();
    const {rows}=await tx.query(
      "with candidates as (select p.id,p.name,p.email,p.created_at,p.actor_id,coalesce(d.decision,'awaiting_review') as status,"+
      "d.created_at as reviewed_at,d.actor_id as reviewer_id,'manual_import' as source from lkz_vnext.oca_email_proposals p "+
      "left join lkz_vnext.oca_email_decisions d on (d.tenant_id,d.id)=(p.tenant_id,p.id) where p.tenant_id=$1 "+
      "union all select j.id,j.name,j.email,j.created_at,null::uuid,'awaiting_review',null::timestamptz,null::uuid,'gmail_worker' "+
      "from lkz_vnext.oca_email_jobs j where j.tenant_id=$1 and j.state='awaiting_review' and not exists "+
      "(select 1 from lkz_vnext.oca_email_proposals p where (p.tenant_id,p.id)=(j.tenant_id,j.id))) "+
      "select * from candidates where ($2::uuid is null or id>$2::uuid) order by id limit 51",[tenant,after]);
    const items=rows.slice(0,50);
    return json({items,next:rows.length>50?items[49].id:null,canReview:role==='admin',autonomous:false});
  }
  if (request.method!=='POST') return json({error:'Ação indisponível.'},404);
  if (parts.length===2) {
    if (!keys(data,'consent,conversationId,email,eventId,name,sourceDigest,version') ||
      data.version!==1 || data.consent!==false || !uuid.test(data.eventId??'') || !uuid.test(data.conversationId??'') ||
      !digest.test(data.sourceDigest??'') || typeof data.name!=='string' ||
      typeof data.email!=='string') return invalid();
    const name=data.name.trim(),email=data.email.trim().toLowerCase();
    if (!name || name.length>160 || email.length>254 || !emailPattern.test(email) ||
      /[\u0000-\u001f\u007f]/.test(name+email)) return invalid();
    const args=[tenant,data.eventId,data.sourceDigest,name,email];
    const inserted=await tx.query(
      'insert into lkz_vnext.oca_email_proposals(tenant_id,id,source_digest,name,email) '+
      'values($1,$2,$3,$4,$5) on conflict do nothing returning id',args);
    if (inserted.rows.length) return json({id:inserted.rows[0].id,status:'awaiting_review'},201);
    const prior=await tx.query(
      'select p.id,coalesce(d.decision,\'awaiting_review\') as status from lkz_vnext.oca_email_proposals p '+
      'left join lkz_vnext.oca_email_decisions d on (d.tenant_id,d.id)=(p.tenant_id,p.id) '+
      'where p.tenant_id=$1 and p.id=$2 and p.source_digest=$3 and p.name=$4 and p.email=$5',args);
    return prior.rows.length?json(prior.rows[0]):json({error:'Referência em conflito.'},409);
  }
  if (parts.length===3) {
    if (role!=='admin') return deny();
    if (!uuid.test(parts[2]) || !keys(data,'decision,reviewRef') ||
      !['approved','rejected'].includes(data.decision) || typeof data.reviewRef!=='string' ||
      !reviewRef.test(data.reviewRef)) return invalid();
    // A worker never writes the human proposal or CRM. Materialize its candidate
    // only inside the verified administrator's review transaction.
    const {rows:[job]}=await tx.query("select id,source_digest,name,email from lkz_vnext.oca_email_jobs where tenant_id=$1 and id=$2 and state='awaiting_review'",[tenant,parts[2]]);
    if(job){
      await tx.query("insert into lkz_vnext.oca_email_proposals(tenant_id,id,source_digest,name,email) values($1,$2,$3,$4,$5) on conflict do nothing",[tenant,job.id,job.source_digest,job.name,job.email]);
      const {rows}=await tx.query("select id from lkz_vnext.oca_email_proposals where tenant_id=$1 and id=$2 and source_digest=$3 and name=$4 and email=$5",[tenant,job.id,job.source_digest,job.name,job.email]);
      if(!rows.length)return json({error:'Referência em conflito com extração automática.'},409);
    }
    const args=[tenant,parts[2],data.decision,data.reviewRef];
    const inserted=await tx.query(
      'insert into lkz_vnext.oca_email_decisions(tenant_id,id,decision,review_ref) '+
      'values($1,$2,$3,$4) on conflict(tenant_id,id) do nothing returning id,decision',args);
    if (inserted.rows.length) return json(inserted.rows[0],201);
    const prior=await tx.query(
      'select id,decision from lkz_vnext.oca_email_decisions where tenant_id=$1 and id=$2 '+
      'and decision=$3 and review_ref=$4 and actor_id=auth.uid()',args);
    return prior.rows.length?json(prior.rows[0]):json({error:'Decisão já registrada.'},409);
  }
  return json({error:'Ação indisponível.'},404);
}

export async function serveOcaWorkerStatus(tx,request,tenant,role,parts,data){
  if(!['admin','operator'].includes(role))return deny();
  if(parts.length!==2)return json({error:'Ação indisponível.'},404);
  if(request.method==='GET'){
    const {rows:[s]}=await tx.query("select enabled,daily_attempt_limit from lkz_vnext.oca_email_worker_settings where tenant_id=$1",[tenant]);
    const {rows}=await tx.query("select state,count(*)::int as total from lkz_vnext.oca_email_jobs where tenant_id=$1 group by state",[tenant]);
    return json({configured:Boolean(s),enabled:s?.enabled===true,dailyAttemptLimit:s?.daily_attempt_limit??0,counts:Object.fromEntries(rows.map(r=>[r.state,r.total])),canPause:role==='admin'});
  }
  if(request.method==='POST'){
    if(role!=='admin')return deny();
    // Only pause from the browser. Re-enabling a pilot is a separate provisioning action.
    if(!keys(data,'enabled')||data.enabled!==false)return invalid();
    const {rows}=await tx.query("update lkz_vnext.oca_email_worker_settings set enabled=false where tenant_id=$1 returning enabled",[tenant]);
    return rows.length?json({enabled:false}):json({error:'Worker não configurado.'},409);
  }
  return json({error:'Ação indisponível.'},404);
}
