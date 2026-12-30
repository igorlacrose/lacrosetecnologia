import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const fonte=readFileSync('supabase/functions/bancos-resumo/handler.js','utf8');
const {criarHandler,dataLocal,interno,nomeBanco}=await import('data:text/javascript,'+encodeURIComponent(fonte));
const ITEM='11111111-1111-4111-8111-111111111111',CONTA='22222222-2222-4222-8222-222222222222';
const env={BANCOS_DONO:'dono',PLUGGY_CLIENT_ID:'id-teste',PLUGGY_CLIENT_SECRET:'segredo-teste',PLUGGY_ITEM_IDS:ITEM+', lixo'};
const dono={id:'dono',aal:'aal2',operador:true};
const pedir=(extra={})=>new Request('https://x/bancos-resumo',{method:'POST',headers:{origin:'https://lacrosetecnologia.com.br',authorization:'Bearer t',...extra}});
function pluggy(chamadas){
  return async(url,op)=>{
    const u=new URL(url);chamadas.push([op.method,u.pathname+u.search]);
    const ok=b=>new Response(JSON.stringify(b));
    if(u.pathname==='/auth')return ok({apiKey:'chave-temporaria'});
    if(u.pathname==='/items/'+ITEM)return ok({connector:{name:'MeuPluggy'},status:'UPDATED',lastUpdatedAt:'2026-12-29T23:00:00Z'});
    if(u.pathname==='/accounts')return ok({results:[{id:CONTA,type:'CREDIT',name:'Banco Teste',number:'xxxx1234',balance:100.5,creditData:{creditLimit:500,availableCreditLimit:399.5}}]});
    if(u.pathname==='/bills')return ok({results:[{dueDate:'2026-11-10T00:00:00Z',totalAmount:1},{dueDate:'2026-12-10T00:00:00Z',totalAmount:80,minimumPaymentAmount:12}]});
    if(!u.searchParams.has('after'))return ok({results:[{id:'t1',date:'2026-12-29T02:00:00Z',description:'Compra',amount:9.18,type:'DEBIT',status:'PENDING',category:'Taxi'}],next:'?accountId='+CONTA+'&after=abc'});
    return ok({results:[{id:'t2',date:'2026-12-10T00:00:00Z',description:'Pagamento recebido',amount:-80,type:'CREDIT',categoryId:'05100000'}],next:null});
  };
}
const rodar=async(quem,e=env,req=pedir())=>{
  const chamadas=[],h=criarHandler({env:e,fetch:pluggy(chamadas),autenticar:async()=>quem,agora:()=>new Date('2026-12-29T23:00:00Z')});
  const r=await h(req),t=await r.text();
  return{status:r.status,corpo:t?JSON.parse(t):null,texto:t,chamadas,cab:r.headers};
};

test('bancos: só o dono com MFA; recusa não chega à Pluggy',async()=>{
  for(const quem of [null,{...dono,aal:'aal1'},{...dono,id:'outro'},{...dono,operador:false}]){
    const r=await rodar(quem);assert.equal(r.status,quem?403:401);assert.equal(r.chamadas.length,0);
  }
  assert.equal((await rodar(dono,{...env,BANCOS_DONO:''})).status,403);
  assert.equal((await rodar(dono,env,pedir({origin:'https://atacante.exemplo'}))).status,403);
  assert.equal((await rodar(dono,env,pedir({authorization:''}))).status,401);
  assert.equal((await rodar(dono,{...env,PLUGGY_CLIENT_SECRET:''})).corpo.estado,'sem_configuracao');
});
test('bancos: só leitura, sem segredo na resposta, paginação e totais',async()=>{
  const r=await rodar(dono);
  assert.equal(r.corpo.estado,'ok');
  assert.deepEqual(r.chamadas.filter(c=>c[0]!=='GET').map(c=>c.join(' ')),['POST /auth']);
  assert.doesNotMatch(r.texto,/segredo-teste|id-teste|chave-temporaria|xxxx1234/);
  assert.equal(r.cab.get('cache-control'),'no-store');
  assert.equal(r.corpo.conexoes[0].banco,'Banco Teste');
  assert.equal(r.corpo.desde,'2026-01-01');
  assert.deepEqual(r.corpo.contas[0].fatura,{vencimento:'2026-12-10',total:8000,minimo:1200});
  assert.deepEqual(r.corpo.lancamentos.map(x=>[x.data,x.centavos,x.tipo,x.interno]),[['2026-12-28',918,'saida',false],['2026-12-10',8000,'entrada',true]]);
  const ctx={window:{}};vm.createContext(ctx);vm.runInContext(readFileSync('ctpanel/bancos.js','utf8'),ctx);
  const t=ctx.window.LKZBancos.totais(r.corpo,'2026-12');
  assert.deepEqual([t.saldo,t.usado,t.livre,t.entrou,t.saiu],[0,10050,39950,0,918]);
  const semLimite={...r.corpo,contas:[...r.corpo.contas,{tipo:'cartao',saldo:100,disponivel:null}]};
  assert.equal(ctx.window.LKZBancos.totais(semLimite,'2026-12').livre,null);
});
test('bancos: datas e movimentos internos',()=>{
  assert.equal(dataLocal('2026-12-10T00:00:00.000Z'),'2026-12-10');
  assert.equal(dataLocal('2026-12-10T01:00:00Z'),'2026-12-09');
  assert.equal(dataLocal('x'),null);
  assert.equal(nomeBanco(['gold','Nu Pagamentos S.A.']),'Nubank');assert.equal(nomeBanco(['outro']),null);
  assert.ok(interno({categoryId:'04000000'}));assert.ok(interno({categoryId:'03010000',category:'Automatic investment'}));
  assert.ok(!interno({categoryId:'03060000',category:'Proceeds interests and dividends'}));assert.ok(!interno({categoryId:'05070000',category:'Transfer - PIX'}));
});
test('bancos: tela sem HTML por texto nem armazenamento no navegador',()=>{
  assert.doesNotMatch(readFileSync('ctpanel/bancos.js','utf8'),/innerHTML|insertAdjacentHTML|eval\(|localStorage|sessionStorage|PLUGGY|pluggy\.ai/);
});
test('bancos: pagamento de fatura não conta de novo como gasto',()=>{
  const ctx={window:{}};vm.createContext(ctx);vm.runInContext(readFileSync('ctpanel/bancos.js','utf8'),ctx);
  const l=(id,cartao,tipo,data,centavos,descricao='x',categoria='Services',interno=false)=>({id,cartao,tipo,data,centavos,descricao,categoria,interno});
  const dados={contas:[],lancamentos:[
    l('compra',true,'saida','2026-12-02',5000),
    l('paga',false,'saida','2026-12-31',5000,'PAGAMENTO PIX'),           // fatura paga pela conta
    l('credito',true,'entrada','2027-01-02',5000,'Pagamento Fatura','Transfers'), // cai no mês seguinte
    l('mercado',false,'saida','2026-12-10',700,'PAGAMENTO PIX'),         // sem par: continua gasto
    l('compra2',false,'saida','2026-12-12',900),
    l('estorno',true,'entrada','2026-12-12',900,'Estorno de compra','Shopping'), // estorno não é pagamento
    l('outra',false,'saida','2026-12-20',5000,'PAGAMENTO PIX'),          // um crédito só quita uma saída
  ]};
  const t=ctx.window.LKZBancos.totais(dados,'2026-12');
  assert.equal(t.saiu,5000+700+900+5000-900);
  assert.equal(t.doMes.find(x=>x.id==='paga').interno,true);
  assert.equal(ctx.window.LKZBancos.totais(dados,['2026-12','2027-01']).saiu,10700);
});
