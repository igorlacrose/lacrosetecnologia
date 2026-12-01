import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createPreviewDatabase,fixture,withIdentity} from '../preview-db.mjs';
import {runOcaEmailCycle} from '../oca-email-worker.mjs';
import {serveWorkspace} from '../workspace.mjs';

test('worker reserves attempts, cannot write CRM, exposes candidate to MFA reviewer and respects pause',async t=>{
  const db=await createPreviewDatabase();t.after(()=>db.close());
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
  // Every worker transaction has a distinct session identity, scoped to that
  // transaction in the embedded fixture. No global session switching leaks into
  // the subsequent human workspace requests.
  const workerDb={transaction:operation=>db.transaction(async tx=>{
    await tx.exec('set local session authorization lkz_vnext_oca_email_runtime');
    return operation(tx);
  })};
  const run=()=>runOcaEmailCycle({db:workerDb,gmailToken:'synthetic',apiKey:'synthetic',model:'test-model',request});
  assert.equal((await run()).status,'awaiting_review');
  assert.equal((await run()).status,'idle_or_limited');
  assert.equal(modelCalls,1);
  await assert.rejects(workerDb.transaction(tx=>tx.query("insert into lkz_vnext.leads(tenant_id,name,email) values($1,'X','x@example.test')",[tenant])),{code:'42501'});
  await assert.rejects(workerDb.transaction(tx=>tx.query("update lkz_vnext.oca_email_worker_settings set enabled=true")),{code:'42501'});
  await assert.rejects(workerDb.transaction(tx=>tx.query("insert into lkz_vnext.oca_email_jobs(tenant_id,id,message_id,source_digest) values($1,gen_random_uuid(),'other',repeat('0',64))",[fixture.secondTenant])),{code:'42501'});
  const admin={sub:fixture.admin,aal:'aal2'};
  const api=(route,data,identity=admin,target=tenant)=>serveWorkspace(new Request('http://localhost/api/oca/'+route+'?tenant='+target,
    data===undefined?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}),db,identity);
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
