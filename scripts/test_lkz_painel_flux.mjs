import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const js=readFileSync('admin/painel-flux.js','utf8');
const comando=readFileSync('admin/comando.js','utf8');
const html=readFileSync('admin/index.html','utf8');

test('painel do FluX: somente leitura, sem segredo e sem HTML por texto',()=>{
  assert.doesNotMatch(js,/innerHTML|insertAdjacentHTML|eval\(|localStorage/);
  assert.doesNotMatch(js,/sb_secret_|service_role|\$aact_|access_token:\s*'/);
  assert.equal((js.match(/method:'/g)||[]).length,1);
});
test('centro de comando: sem rede própria, sem HTML por texto e só guarda a preferência de ocultar',()=>{
  assert.doesNotMatch(comando,/innerHTML|insertAdjacentHTML|eval\(|fetch\(|XMLHttpRequest|\.from\(|\.rpc\(/);
  assert.deepEqual(comando.match(/localStorage\.\w+\([^,)]*/g),['localStorage.getItem(CHAVE_OCULTAR','localStorage.setItem(CHAVE_OCULTAR']);
});
test('busca do menu aceita parte da palavra e ignora acento',()=>{
  const ctx={window:{},document:{body:{},getElementById:()=>null,addEventListener(){}},localStorage:{getItem:()=>null,setItem(){}},
    MutationObserver:class{observe(){}},Intl};
  vm.createContext(ctx);vm.runInContext(comando,ctx);
  const itens=[{titulo:'LKZ FluX',grupo:'VISÃO GERAL',apelidos:'assinantes cobranca'},{titulo:'Configurações',grupo:'SEGURANÇA',apelidos:'senha mfa'}];
  const achar=q=>ctx.window.LKZComando.procurar(itens,q).map(i=>i.titulo).join();
  assert.equal(achar('cobr'),'LKZ FluX');
  assert.equal(achar('configuraco'),'Configurações');
  assert.equal(achar('seguranca sen'),'Configurações');
  assert.equal(achar('xyz'),'');
  assert.equal(achar(''),'');
});
test('DRE não inventa resultado, impostos nem despesas',()=>{
  const ctx={window:{},document:{body:{},getElementById:()=>null,addEventListener(){}},localStorage:{getItem:()=>null,setItem(){}},
    MutationObserver:class{observe(){}},Intl};
  vm.createContext(ctx);vm.runInContext(comando,ctx);
  const linhas=ctx.window.LKZComando.linhasDre({financeiro:{estado:'ok',recebido_bruto:100,recebido_liquido:90}});
  for(const nome of ['(-) Impostos','(-) Custos do serviço','(-) Despesas operacionais','Resultado operacional'])
    assert.equal(linhas.find(l=>l.celulas[0]===nome).celulas.slice(1).join(),'sem dados,sem dados');
  assert.ok(ctx.window.LKZComando.linhasDre(null).every(l=>l.celulas[1]==='sem dados'));
});
test('cadastro: sem HTML por texto, sem segredo, sem senha e sem guardar nada',()=>{
  const a=readFileSync('admin/acessos.js','utf8');
  assert.doesNotMatch(a,/innerHTML|insertAdjacentHTML|eval\(|localStorage|sessionStorage/);
  assert.doesNotMatch(a,/sb_secret_|service_role|\$aact_|type='password'|password:/);
  assert.equal((a.match(/fetcher\(URL_/g)||[]).length,1);
});
test('CSP libera apenas as duas funções do painel no FluX',()=>{
  const connect=html.match(/connect-src ([^;]+);/)[1];
  assert.equal(connect.split(' ').filter(u=>u.includes('yfhzzqtojoldvjrztqxz')).join(),'https://yfhzzqtojoldvjrztqxz.supabase.co/functions/v1/painel-resumo,https://yfhzzqtojoldvjrztqxz.supabase.co/functions/v1/painel-acesso');
});
