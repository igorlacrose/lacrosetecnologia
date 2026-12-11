import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID,randomBytes} from 'node:crypto';
import {createPreviewDatabase,fixture,withIdentity} from '../preview-db.mjs';

test('recovered WhatsApp schema: inert sender, tenant isolation and signed-event projection boundary',async t=>{
  const db=await createPreviewDatabase();
  t.after(()=>db.close());
  const tenant=fixture.tenant,other=fixture.secondTenant;
  const admin={sub:fixture.admin,aal:'aal2'};
  const viewer={sub:fixture.viewer,aal:'aal2'};
  const cross={sub:fixture.secondAdmin,aal:'aal2'};
  const connection=randomUUID(),template=randomUUID(),outbox=randomUUID();
  const waba='123456789012',phone='123456789013',peer='+15555550100',messageId='wamid.fixture-only';
  const roles=(await db.query("select rolcanlogin,rolsuper,rolbypassrls,rolinherit from pg_roles where rolname='lkz_vnext_whatsapp_runtime'")).rows;
  assert.equal(roles.length,1);
  assert.deepEqual(roles[0],{rolcanlogin:false,rolsuper:false,rolbypassrls:false,rolinherit:false});
  await withIdentity(db,admin,async tx=>{
    const result=await tx.query("insert into lkz_vnext.clients(tenant_id,name,email) values($1,'QA client','qa-whatsapp@example.test') returning id",[tenant]);
    assert.ok(result.rows[0].id);
    await tx.query("insert into lkz_vnext.crm_message_versions(tenant_id,id,revision,title,body,active) values($1,$2,1,'QA template','QA text',true)",[tenant,template]);
  });
  const actualClient=(await db.query("select id from lkz_vnext.clients where tenant_id=$1 and email='qa-whatsapp@example.test'",[tenant])).rows[0].id;
  await db.query("insert into lkz_vnext.whatsapp_connections(tenant_id,id,meta_waba_id,meta_phone_number_id,token_ciphertext,token_nonce) values($1,$2,$3,$4,$5,$6)",[tenant,connection,waba,phone,Buffer.from('synthetic-ciphertext'),randomBytes(12)]);
  const add=(claims,id=outbox)=>withIdentity(db,claims,tx=>tx.query(
    "insert into lkz_vnext.whatsapp_crm_outbox(tenant_id,id,client_id,connection_id,template_id,template_revision,variables,peer_phone,body) values($1,$2,$3,$4,$5,1,'{}'::jsonb,$6,'QA text')",
    [tenant,id,actualClient,connection,template,peer]));
  await assert.rejects(add(viewer,randomUUID()),{code:'42501'});
  await assert.rejects(add({...admin,aal:'aal1'},randomUUID()),{code:'42501'});
  await assert.rejects(add(cross,randomUUID()),{code:'42501'});
  await add(admin);
  const list=claims=>withIdentity(db,claims,tx=>tx.query('select state from lkz_vnext.whatsapp_crm_outbox'));
  assert.deepEqual((await list(admin)).rows,[{state:'queued'}]);
  assert.deepEqual((await list(cross)).rows,[]);
  assert.deepEqual((await list(viewer)).rows,[]);
  await assert.rejects(withIdentity(db,admin,tx=>tx.query("update lkz_vnext.whatsapp_crm_outbox set state='read'")),{code:'42501'});
  await assert.rejects(withIdentity(db,admin,tx=>tx.query('select token_ciphertext from lkz_vnext.whatsapp_connections')),{code:'42501'});
  await assert.rejects(withIdentity(db,null,tx=>tx.query('select * from lkz_vnext.whatsapp_crm_outbox')),{code:'42501'});
  // SQL-only provider fixtures. No HTTP request, actual phone or spending.
  await db.transaction(async tx=>{
    await tx.exec('set local role lkz_vnext_whatsapp_sender');
    await tx.query("update lkz_vnext.whatsapp_crm_outbox set state='dispatching',meta_message_id=$3 where tenant_id=$1 and id=$2",[tenant,outbox,messageId]);
  });
  const event=async(status,target=tenant)=>db.transaction(async tx=>{
    await tx.exec('set local role lkz_vnext_reminder_bridge');
    await tx.query("insert into lkz_vnext.whatsapp_crm_status_events(tenant_id,meta_phone_number_id,meta_message_id,status,event_at) values($1,$2,$3,$4,now()-interval '1 second')",[target,phone,messageId,status]);
  });
  await assert.rejects(event('sent',other),{code:'42501'});
  await event('delivered');await event('sent');
  assert.deepEqual((await list(admin)).rows,[{state:'delivered'}]);
  await event('read');
  assert.deepEqual((await list(admin)).rows,[{state:'read'}]);
  await db.transaction(async tx=>{
    await tx.exec('set local role lkz_vnext_reminder_bridge');
    await tx.query("insert into lkz_vnext.whatsapp_connection_events(tenant_id,meta_waba_id,meta_phone_number_id,event_type,event_at) values($1,$2,$3,'PARTNER_REMOVED',now()-interval '1 second')",[tenant,waba,phone]);
  });
  const gate=(await db.query("select connection_state,billing_state from lkz_vnext.whatsapp_connections where tenant_id=$1 and id=$2",[tenant,connection])).rows[0];
  assert.deepEqual(gate,{connection_state:'revoked',billing_state:'unverified'});
});
