import assert from 'node:assert/strict';
import {test} from 'node:test';
import pg from 'pg';
import {fixture} from './preview-db.mjs';
import {migrateStaging,openStagingDatabase,assertWorkspaceRole} from './staging-db.mjs';
import {runOcaEmailCycle} from './oca-email-worker.mjs';
import {serveWorkspace} from './workspace.mjs';

// Disposable runner service only. Never accepts a database URL from the environment.
const connection=process.env.GITHUB_ACTIONS==='true' && process.env.CI_OCA_PG17_LOCAL==='1'
  ? 'postgresql://postgres:ci-local-only-not-a-secret@127.0.0.1:5432/lkz_vnext_stage_oca'
  : undefined;
function asUser(name){
  const url=new URL(connection);
  url.username=name;
  return url.toString();
}
test('native PostgreSQL 17: distinct worker and workspace sessions, MFA, RLS and pause',{skip:!connection},async t=>{
  const db=new pg.Pool({connectionString:connection,max:3});
  const migrator=openStagingDatabase(connection);
  t.after(async()=>{await migrator.close();await db.end();});
  await db.query([
    'create role anon nologin;',
    'create role authenticated nologin;',
    'create schema auth;',
    'create table auth.users(id uuid primary key);',
    'grant usage on schema auth to authenticated;',
    "create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;",
    "create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;"
  ].join('\n'));
  await migrateStaging(migrator);
  await migrateStaging(migrator);
  await db.query("insert into lkz_vnext.tenants values ($1,'Fixture A'),($2,'Fixture B')",[fixture.tenant,fixture.secondTenant]);
  await db.query('insert into auth.users values($1),($2)',[fixture.admin,fixture.secondAdmin]);
  await db.query("insert into lkz_vnext.memberships values($1,$2,'admin',true),($3,$4,'admin',true)",[fixture.tenant,fixture.admin,fixture.secondTenant,fixture.secondAdmin]);
  await db.query("alter role lkz_vnext_oca_email_runtime login password 'ci-local-only-not-a-secret'");
  await db.query("alter role lkz_vnext_runtime login password 'ci-local-only-not-a-secret'");
  const workerDb=openStagingDatabase(asUser('lkz_vnext_oca_email_runtime'));
  const workspace=openStagingDatabase(asUser('lkz_vnext_runtime'));
  t.after(async()=>{await workerDb.close();await workspace.close();});
  await assertWorkspaceRole(workspace);
  const tenant=fixture.tenant;
  await db.query("insert into lkz_vnext.oca_email_worker_settings(tenant_id,runtime_name,mailbox,label_id,enabled,daily_attempt_limit) values($1,'lkz_vnext_oca_email_runtime','pilot@example.test','Label_123',true,1)",[tenant]);
  let modelCalls=0;
  const request=async(url,options)=>{
    if(url.endsWith('/profile'))return Response.json({emailAddress:'pilot@example.test'});
    if(url.includes('/messages?')){
      assert.equal(new URL(url).searchParams.get('labelIds'),'Label_123');
      return Response.json({messages:[{id:'m1',threadId:'t1'},{id:'m2',threadId:'t2'}]});
    }
    if(url.includes('/messages/')){
      const id=url.split('/messages/')[1].split('?')[0];
      return Response.json({id,threadId:'t1',labelIds:['Label_123'],payload:{mimeType:'text/plain',body:{data:Buffer.from('Cadastro de Cliente Teste cliente@example.test').toString('base64url')}}});
    }
    assert.equal(url,'https://api.openai.com/v1/responses');modelCalls++;
    return Response.json({status:'completed',output:[{type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text:JSON.stringify({kind:'cadastro',name:'Cliente Teste',email:'cliente@example.test'})}]}]});
  };
  const run=()=>runOcaEmailCycle({db:workerDb,gmailToken:'synthetic',apiKey:'synthetic',model:'test-model',request});
  assert.equal((await run()).status,'awaiting_review');
  assert.equal((await run()).status,'idle_or_limited');
  assert.equal(modelCalls,1);
  await assert.rejects(workerDb.transaction(tx=>tx.query("insert into lkz_vnext.leads(tenant_id,name,email) values($1,'X','x@example.test')",[tenant])),{code:'42501'});
  await assert.rejects(workerDb.transaction(tx=>tx.query("update lkz_vnext.oca_email_worker_settings set enabled=true")),{code:'42501'});
  await assert.rejects(workerDb.transaction(tx=>tx.query("insert into lkz_vnext.oca_email_jobs(tenant_id,id,message_id,source_digest) values($1,gen_random_uuid(),'other',repeat('0',64))",[fixture.secondTenant])),{code:'42501'});
  const admin={sub:fixture.admin,aal:'aal2'};
  const api=(route,data,identity=admin,target=tenant)=>serveWorkspace(new Request('http://localhost/api/oca/'+route+'?tenant='+target,
    data===undefined?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}),workspace,identity);
  const response=await api('review-queue');
  const list=await response.json();
  assert.equal(response.status,200,JSON.stringify(list));
  assert.equal(list.items.length,1);
  assert.equal(list.items[0].source,'gmail_worker');
  assert.equal((await db.query('select count(*)::int as total from lkz_vnext.leads')).rows[0].total,0);
  const id=list.items[0].id;
  const decision={decision:'approved',reviewRef:'fixture_0001'};
  assert.equal((await api('review-queue/'+id,decision,{sub:fixture.admin,aal:'aal1'})).status,403);
  assert.equal((await api('review-queue/'+id,decision)).status,201);
  assert.equal((await api('review-queue/'+id,decision)).status,200);
  assert.equal((await db.query('select count(*)::int as total from lkz_vnext.leads')).rows[0].total,1);
  assert.equal((await api('worker',{enabled:false})).status,200);
  assert.equal((await api('worker',{enabled:true})).status,400);
  assert.equal((await run()).status,'paused');
  assert.equal(modelCalls,1);
  assert.equal((await api('worker',undefined,{sub:fixture.secondAdmin,aal:'aal2'},fixture.secondTenant)).status,200);
  const other=await(await api('worker',undefined,{sub:fixture.secondAdmin,aal:'aal2'},fixture.secondTenant)).json();
  assert.equal(other.configured,false);
});
