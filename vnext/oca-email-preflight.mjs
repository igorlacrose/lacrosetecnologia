import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openStagingDatabase} from './staging-db.mjs';
import {assertOcaEmailWorker} from './oca-email-worker.mjs';
import {createGmailTokenProvider} from './oca-gmail-oauth.mjs';

const gmail='https://gmail.googleapis.com/gmail/v1/users/me';
const openai='https://api.openai.com/v1/models/';
const labelPattern=/^Label_[A-Za-z0-9_-]{1,120}$/;
const modelPattern=/^[a-zA-Z0-9_.:-]{1,100}$/;
const emailPattern=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const requireValue=(ok,code)=>{if(!ok)throw new Error(code);};
async function getMetadata(request,url,token){
  requireValue(typeof token==='string'&&token.length>0&&token.length<=4096&&!/[\u0000-\u0020\u007f]/.test(token),'invalid_token');
  const response=await request(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(15000),headers:{authorization:'Bearer '+token,accept:'application/json'}});
  if(!response.ok||!response.body){await response.body?.cancel();throw new Error('metadata_unavailable');}
  const reader=response.body.getReader();const chunks=[];let size=0;
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>16384){await reader.cancel();throw new Error('metadata_too_large');}
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
  }finally{reader.releaseLock();}
}

// Never enumerate messages, send data to the model, write rows, or enable a worker.
export async function verifyPilotProviders({mailbox,labelId,model,apiKey,tokenProvider,request=fetch}){
  requireValue(typeof mailbox==='string'&&emailPattern.test(mailbox)&&typeof labelId==='string'&&labelPattern.test(labelId)&&typeof model==='string'&&modelPattern.test(model),'invalid_binding');
  const access=await tokenProvider.getToken();
  const profile=await getMetadata(request,gmail+'/profile',access);
  requireValue(typeof profile.emailAddress==='string'&&profile.emailAddress.toLowerCase()===mailbox.toLowerCase(),'mailbox_mismatch');
  const label=await getMetadata(request,gmail+'/labels/'+encodeURIComponent(labelId),access);
  requireValue(label?.id===labelId&&label.type==='user','label_mismatch');
  const metadata=await getMetadata(request,openai+encodeURIComponent(model),apiKey);
  requireValue(metadata?.object==='model'&&metadata.id===model,'model_mismatch');
  return {gmailOAuth:'verified',mailboxBinding:'verified',labelBinding:'verified',modelMetadata:'verified',messageReads:0,inferenceCalls:0};
}

export async function preflightPausedWorker({db,apiKey,model,tokenProvider,request=fetch}){
  await assertOcaEmailWorker(db);
  const {rows}=await db.transaction(tx=>tx.query('select mailbox,label_id,enabled from lkz_vnext.oca_email_worker_settings'));
  requireValue(rows.length===1&&rows[0].enabled===false,'paused_binding_required');
  const result=await verifyPilotProviders({mailbox:rows[0].mailbox,labelId:rows[0].label_id,apiKey,model,tokenProvider,request});
  // No real extraction or activation is authorized by this result.
  return {workerRole:'verified',pausedBinding:'verified',...result,canActivate:false};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{
    requireValue(process.env.OCA_EMAIL_STAGING_ONLY==='yes'&&process.env.OCA_EMAIL_CONTINUOUS!=='yes','preflight_only');
    const target=new URL(process.env.VNEXT_OCA_EMAIL_DATABASE_URL);
    requireValue(target.username==='lkz_vnext_oca_email_runtime','worker_identity_required');
    const tokens=createGmailTokenProvider({clientId:process.env.OCA_GOOGLE_CLIENT_ID,clientSecret:process.env.OCA_GOOGLE_CLIENT_SECRET,refreshToken:process.env.OCA_GOOGLE_REFRESH_TOKEN});
    const db=openStagingDatabase(target.toString());
    try{
      const result=await preflightPausedWorker({db,apiKey:process.env.OPENAI_API_KEY,model:process.env.OCA_OPENAI_MODEL,tokenProvider:tokens});
      console.log(JSON.stringify(result));
    }finally{await db.close();}
  }catch{
    console.error('OCA preflight blocked. Verify paused staging binding, role, secret configuration and provider permissions privately.');
    process.exitCode=1;
  }
}
