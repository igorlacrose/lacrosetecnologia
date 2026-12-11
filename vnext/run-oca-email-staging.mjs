import {openStagingDatabase} from './staging-db.mjs';
import {runOcaEmailCycle} from './oca-email-worker.mjs';
try{
  if(process.env.OCA_EMAIL_STAGING_ONLY!=='yes')throw new Error('staging_only');
  if(!process.env.OCA_GMAIL_ACCESS_TOKEN||!process.env.OPENAI_API_KEY||!process.env.OCA_OPENAI_MODEL)throw new Error('missing_credentials');
  const db=openStagingDatabase(process.env.VNEXT_OCA_EMAIL_DATABASE_URL);
  try{
    const result=await runOcaEmailCycle({db,gmailToken:process.env.OCA_GMAIL_ACCESS_TOKEN,apiKey:process.env.OPENAI_API_KEY,model:process.env.OCA_OPENAI_MODEL});
    console.log(JSON.stringify(result));
    if(result.status==='failed'||result.status==='lease_lost'||result.truncated)process.exitCode=2;
  }finally{await db.close();}
}catch{console.error('OCA worker blocked; check staging policy and configuration.');process.exitCode=1;}
