import {setTimeout as sleep} from 'node:timers/promises';
import {GmailOAuthError} from './oca-gmail-oauth.mjs';
const SAFE_RESULTS=new Set(['paused','idle_or_limited','awaiting_review','ignored','manual_review','queued','failed','lease_lost']);
const SAFE_OAUTH_CODES=new Set(['oauth_configuration','oauth_invalid_response','oauth_response_too_large','oauth_unavailable','oauth_provider_error','oauth_invalid_token','oauth_scope_mismatch','oauth_rotation_requires_reprovision','invalid_grant','invalid_client','unauthorized_client','invalid_scope','admin_policy_enforced']);
export async function runOcaEmailService({cycle,tokenProvider,signal,intervalMs=60000,wait=sleep,report=()=>{}}){
  if(typeof cycle!=='function'||typeof tokenProvider?.getToken!=='function'||typeof tokenProvider?.invalidate!=='function'||!signal||!Number.isInteger(intervalMs)||intervalMs<30000||intervalMs>900000)throw new Error('invalid_service_configuration');
  let failures=0,authFailures=0;
  while(!signal.aborted){
    let delay=intervalMs;
    try{
      const result=await cycle({getGmailToken:()=>tokenProvider.getToken()});
      if(!SAFE_RESULTS.has(result?.status))throw new Error('invalid_cycle_result');
      report({status:result.status,truncated:result.truncated===true});
      if(result.authLost===true){
        tokenProvider.invalidate();
        authFailures++;
        if(authFailures>=3){report({status:'blocked',reason:'gmail_authorization'});return 'blocked';}
        delay=Math.max(intervalMs,120000);
      }else authFailures=0;
      failures=0;
      if(result.status==='paused'||result.status==='idle_or_limited'||result.truncated)delay=Math.max(delay,300000);
    }catch(error){
      if(error instanceof GmailOAuthError&&error.permanent){
        report({status:'blocked',reason:SAFE_OAUTH_CODES.has(error.code)?error.code:'oauth_blocked'});
        return 'blocked';
      }
      if(error?.message==='gmail_unauthorized'){
        tokenProvider.invalidate();authFailures++;
        if(authFailures>=3){report({status:'blocked',reason:'gmail_authorization'});return 'blocked';}
      }
      // Never log error bodies, credentials, stack traces, or message contents.
      failures++;
      report({status:'cycle_failed',reason:error instanceof GmailOAuthError?'oauth_transient':'cycle_error'});
      delay=Math.min(900000,Math.max(intervalMs,30000)*2**Math.min(failures,5));
    }
    if(signal.aborted)break;
    try{await wait(delay,undefined,{signal});}
    catch(error){if(signal.aborted)break;throw error;}
  }
  return 'stopped';
}
