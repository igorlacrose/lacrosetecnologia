// Ponto de entrada da Edge Function. Segredos somente em Supabase Secrets.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.117.3";
import { handle } from "./handler.js";

const env=(name:string)=>Deno.env.get(name);
let db:ReturnType<typeof createClient>|null=null;

Deno.serve((req:Request)=>handle(req,{
  env,
  rpc:(name:string,args:Record<string,unknown>)=>{
    db??=createClient(env("SUPABASE_URL")!,env("SUPABASE_SERVICE_ROLE_KEY")!,
      {auth:{persistSession:false,autoRefreshToken:false}});
    return db.rpc(name,args);
  },
  fetch,
  now:()=>Date.now()
}));
