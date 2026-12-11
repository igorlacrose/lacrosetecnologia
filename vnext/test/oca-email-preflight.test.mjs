import assert from 'node:assert/strict';
import {test} from 'node:test';
import {verifyPilotProviders,preflightPausedWorker} from '../oca-email-preflight.mjs';

const config={mailbox:'pilot@example.test',labelId:'Label_123',model:'fixture-model',apiKey:'fixture-api',tokenProvider:{getToken:async()=> 'fixture-access'}};
function fixture({mailbox=config.mailbox,labelId=config.labelId,model=config.model}={}){
  const calls=[];
  const request=async(url,options)=>{
    calls.push(url);
    assert.equal(options.method,'GET');
    assert.equal(options.redirect,'error');
    if(url.endsWith('/profile'))return Response.json({emailAddress:mailbox});
    if(url.includes('/labels/'))return Response.json({id:labelId,type:'user'});
    assert.equal(url,'https://api.openai.com/v1/models/fixture-model');
    return Response.json({object:'model',id:model});
  };
  return {calls,request};
}
test('preflight uses only metadata endpoints, no message reads or inference',async()=>{
  const {calls,request}=fixture();
  const result=await verifyPilotProviders({...config,request});
  assert.equal(result.messageReads,0);
  assert.equal(result.inferenceCalls,0);
  assert.equal(calls.length,3);
  assert.ok(!JSON.stringify(result).includes(config.mailbox));
  assert.ok(calls.every(url=>!url.includes('/messages')));
});
test('preflight stops before label or model when mailbox binding is wrong',async()=>{
  const {calls,request}=fixture({mailbox:'wrong@example.test'});
  await assert.rejects(verifyPilotProviders({...config,request}),/mailbox_mismatch/);
  assert.equal(calls.length,1);
});
test('preflight stops before model when label is wrong',async()=>{
  const {calls,request}=fixture({labelId:'Label_wrong'});
  await assert.rejects(verifyPilotProviders({...config,request}),/label_mismatch/);
  assert.equal(calls.length,2);
});
test('preflight rejects a mismatched model identity',async()=>{
  const {request}=fixture({model:'another-model'});
  await assert.rejects(verifyPilotProviders({...config,request}),/model_mismatch/);
});
test('preflight requires paused binding before accessing providers',async()=>{
  const db={transaction:async(fn)=>fn({query:async(sql)=>{
    if(sql.includes('pg_roles'))return {rows:[{runtime_name:'lkz_vnext_oca_email_runtime',session_name:'lkz_vnext_oca_email_runtime',memberships:0}]};
    if(sql.includes('row_security_active'))return {rows:[{count:3,enforced:true}]};
    return {rows:[{mailbox:config.mailbox,label_id:config.labelId,enabled:true}]};
  }})};
  let calls=0;
  await assert.rejects(preflightPausedWorker({db,apiKey:config.apiKey,model:config.model,tokenProvider:{getToken:async()=>{calls++;return 'fixture-access';}}}),/paused_binding_required/);
  assert.equal(calls,0);
});
