import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareEmail, approvedEnvelope } from '../oca-email-staging.mjs';

const fixture = {
  id:'message1',threadId:'thread1',labelIds:['Label_123'],
  payload:{mimeType:'text/plain',filename:'',body:{data:Buffer.from('Solicito cadastro de Cliente Teste, cliente@example.test').toString('base64url')}}
};
const candidate = {kind:'cadastro',name:'Cliente Teste',email:'cliente@example.test'};
function config({message=fixture,answer=candidate,profile='pilot@example.test',status='completed'}={}) {
  let calls=0;
  const request=async (url,options)=>{
    calls++;
    if (url.endsWith('/profile')) return Response.json({emailAddress:profile});
    if (url.includes('/messages/')) return Response.json(message);
    assert.equal(url,'https://api.openai.com/v1/responses');
    const body=JSON.parse(options.body);
    assert.equal(body.store,false);
    assert.equal(body.tools,undefined);
    return Response.json({status,output:[{type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text:JSON.stringify(answer)}]}]});
  };
  return {messageId:'message1',mailbox:'pilot@example.test',labelId:'Label_123',gmailToken:'synthetic',apiKey:'synthetic',model:'test-model',request,calls:()=>calls};
}
test('extracts candidate; stable identifiers; never infers consent',async()=>{
  const a=await prepareEmail(config()), b=await prepareEmail(config());
  assert.equal(a.status,'awaiting_review');
  assert.deepEqual(a,b);
  assert.equal(a.proposal.consent,false);
  assert.throws(()=>approvedEnvelope(a.proposal,''));
  assert.equal(approvedEnvelope(a.proposal,'review_0001').consent,true);
});
test('blocks wrong mailbox before reading email',async()=>{
  const c=config({profile:'wrong@example.test'});
  await assert.rejects(prepareEmail(c),/mailbox_mismatch/);
  assert.equal(c.calls(),1);
});
test('blocks unapproved label before sending to model',async()=>{
  const c=config({message:{...fixture,labelIds:['INBOX']}});
  await assert.rejects(prepareEmail(c),/message_not_allowed/);
  assert.equal(c.calls(),2);
});
test('blocks attachments and HTML before sending to model',async()=>{
  const c=config({message:{...fixture,payload:{...fixture.payload,mimeType:'text/html'}}});
  await assert.rejects(prepareEmail(c),/unsupported_mime/);
  assert.equal(c.calls(),2);
});
test('rejects invented identities and incomplete responses',async()=>{
  assert.equal((await prepareEmail(config({answer:{...candidate,email:'invented@example.test'}}))).status,'manual_review_required');
  await assert.rejects(prepareEmail(config({status:'incomplete'})),/incomplete_extraction/);
});
test('ignores other email classifications',async()=>{
  assert.equal((await prepareEmail(config({answer:{kind:'outro',name:null,email:null}}))).status,'not_registration');
});
