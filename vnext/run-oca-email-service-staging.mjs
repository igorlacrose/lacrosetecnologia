import {openStagingDatabase} from './staging-db.mjs';
import {assertOcaEmailWorker,runOcaEmailCycle} from './oca-email-worker.mjs';
import {createGmailTokenProvider} from './oca-gmail-oauth.mjs';
import {runOcaEmailService} from './oca-email-service.mjs';

try{
  if(process.env.OCA_EMAIL_STAGING_ONLY!=='yes'||process.env.OCA_EMAIL_CONTINUOUS!=='yes')throw new Error('staging_only');
  const target=new URL(process.env.VNEXT_OCA_EMAIL_DATABASE_URL);
  if(target.username!=='lkz_vnext_oca_email_runtime')throw new Error('worker_identity_required');
  if(!process.env.OPENAI_API_KEY||!/^[a-zA-Z0-9_.:-]{1,100}$/.test(process.env.OCA_OPENAI_MODEL??''))throw new Error('missing_credentials');
  const intervalMs=Number(process.env.OCA_EMAIL_POLL_MS??'60000');
  if(!Number.isInteger(intervalMs)||intervalMs<30000||intervalMs>900000)throw new Error('invalid_interval');
  const tokens=createGmailTokenProvider({
    clientId:process.env.OCA_GOOGLE_CLIENT_ID,clientSecret:process.env.OCA_GOOGLE_CLIENT_SECRET,
    refreshToken:process.env.OCA_GOOGLE_REFRESH_TOKEN
  });
  const controller=new AbortController();
  for(const event of ['SIGINT','SIGTERM'])process.once(event,()=>controller.abort());
  const db=openStagingDatabase(target.toString());
  try{
    await assertOcaEmailWorker(db);
    const result=await runOcaEmailService({
      cycle:({getGmailToken})=>runOcaEmailCycle({db,getGmailToken,apiKey:process.env.OPENAI_API_KEY,model:process.env.OCA_OPENAI_MODEL}),
      tokenProvider:tokens,signal:controller.signal,intervalMs,
      report:event=>console.log(JSON.stringify({component:'oca-email-staging',...event}))
    });
    if(result==='blocked')process.exitCode=78;
  }finally{await db.close();}
}catch{console.error('OCA email service blocked; inspect staging configuration securely.');process.exitCode=78;}
