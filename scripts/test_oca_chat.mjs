import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {handle,safeResult,parseBody,config,SYSTEM} from '../supabase/functions/oca-chat/handler.js';

const ORIGIN='https://lacrosetecnologia.com.br';
const NOW=Date.parse('2026-12-31T20:00:00Z');
const ENV={OCA_AI_ENABLED:'true',OPENAI_API_KEY:'test-key',OCA_RATE_SECRET:'r'.repeat(40),
  TURNSTILE_SECRET_KEY:'t'.repeat(30),OCA_AI_MONTHLY_BUDGET_MICRO_USD:'5000000'};
const BODY={sessionId:'s'.repeat(24),message:'Tenho uma loja e perco pedidos no WhatsApp',
  history:[],turnstileToken:'k'.repeat(40)};
const GOOD={reply:'Como vocês anotam os pedidos hoje?',
  fields:{problem:'Perda de pedidos',segment:'Comércio',current:'',urgency:'',location:''},done:false};

function world({env=ENV,rate=true,reserve=true,challenge={},model=GOOD,modelStatus=200}={}){
  const calls=[];
  return {calls,deps:{
    env:n=>env[n],now:()=>NOW,
    rpc:async(name,args)=>{calls.push(name);
      return {data:name==='check_agent_rate_limit'?rate:reserve,error:null};},
    fetch:async(url,opts)=>{
      if(url.includes('siteverify')){calls.push('siteverify');
        return Response.json({success:true,action:'oca_interpret',hostname:'lacrosetecnologia.com.br',
          challenge_ts:new Date(NOW-1000).toISOString(),...challenge});}
      calls.push('openai');calls.sent=JSON.parse(opts.body);
      return Response.json({status:'completed',output:[{content:[
        {type:'output_text',text:JSON.stringify(model)}]}]},{status:modelStatus});
    }
  }};
}
const request=(body=BODY,origin=ORIGIN)=>new Request('https://x.test/oca-chat',{
  method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
const run=async(w,body,origin)=>{const r=await handle(request(body,origin),w.deps);
  return {status:r.status,data:await r.json()};};

test('responde e reserva saldo antes da chamada paga',async()=>{
  const w=world(),r=await run(w);
  assert.equal(r.status,200);
  assert.equal(r.data.reply,GOOD.reply);
  assert.deepEqual(r.data.fields,{problem:'Perda de pedidos',segment:'Comércio'});
  assert.ok(w.calls.indexOf('oca_ai_reserve_monthly')<w.calls.indexOf('openai'));
  assert.ok(w.calls.indexOf('siteverify')<w.calls.indexOf('oca_ai_reserve_monthly'));
  assert.equal(w.calls.sent.store,false);
  assert.equal(w.calls.sent.max_output_tokens,400);
});

test('sem configuração, origem, limite, desafio ou saldo não há cobrança',async()=>{
  const cases=[
    [world({env:{...ENV,OCA_AI_ENABLED:''}}),503],
    [world({env:{...ENV,OCA_AI_MONTHLY_BUDGET_MICRO_USD:'5000001'}}),503],
    [world({rate:false}),429],
    [world({challenge:{success:false}}),403],
    [world({challenge:{hostname:'exemplo.com'}}),403],
    [world({reserve:false}),503]
  ];
  for(const [w,status] of cases){
    assert.equal((await run(w)).status,status);
    assert.ok(!w.calls.includes('openai'));
  }
  const other=world();
  assert.equal((await run(other,BODY,'https://atacante.example')).status,403);
  assert.equal(other.calls.length,0);
});

test('dados pessoais não saem para a IA',async()=>{
  for(const message of ['meu fone é 73 99999-0000','joao@exemplo.com','minha senha é abc123']){
    const w=world();
    assert.equal((await run(w,{...BODY,message})).status,422);
    assert.equal(w.calls.length,0);
  }
  const parsed=parseBody({...BODY,history:[{role:'user',text:'ligue 73 99999-0000'},{role:'system',text:'oi'}]});
  assert.deepEqual(parsed.history,[{role:'agent',text:'oi'}]);
  assert.equal(parseBody({...BODY,history:Array(9).fill({role:'user',text:'a'})}),null);
});

test('resposta com preço, prazo, link, contato ou promessa é bloqueada',async()=>{
  for(const reply of ['Fica em R$ 500.','Custa 2 mil.','Entregamos em 10 dias.','Veja www.site.com',
    'Ligue 73 99999-0000.','Garantimos o resultado.','É grátis.']){
    assert.equal(safeResult({...GOOD,reply}),null,reply);
    assert.equal((await run(world({model:{...GOOD,reply}}))).status,503,reply);
  }
  assert.equal((await run(world({modelStatus:500}))).status,503);
});

test('segredos ficam no servidor e o site só ativa com sitekey',()=>{
  const app=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
  const entry=fs.readFileSync(new URL('../supabase/functions/oca-chat/index.ts',import.meta.url),'utf8');
  assert.doesNotMatch(app,/OPENAI_API_KEY|SERVICE_ROLE|TURNSTILE_SECRET|api\.openai\.com/);
  assert.doesNotMatch(entry,/sk-[A-Za-z0-9]/);
  assert.match(app,/!!OCA_TURNSTILE\?\.available\(\)/);
  assert.match(app,/!OCA_SENSITIVE\.test\(text\)/);
  assert.match(SYSTEM,/Nunca informe preço/);
  assert.equal(config(()=>undefined),null);
});
