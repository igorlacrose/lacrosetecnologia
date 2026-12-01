import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID, createHash } from 'node:crypto';
import { createPreviewDatabase, withIdentity, fixture } from '../preview-db.mjs';
import { serveWorkspace } from '../workspace.mjs';

const hash = x=>createHash('sha256').update(x).digest('hex');
const proposal = ()=>({version:1,eventId:randomUUID(),conversationId:randomUUID(),sourceDigest:hash(randomUUID()),name:'Cliente fictício',email:'fixture@example.test',consent:false});
const claims = (sub,aal='aal2')=>({sub,aal});
test('OCA queue: durable review, MFA, tenant isolation, replay, rejection and audit',async t=>{
  const db=await createPreviewDatabase();
  t.after(()=>db.close());
  const operator=randomUUID();
  await db.query('insert into auth.users values ($1)',[operator]);
  await db.query("insert into lkz_vnext.memberships values ($1,$2,'operator',true)",[fixture.tenant,operator]);
  const a=claims(fixture.admin),o=claims(operator),v=claims(fixture.viewer),b=claims(fixture.secondAdmin);
  const call=(identity,method='GET',data,tenant=fixture.tenant,id='')=>serveWorkspace(new Request(
    'http://localhost/api/oca/review-queue'+(id?'/'+id:'')+'?tenant='+tenant,
    {method,...(method==='POST'?{headers:{'content-type':'application/json'},body:JSON.stringify(data)}:{})}),db,identity);
  const p=proposal(),decision={decision:'approved',reviewRef:'fixture_review_1'};
  assert.equal((await call(null)).status,401);
  assert.equal((await call(v)).status,403);
  assert.equal((await call(claims(fixture.admin,'aal1'))).status,403);
  assert.equal((await call(b)).status,403);
  assert.equal((await call(o,'POST',{...p,consent:true})).status,400);
  assert.equal((await call(o,'POST',p)).status,201);
  assert.equal((await call(o,'POST',p)).status,200);
  assert.equal((await call(o,'POST',{...p,name:'Different'})).status,409);
  assert.equal((await call(o,'POST',{...p,eventId:randomUUID()})).status,409);
  assert.equal((await call(b,'GET',undefined,fixture.secondTenant)).status,200);
  assert.deepEqual((await (await call(b,'GET',undefined,fixture.secondTenant)).json()).items,[]);
  assert.equal((await call(o,'POST',decision,fixture.tenant,p.eventId)).status,403);
  await assert.rejects(withIdentity(db,o,tx=>tx.query(
    "insert into lkz_vnext.oca_email_decisions(tenant_id,id,decision,review_ref) values($1,$2,'approved','fixture_ref')",
    [fixture.tenant,p.eventId])),{code:'42501'});
  await assert.rejects(withIdentity(db,a,tx=>tx.query(
    "update lkz_vnext.oca_email_proposals set name='changed' where id=$1",[p.eventId])),{code:'42501'});
  const counts=()=>db.query('select (select count(*)::int from lkz_vnext.leads) as leads,(select count(*)::int from lkz_vnext.interactions) as interactions');
  assert.deepEqual((await counts()).rows[0],{leads:0,interactions:0});
  const list=await (await call(a)).json();
  assert.equal(list.items[0].status,'awaiting_review');
  assert.equal(list.canReview,true);
  assert.equal((await call(a,'POST',decision,fixture.tenant,p.eventId)).status,201);
  assert.equal((await call(a,'POST',decision,fixture.tenant,p.eventId)).status,200);
  assert.equal((await call(a,'POST',{...decision,decision:'rejected'},fixture.tenant,p.eventId)).status,409);
  assert.deepEqual((await counts()).rows[0],{leads:1,interactions:1});
  const q=proposal();
  assert.equal((await call(o,'POST',q)).status,201);
  assert.equal((await call(a,'POST',{decision:'rejected',reviewRef:'fixture_reject'},fixture.tenant,q.eventId)).status,201);
  assert.deepEqual((await counts()).rows[0],{leads:1,interactions:1});
  const audit=await db.query("select entity,actor_id from lkz_vnext.audit where entity in ('oca_email_proposals','oca_email_decisions','leads','interactions')");
  assert.equal(audit.rows.length,6);
  assert.equal(audit.rows.filter(x=>x.entity==='oca_email_proposals'&&x.actor_id===operator).length,2);
  assert.equal(audit.rows.filter(x=>x.entity==='oca_email_decisions'&&x.actor_id===fixture.admin).length,2);
  await db.query('update lkz_vnext.memberships set active=false where user_id=$1',[operator]);
  assert.equal((await call(o)).status,403);
});
