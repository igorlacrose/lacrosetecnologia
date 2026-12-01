import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createGmailTokenProvider,GmailOAuthError} from '../oca-gmail-oauth.mjs';
import {runOcaEmailService} from '../oca-email-service.mjs';
const scope='https://www.googleapis.com/auth/gmail.readonly';
const config={clientId:'fixture-client',clientSecret:'fixture-secret',refreshToken:'fixture-refresh'};
const token={access_token:'fixture-access',token_type:'Bearer',expires_in:3600,scope};

test('OAuth refresh uses pinned endpoint, caches in memory and coalesces concurrent calls',async()=>{
  let calls=0,clock=0;
  const provider=createGmailTokenProvider({...config,now:()=>clock,request:async(url,options)=>{
    assert.equal(url,'https://oauth2.googleapis.com/token');
    assert.equal(options.redirect,'error');
    assert.equal(options.method,'POST');
    assert.equal(options.body.get('grant_type'),'refresh_token');
    assert.equal(options.body.get('refresh_token'),config.refreshToken);
    calls++;return Response.json(token);
  }});
  assert.deepEqual(await Promise.all([provider.getToken(),provider.getToken()]),['fixture-access','fixture-access']);
  assert.equal(calls,1);
  clock=3541000;await provider.getToken();assert.equal(calls,2);
  provider.invalidate();await provider.getToken();assert.equal(calls,3);
});
test('OAuth fails closed for revoked, broader or absent scopes, and rotation',async()=>{
  for(const [body,status,code] of [
    [{error:'invalid_grant',error_description:'sensitive fixture'},400,'invalid_grant'],
    [{...token,scope:scope+' https://mail.google.com/'},200,'oauth_scope_mismatch'],
    [{...token,scope:undefined},200,'oauth_scope_mismatch'],
    [{...token,refresh_token:'rotated-fixture'},200,'oauth_rotation_requires_reprovision']
  ]){
    let calls=0;
    const provider=createGmailTokenProvider({...config,request:async()=>{calls++;return Response.json(body,{status});}});
    for(let i=0;i<2;i++)await assert.rejects(provider.getToken(),e=>e instanceof GmailOAuthError&&e.code===code&&e.permanent===true&&!e.message.includes('sensitive'));
    assert.equal(calls,1);
  }
});
test('OAuth transient errors are retryable and never disclose provider body',async()=>{
  let calls=0;
  const provider=createGmailTokenProvider({...config,request:async()=>++calls===1?Response.json({error:'fixture-private'}, {status:503}):Response.json(token)});
  await assert.rejects(provider.getToken(),e=>!e.permanent&&!e.message.includes('fixture-private'));
  assert.equal(await provider.getToken(),'fixture-access');
});
test('service pauses without refreshing, runs sequentially and exits on signal',async()=>{
  const controller=new AbortController();let calls=0,refreshes=0;const delays=[],reports=[];
  const result=await runOcaEmailService({signal:controller.signal,tokenProvider:{getToken:async()=>{refreshes++;return 'fixture';},invalidate(){}},cycle:async({getGmailToken})=>{
    calls++;if(calls===1)return {status:'paused'};
    await getGmailToken();return {status:'awaiting_review'};
  },wait:async(ms)=>{delays.push(ms);if(delays.length===2)controller.abort();},report:e=>reports.push(e)});
  assert.equal(result,'stopped');assert.equal(refreshes,1);assert.deepEqual(delays,[300000,60000]);
  assert.deepEqual(reports.map(r=>r.status),['paused','awaiting_review']);
});
test('service backs off, redacts errors and halts on permanent OAuth failure',async()=>{
  const controller=new AbortController();const delays=[],reports=[];let calls=0;
  const result=await runOcaEmailService({signal:controller.signal,tokenProvider:{getToken:async()=>{},invalidate(){}},cycle:async()=>{
    if(++calls<=2)throw new Error('fixture-private');throw new GmailOAuthError('invalid_grant',true);
  },wait:async(ms)=>delays.push(ms),report:e=>reports.push(e)});
  assert.equal(result,'blocked');assert.deepEqual(delays,[120000,240000]);
  assert.equal(reports.at(-1).reason,'invalid_grant');assert.ok(!JSON.stringify(reports).includes('fixture-private'));
});
test('service invalidates Gmail tokens and stops after three consecutive auth losses',async()=>{
  let invalidations=0;const reports=[];
  const result=await runOcaEmailService({signal:new AbortController().signal,tokenProvider:{getToken:async()=>{},invalidate(){invalidations++;}},
    cycle:async()=>({status:'queued',authLost:true}),wait:async()=>{},report:e=>reports.push(e)});
  assert.equal(result,'blocked');assert.equal(invalidations,3);assert.equal(reports.at(-1).reason,'gmail_authorization');
});
