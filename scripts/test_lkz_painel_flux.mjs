import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const js=readFileSync('admin/painel-flux.js','utf8');
const html=readFileSync('admin/index.html','utf8');

test('painel do FluX: somente leitura, sem segredo e sem HTML por texto',()=>{
  assert.doesNotMatch(js,/innerHTML|insertAdjacentHTML|eval\(/);
  assert.doesNotMatch(js,/sb_secret_|service_role|\$aact_|access_token:\s*'/);
  assert.equal((js.match(/method:'/g)||[]).length,1);
  assert.deepEqual(js.match(/localStorage\.\w+\([^,)]*/g),['localStorage.getItem(CHAVE_OCULTAR','localStorage.setItem(CHAVE_OCULTAR']);
});
test('CSP libera apenas a função de resumo do FluX',()=>{
  const connect=html.match(/connect-src ([^;]+);/)[1];
  assert.equal(connect.split(' ').filter(u=>u.includes('yfhzzqtojoldvjrztqxz')).join(),'https://yfhzzqtojoldvjrztqxz.supabase.co/functions/v1/painel-resumo');
});
