import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const ler=p=>readFileSync(p,'utf8');
const js=ler('ctpanel/central.js'),calc=ler('ctpanel/calculos.js'),html=ler('ctpanel/index.html'),fin=ler('ctpanel/financeiro.js');
const sql=ler('supabase/migrations/20261229230000_lkz_adm_central_comando.sql');

test('central: sem HTML por texto, sem segredo e só preferências no navegador',()=>{
  assert.doesNotMatch(js+calc,/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/);
  assert.doesNotMatch(js+calc+html,/sb_secret_|service_role|\$aact_/);
  assert.match(js,/persistSession:false/);
  assert.deepEqual([...new Set(js.match(/localStorage\.setItem\('[^']+'/g))].filter(x=>!/lkz-adm-(tema|ocultar-valores)/.test(x)),[]);
});
test('central: CSP sem script inline e página fora dos buscadores',()=>{
  assert.match(html,/Content-Security-Policy/);
  assert.match(html,/noindex/);
  assert.doesNotMatch(html.match(/script-src[^;]*/)[0],/unsafe/);
  assert.doesNotMatch(html,/<script(?![^>]*\bsrc=)/);
});
test('financeiro: cada dono só enxerga o próprio, com MFA, sem exclusão definitiva',()=>{
  assert.ok(sql.includes('alter table public.financeiro_lancamentos enable row level security'));
  assert.ok(sql.includes('revoke all on public.financeiro_lancamentos from public, anon, authenticated'));
  assert.equal((sql.match(/dono = \(select auth\.uid\(\)\) and \(select lkz_adm_private\.is_operator\(\)\)/g)||[]).length,2);
  assert.doesNotMatch(sql,/to anon|security definer|grant delete|grant all/i);
  assert.doesNotMatch(fin,/innerHTML|insertAdjacentHTML|eval\(|localStorage|\.delete\(/);
});
test('financeiro: meses curtos, resumo, valores e lançamentos do app',()=>{
  const ctx={window:{}};vm.createContext(ctx);vm.runInContext(fin,ctx);
  const F=ctx.window.LKZFinanceiro;
  assert.equal(F.somarMeses('2027-01-31',1),'2027-02-28');
  assert.equal(F.somarMeses('2026-12-15',1),'2027-01-15');
  assert.equal(F.centavos('1.250,90'),125090);
  assert.equal(F.centavos('9.90'),990);
  for(const ruim of ['','0','-5','abc','1,234'])assert.throws(()=>F.centavos(ruim),ruim);
  const x=(tipo,c,v,p)=>({tipo,centavos:c,vencimento:v,pago_em:p,escopo:'empresa',categoria:'Marketing'});
  const r=F.resumo([x('entrada',1000,'2026-12-01','2026-12-02'),x('saida',300,'2026-12-05','2026-12-05'),x('saida',200,'2026-11-10',null),x('entrada',500,'2027-02-01',null)],'2026-12','2026-12-29');
  assert.deepEqual([r.realizado,r.pagar,r.receber,r.previsto,r.vencidos.length],[700,200,0,500,1]);
  assert.equal(F.despesasDre([x('saida',300,'2026-12-05','2026-12-05')])[0].categoria,'marketing');
  const app=F.doApp([{id:'a',date:'2026-01-01',type:'income',cents:100,description:'x',category:'y'},{id:'b',date:'2099-01-01',type:'expense',cents:5,description:'z',category:''},{id:'c',date:'2026-01-01',type:'income',cents:-1}],'2026-12-29');
  assert.deepEqual(app.map(x=>[x.escopo,x.tipo,x.pago_em,x.fonte]),[['pessoal','entrada','2026-01-01','do seu app'],['pessoal','saida',null,'do seu app']]);
  assert.equal(F.despesasDre(app).length,0);
  const as=F.doAsaas([{nome:'Ana',pagamentos:[{vencimento:'2026-12-29',pago_em:'2026-12-29',valor:9.9,situacao:'pago'},{vencimento:'2027-01-29',pago_em:null,valor:9.9,situacao:'pendente'},{vencimento:'2026-12-01',valor:9.9,situacao:'outro'}]},{pagamentos:undefined}]);
  assert.deepEqual(as.map(x=>[x.escopo,x.tipo,x.centavos,x.pago_em]),[['empresa','entrada',990,'2026-12-29'],['empresa','entrada',990,null]]);
  assert.equal(F.despesasDre(as).length,0);
});
test('cadastro: grava só pelas funções auditadas, nunca direto na tabela',()=>{
  assert.doesNotMatch(js,/from\('contacts'\)\.(insert|update|upsert|delete)/);
  assert.match(js,/lkz_adm_create_client_with_draft/);
  assert.match(js,/lkz_adm_edit_client_with_draft/);
});
test('cálculos: dado que não existe fica vazio, nunca zero inventado',()=>{
  const ctx={window:{}};vm.createContext(ctx);vm.runInContext(calc,ctx);
  const C=ctx.window.LKZCalculos;
  assert.equal(C.receitaDoMes(null,'2026-12'),null);
});
test('sem internet: a tela só grava, a fila é cifrada e o cache não guarda o painel',()=>{
  const sw=ler('ctpanel/sw.js'),fila=ler('ctpanel/fila.js'),off=ler('ctpanel/offline.js'),pagina=ler('ctpanel/offline.html');
  assert.doesNotMatch(off+pagina,/supabase|\.rpc\(|innerHTML|\.listar\(/);
  assert.doesNotMatch(fila+off+sw,/localStorage|innerHTML|eval\(/);
  assert.match(fila,/generateKey\(\{name:'AES-GCM',length:256\},false/);
  assert.match(pagina,/noindex,nofollow/);
  const lista=sw.match(/const ARQUIVOS=\[([^\]]*)\]/)[1];
  assert.doesNotMatch(lista,/index\.html|central\.js|financeiro|bancos/);
  assert.match(js,/rpc\('lkz_adm_create_client',\{p_id:item\.id/);
});
