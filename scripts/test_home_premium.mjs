import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import vm from 'node:vm';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const source=readFileSync(new URL('../assets/home-premium.js',import.meta.url),'utf8');
const previous=execFileSync('git',['show','9bbd5950855b48690fd9974828d8279ee994b7ac:index.html'],{encoding:'utf8'});

test('the AI agent keeps its inputs, form and scripts while public trial links stay removed',()=>{
 const identifiers=text=>[...text.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]);
 const agent=text=>text.match(/<section[^>]*id="agente"[\s\S]*?<\/section>/)[0];
 for(const id of identifiers(agent(previous)))assert.ok(identifiers(html).includes(id),id);
 for(const script of [...previous.matchAll(/<script[^>]*src="([^"]+)"/g)].map(match=>match[1]).filter(src=>/oca-|app\.js|agent-studio/.test(src))){const file=script.split('?')[0];assert.ok(html.includes(`src="${file}"`)||html.includes(`src="${file}?`),script);}
 assert.doesNotMatch(html,/href="\/?demo\/|class="system-showcase"/);
 const form=text=>text.match(/<form[^>]*id="agentForm"[\s\S]*?<\/form>/)[0];
 assert.equal(form(html),form(previous));
 assert.ok(html.indexOf('id="metodo"')<html.indexOf('id="agente"'));
});

test('the unchanged structured data retains its exact CSP hash and safe links',()=>{
 const json=html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
 const hash=createHash('sha256').update(json).digest('base64');
 assert.ok(html.includes(`'sha256-${hash}'`));
 assert.doesNotMatch(html,/\son\w+\s*=|\sstyle\s*=/i);
 for(const link of html.matchAll(/<a\s[^>]*target="_blank"[^>]*>/g))assert.match(link[0],/rel="[^"\n]*\bnoopener\b/);
 for(const content of ['/projetos/cesmt/','/projetos/studio-liberty/','href="/igor/"','5573981097097'])assert.ok(html.includes(content));
 assert.doesNotMatch(source,/fetch\(|XMLHttpRequest|innerHTML|localStorage|sessionStorage|setInterval/);
});

test('portfolio cards open internal case studies instead of navigating directly to client websites',()=>{
 for(const slug of ['cesmt','studio-liberty']){
  const card=html.match(new RegExp(`<a class="case" href="/projetos/${slug}/"[^>]*>`));
  assert.ok(card,slug);
  assert.doesNotMatch(card[0],/target="_blank"/);
  const page=readFileSync(new URL(`../projetos/${slug}/index.html`,import.meta.url),'utf8');
  assert.ok(page.includes('href="/#projetos"'));
  assert.match(page,/connect-src 'none'/);
  assert.doesNotMatch(page,/<form|<iframe|href="[^"\n]*(?:\/admin\/|supabase\.co)|\son\w+\s*=/i);
  for(const image of page.matchAll(/<img[^>]+src="([^"]+)"/g))assert.ok(['/assets/logo-lt.svg','/assets/projects/cesmt.jpg','/assets/projects/studio-liberty.webp'].includes(image[1]));
 }
});

test('case studies include confirmed operational scope and retain secondary public-site links',()=>{
 const liberty=readFileSync(new URL('../projetos/studio-liberty/index.html',import.meta.url),'utf8');
 const cesmt=readFileSync(new URL('../projetos/cesmt/index.html',import.meta.url),'utf8');
 for(const text of ['Landing page para o Instagram','LibertyOS','EM USO / WINDOWS','https://studioliberty.com.br/card/'])assert.ok(liberty.includes(text),text);
 for(const text of ['Site institucional','Painel administrativo','Assistentes virtuais','IA para WhatsApp','Automação de tarefas','IA EM USO','https://cesmt.com.br/'])assert.ok(cesmt.includes(text),text);
 assert.ok(cesmt.includes('página pública da CESMT'));
});

function setup({reduced=false,supported=true,throwAnimation=false}={}){
 const effects=[],handlers={},preferences={matches:reduced,addEventListener(type,fn){this.change=fn}};
 class Node{
  constructor(text=''){this.text=text;this.children=[];this.hidden=true;this.events={};}
  get textContent(){return this.children.length?this.children.map(child=>child.textContent).join(''):this.text;}
  set textContent(value){this.text=value;}
  append(child){this.children.push(child);}
  replaceChildren(fragment){this.children=fragment.children;}
  setAttribute(){}
  addEventListener(type,fn){this.events[type]=fn;}
  contains(target){return this.children.includes(target);}
  animate(frames,options){if(throwAnimation)throw Error('unsupported');const effect={node:this,options,canceled:false,cancel(){this.canceled=true},finished:new Promise(()=>{})};effects.push(effect);return effect;}
 }
 if(!supported)Node.prototype.animate=undefined;
 const replay=new Node(),generic=new Node('Conteúdo'),words=[new Node('O PRÓXIMO'),new Node('NÍVEL'),new Node('NÃO'),new Node('VEM PRONTO')],label=new Node('QUAL É O SEU DESAFIO?');
 const document={visibilityState:'visible',querySelector:s=>s==='#homeReplay'?replay:generic,querySelectorAll(s){if(s==='[data-home-letters]')return words;if(s==='.home-char')return words.flatMap(word=>word.children);if(s==='.action-text, .closing-main > span')return[label];return[generic];},createElement:()=>new Node(),createDocumentFragment:()=>new Node(),addEventListener(type,fn){handlers[type]=fn;}};
 const observers=[];
 class Observer{constructor(fn){this.fn=fn;this.disconnected=false;observers.push(this);}observe(){}unobserve(){}disconnect(){this.disconnected=true;}}
 vm.runInNewContext(source,{Element:Node,window:{matchMedia:()=>preferences,addEventListener(){}},document,IntersectionObserver:Observer});
 return{effects,handlers,preferences,replay,generic,words,label,document,observers};
}

test('reduced motion and missing animation APIs preserve static content',()=>{
 for(const options of [{reduced:true},{supported:false}]){
  const app=setup(options);assert.equal(app.effects.length,0);assert.equal(app.replay.hidden,true);assert.equal(app.words.map(word=>word.textContent).join(' '),'O PRÓXIMO NÍVEL NÃO VEM PRONTO');
 }
});

test('replaying cancels old animations without duplicating title letters or action labels',()=>{
 const app=setup();const count=app.words.map(word=>word.children.length);const old=[...app.effects];
 app.replay.events.click();assert.ok(old.every(effect=>effect.canceled));assert.deepEqual(app.words.map(word=>word.children.length),count);
 assert.equal(app.label.children.length,1);assert.ok(app.effects.every(effect=>effect.options.fill==='backwards'));
});

test('reduced-motion changes and hidden tabs stop all running effects',()=>{
 const app=setup();app.preferences.matches=true;app.preferences.change();assert.ok(app.effects.every(effect=>effect.canceled));assert.ok(app.replay.hidden);assert.ok(app.observers[0].disconnected);
 const other=setup();other.document.visibilityState='hidden';other.handlers.visibilitychange();assert.ok(other.effects.every(effect=>effect.canceled));
});

test('an animation exception never removes the static headline',()=>{
 const app=setup({throwAnimation:true});assert.equal(app.words.map(word=>word.textContent).join(' '),'O PRÓXIMO NÍVEL NÃO VEM PRONTO');
});
