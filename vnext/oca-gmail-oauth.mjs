const TOKEN_URL='https://oauth2.googleapis.com/token';
const SCOPE='https://www.googleapis.com/auth/gmail.readonly';
const boundedSecret=value=>typeof value==='string'&&value.length>=1&&value.length<=4096&&!/[\u0000-\u0020\u007f]/.test(value);
export class GmailOAuthError extends Error {
  constructor(code,permanent=false){super(code);this.code=code;this.permanent=permanent;}
}
async function readBoundedJson(response){
  if(!response.body)throw new GmailOAuthError('oauth_invalid_response');
  const reader=response.body.getReader();
  let size=0;const chunks=[];
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>16384){await reader.cancel();throw new GmailOAuthError('oauth_response_too_large',true);}
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
  }catch(error){
    if(error instanceof GmailOAuthError)throw error;
    throw new GmailOAuthError('oauth_invalid_response');
  }finally{reader.releaseLock();}
}

// All persistent credentials are supplied by the service secret manager.
// Only short-lived access tokens are cached in process memory.
export function createGmailTokenProvider({clientId,clientSecret,refreshToken,request=fetch,now=Date.now}){
  if(![clientId,clientSecret,refreshToken].every(boundedSecret))throw new GmailOAuthError('oauth_configuration',true);
  let cached=null,inFlight=null,blocked=null;
  async function refresh(){
    const started=now();
    let response;
    try{
      response=await request(TOKEN_URL,{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
        headers:{'content-type':'application/x-www-form-urlencoded','accept':'application/json'},
        body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,refresh_token:refreshToken,grant_type:'refresh_token'})
      });
    }catch{throw new GmailOAuthError('oauth_unavailable');}
    const data=await readBoundedJson(response);
    if(!response.ok){
      const permanent=[400,401,403].includes(response.status)&&response.status!==429;
      const code=['invalid_grant','invalid_client','unauthorized_client','invalid_scope','admin_policy_enforced'].includes(data?.error)?data.error:'oauth_provider_error';
      throw new GmailOAuthError(code,permanent);
    }
    if(!data||!boundedSecret(data.access_token)||data.token_type!=='Bearer'||
      !Number.isInteger(data.expires_in)||data.expires_in<120||data.expires_in>86400){
      throw new GmailOAuthError('oauth_invalid_token',true);
    }
    // Fail closed when scope is absent or wider than the isolated pilot.
    if(typeof data.scope!=='string'||data.scope.trim()!==SCOPE)throw new GmailOAuthError('oauth_scope_mismatch',true);
    // Rotation requires a durable secret-manager write, not silently discarding a new token.
    if(data.refresh_token!==undefined&&data.refresh_token!==refreshToken)throw new GmailOAuthError('oauth_rotation_requires_reprovision',true);
    cached={token:data.access_token,expires:started+data.expires_in*1000};
    return cached.token;
  }
  return {
    async getToken(){
      if(blocked)throw blocked;
      if(cached&&cached.expires-now()>60000)return cached.token;
      if(!inFlight){
        inFlight=refresh().catch(error=>{
          cached=null;
          if(error instanceof GmailOAuthError&&error.permanent)blocked=error;
          throw error;
        }).finally(()=>{inFlight=null;});
      }
      return inFlight;
    },
    invalidate(){cached=null;}
  };
}
