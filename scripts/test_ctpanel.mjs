import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const ler=p=>readFileSync(p,'utf8');
const js=ler('ctpanel/central.js'),calc=ler('ctpanel/calculos.js'),html=ler('ctpanel/index.html');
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
test('tabelas novas: RLS com operador MFA e nada para visitante',()=>{
  for(const t of ['central_despesas','central_fichas']){
    assert.ok(sql.includes(`alter table public.${t} enable row level security`));
    assert.ok(sql.includes(`revoke all on public.${t} from public, anon, authenticated`));
  }
  assert.equal((sql.match(/lkz_adm_private\.is_operator\(\)/g)||[]).length>=4,true);
  assert.doesNotMatch(sql,/to anon|security definer/i);
});
test('cálculos: dado que não existe fica vazio, nunca zero inventado',()=>{
  const ctx={window:{}};vm.createContext(ctx);vm.runInContext(calc,ctx);
  const C=ctx.window.LKZCalculos;
  assert.equal(C.receitaDoMes(null,'2026-12'),null);
});
