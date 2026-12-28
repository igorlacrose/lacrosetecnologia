"use strict";
/* Lacrose FluX — lançamentos, meta de economia, orçamento e relatórios. Tudo local (IndexedDB). */
const DB='lacrose-flux-local-beta-01',STORE='transactions';
/* A meta fica em um banco separado: o banco original não muda de versão, então voltar à versão anterior continua possível. */
const GOALDB='lacrose-flux-meta';
let db=null,gdb=null,ready=false;
const el=id=>document.getElementById(id);
const money=c=>(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const txt=c=>(c/100).toFixed(2).replace('.',',');
const num=s=>{s=String(s).trim().replace(/[R$\s]/g,'');if(s.includes(','))s=s.replace(/\./g,'').replace(',','.');const v=Math.round(Number(s)*100);return v>0&&v<=99999999900?v:0};
const soma=a=>a.reduce((s,x)=>s+x,0);
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const br=d=>d.split('-').reverse().join('/');
const goodDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(d+'T12:00:00Z'));

/* ---------- banco ---------- */
function open(name,up){return new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>up(r.result);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Banco bloqueado por outra aba'))})}
const openDB=()=>new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>{const s=r.result.createObjectStore(STORE,{keyPath:'id'});s.createIndex('date','date')};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Banco bloqueado por outra aba'))});
const openGoal=()=>open(GOALDB,d=>{d.createObjectStore('moves',{keyPath:'id'});d.createObjectStore('config',{keyPath:'k'})});
function write(base,store,fn){return new Promise((resolve,reject)=>{let t;try{t=base.transaction(store,'readwrite');fn(t.objectStore(store));t.oncomplete=()=>resolve();t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error)}catch(e){reject(e)}})}
function read(base,store){return new Promise((resolve,reject)=>{const r=base.transaction(store,'readonly').objectStore(store).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}

/* ---------- validação ---------- */
function valid(x){return x&&typeof x.id==='string'&&x.id.length<=100&&goodDate(x.date)&&['income','expense'].includes(x.type)&&typeof x.description==='string'&&x.description.length>0&&x.description.length<=200&&typeof x.category==='string'&&x.category.length>0&&x.category.length<=80&&Number.isSafeInteger(x.cents)&&x.cents>0&&x.cents<=99999999900}
const pick=x=>({id:x.id,date:x.date,type:x.type,description:x.description,category:x.category,cents:x.cents});
function valido(i){return !!i&&typeof i.id==='string'&&i.id.length<=100&&['aporte','retirada'].includes(i.t)&&Number.isSafeInteger(i.v)&&i.v>0&&i.v<=99999999900&&goodDate(i.d)&&(i.t!=='aporte'||(Number.isInteger(i.m)&&i.m>=0&&i.m<12))}
const pickMove=i=>({id:i.id,t:i.t,v:i.v,d:i.d,m:i.t==='aporte'?i.m:null,n:String(i.n??'').slice(0,80),ts:Number(i.ts)||0});
const ANO=2027,PADRAO=[140,190,240,290,340,390,440,490,540,590,640,710].map(x=>x*100);
const REF={cdi:1365,poup:66,data:'28/12/2026'};
const TIPOS={poup:'Poupança',cdb:'CDB, RDB ou caixinha',selic:'Tesouro Selic',lci:'LCI ou LCA (nova, de 2027)',conta:'Conta que rende % do CDI',zero:'Conta sem rendimento',outra:'Outra (informar taxa ao ano)'};
function cleanCfg(c){const o={},int=v=>Number.isSafeInteger(v)&&v>0&&v<=99999999900;
 if(Array.isArray(c?.metas)&&c.metas.length===12&&c.metas.every(int))o.metas=c.metas.slice();
 if(typeof c?.abate==='boolean')o.abate=c.abate;
 if(Array.isArray(c?.orc))o.orc=c.orc.filter(p=>Array.isArray(p)&&typeof p[0]==='string'&&p[0].length<=80&&int(p[1])).slice(0,100).map(p=>[p[0],p[1]]);
 if(c?.inv&&TIPOS[c.inv.tipo]){const n=(v,d)=>Number.isInteger(v)&&v>0&&v<=100000?v:d;o.inv={banco:String(c.inv.banco??'').slice(0,40),tipo:c.inv.tipo,pct:n(c.inv.pct,10000),cdi:n(c.inv.cdi,REF.cdi),poup:n(c.inv.poup,REF.poup),taxa:n(c.inv.taxa,1000)}}
 return o}

/* ---------- estado ---------- */
let tx=[],itens=[],cfg={},period='all',editing=null,conf='',parcial=null;
async function load(){const[a,b,c]=await Promise.all([read(db,STORE),read(gdb,'moves'),read(gdb,'config')]);tx=a.filter(valid);itens=b.filter(valido);cfg=cleanCfg(c.find(x=>x.k==='cfg')?.v)}
const saveCfg=c=>write(gdb,'config',s=>s.put({k:'cfg',v:cleanCfg(c)}));

/* ---------- regras da meta ---------- */
const MES=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const metas=()=>cfg.metas||PADRAO;
const guardadoMes=m=>soma(itens.filter(i=>i.t==='aporte'&&i.m===m).map(i=>i.v));
const guardadoTotal=()=>soma(itens.map(i=>i.t==='aporte'?i.v:-i.v));
const fixa=()=>cfg.abate!==false;
const batida=()=>guardadoTotal()>=soma(metas());
const mesDe=d=>{const y=+d.slice(0,4);return y<ANO?-1:y>ANO?12:+d.slice(5,7)-1};
const mesAtual=()=>mesDe(today());
/* Meta fixa: cada mês recebe sua fatia do que falta. Guardar a mais reduz os meses seguintes; retirada aumenta os posteriores. */
function plano(){const B=metas();if(!fixa())return B;
 const c=mesAtual(),G=B.map((_,m)=>guardadoMes(m)),W=itens.filter(i=>i.t==='retirada');let falta=soma(B);
 const P=B.map((b,m)=>{falta+=soma(W.filter(i=>{const w=mesDe(i.d);return m?w===m-1:w<0}).map(i=>i.v));
  const base=Math.max(0,falta),x=m===11?base:Math.min(base,Math.round(base*b/soma(B.slice(m))/100)*100);
  falta-=Math.max(G[m],x);return x});
 return batida()?P.map((x,m)=>!G[m]&&m>=c?B[m]:x):P}
function saldoOk(l){let s=0;return l.slice().sort((a,b)=>a.d.localeCompare(b.d)||(a.t==='aporte'?-1:1)).every(i=>(s+=i.t==='aporte'?i.v:-i.v)>=0)}
function distribuir(total){const base=soma(PADRAO);let acc=0,ant=0;return PADRAO.map((p,i)=>{acc+=p;const c=i===11?total:Math.round(total*acc/base/100)*100,v=c-ant;ant=c;return v})}
function status(m){const g=guardadoMes(m),a=plano()[m],c=mesAtual();
 if(batida()&&!g)return['green','Extra opcional'];if(!a&&!g)return['green','Coberto'];if(g>=a)return['green','Concluído'];if(m<c)return['red','Atrasado'];if(g>0)return['warn','Parcial'];return m===c?['warn','Este mês']:['muted','Previsto']}

/* ---------- rendimento (estimativa) ---------- */
const inv=()=>cfg.inv||{banco:'',tipo:'',pct:10000,cdi:REF.cdi,poup:REF.poup,taxa:1000};
function liquido(v,de,fim,o){const dias=Math.floor((fim-de)/864e5);if(dias<=0||o.tipo==='zero')return 0;
 if(o.tipo==='poup'){let m=(fim.getUTCFullYear()-de.getUTCFullYear())*12+fim.getUTCMonth()-de.getUTCMonth();if(fim.getUTCDate()<de.getUTCDate())m--;return v*(Math.pow(1+o.poup/1e4,Math.max(0,m))-1)}
 const aa=o.tipo==='outra'?o.taxa/1e4:o.cdi/1e4*(o.tipo==='selic'?1:o.pct/1e4),bruto=v*(Math.pow(1+aa,dias/365)-1);
 if(o.tipo==='lci')return bruto*.95;if(o.tipo==='outra')return bruto;
 const iof=dias<30?Math.floor((30-dias)*10/3)/100:0,ir=dias<=180?.225:dias<=360?.2:dias<=720?.175:.15;return bruto*(1-iof)*(1-ir)}
function projecao(){const o=inv(),P=plano(),fim=new Date(Date.UTC(ANO,11,31)),h=new Date(today());let ap=0,rend=0;const add=(v,d)=>{ap+=v;rend+=liquido(v,d,fim,o)};
 const lotes=itens.filter(i=>i.t==='aporte').sort((a,b)=>a.d.localeCompare(b.d)).map(i=>({v:i.v,d:i.d}));
 let tirar=soma(itens.filter(i=>i.t==='retirada').map(i=>i.v));for(const l of lotes){const x=Math.min(l.v,tirar);l.v-=x;tirar-=x}
 lotes.forEach(l=>{if(l.v)add(l.v,new Date(l.d))});
 P.forEach((a,m)=>{const f=a-guardadoMes(m);if(f>0){const d=new Date(Date.UTC(ANO,m,5));add(f,d>h?d:h)}});
 return{ap,rend:Math.round(rend),total:ap+Math.round(rend)}}

/* ---------- componentes ---------- */
const CORES=['#7259ed','#5ddcb3','#ff9caa','#ffd479','#5aa9ff','#c08bff','#ff9f6b','#8fd14f','#62d9e8','#aeb9d6'];
const ICON={painel:'M3 13h8V3H3zM13 21h8V11h-8zM13 3v5h8V3zM3 21h8v-5H3z',meta:'M12 3a9 9 0 1 0 9 9M12 8a4 4 0 1 0 4 4M12 12l8-8M17 4h3v3',lancar:'M12 5v14M5 12h14',limites:'M4 20V10M10 20V4M16 20v-7M22 20H2',relatorios:'M6 2h9l5 5v15H6zM15 2v5h5M9 13h8M9 17h8',dados:'M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3'};
const TABS=[['painel','Painel','Seu dinheiro, sob controle.'],['meta','Meta','Meta de economia '+ANO],['lancar','Lançar','Lançamentos'],['limites','Limites','Orçamento por categoria'],['relatorios','Relatórios','Relatórios'],['dados','Dados','Proteção dos dados']];
const bar=(v,a,over)=>`<div class="bar${over&&v>a?' over':''}"><i style="width:${a?Math.max(0,Math.min(100,v/a*100)):0}%"></i></div>`;
const count=c=>`<div class="number" data-count="${c}">${money(c)}</div>`;
const kpi=(n,v,cls='')=>`<div class="card s3 ${cls}"><div class="muted">${n}</div>${count(v)}</div>`;
const inPeriod=()=>period==='all'?tx:tx.filter(x=>x.date.startsWith(period));
const sumType=(t,l=inPeriod())=>soma(l.filter(x=>x.type===t).map(x=>x.cents));
const porCategoria=()=>{const m=new Map();inPeriod().filter(x=>x.type==='expense').forEach(x=>m.set(x.category,(m.get(x.category)||0)+x.cents));return[...m].sort((a,b)=>b[1]-a[1])};
const porMes=()=>{const m=new Map();tx.forEach(x=>{const k=x.date.slice(0,7),v=m.get(k)||[0,0];v[x.type==='income'?0:1]+=x.cents;m.set(k,v)});return[...m].sort((a,b)=>a[0].localeCompare(b[0]))};
const mesCurto=k=>MES[+k.slice(5)-1].slice(0,3)+'/'+k.slice(2,4);
function chartFlow(){const d=porMes().slice(-8);if(!d.length)return'<p class="muted">Os gráficos aparecem após o primeiro lançamento.</p>';const max=Math.max(...d.flatMap(x=>x[1]),1),W=Math.max(innerWidth>860?760:420,d.length*80);
 return`<div class="chart"><svg viewBox="0 0 ${W} 210" role="img" aria-label="Receitas e despesas por mês">${d.map(([k,[r,e]],i)=>{const x=i*(W/d.length)+W/d.length/2,h=v=>v/max*170;return`<rect class="col" x="${x-26}" y="${180-h(r)}" width="24" height="${h(r)}" rx="5" fill="#5ddcb3"/><rect class="col" x="${x+2}" y="${180-h(e)}" width="24" height="${h(e)}" rx="5" fill="#ff9caa"/><text x="${x}" y="200" text-anchor="middle" font-size="12" fill="#aeb9d6">${mesCurto(k)}</text>`}).join('')}</svg></div><div class="muted"><span class="dot" style="background:#5ddcb3"></span>Receitas &nbsp; <span class="dot" style="background:#ff9caa"></span>Despesas</div>`}
function chartGoal(){const mt=metas(),total=soma(mt),real=guardadoTotal(),max=Math.max(total,real,soma(itens.filter(i=>i.t==='aporte').map(i=>i.v)),1),clamp=d=>Math.max(0,Math.min(11,mesDe(d)));
 let p=0,r=0,bars='',pts=[];const lim=Math.max(mesAtual(),...itens.map(i=>i.t==='aporte'?i.m:clamp(i.d)),-1);
 for(let m=0;m<12;m++){p+=mt[m];r+=guardadoMes(m)-soma(itens.filter(i=>i.t==='retirada'&&clamp(i.d)===m).map(i=>i.v));const x=m*50+8,h=p/max*160;bars+=`<rect class="col" x="${x}" y="${175-h}" width="34" height="${h}" rx="6" fill="#2c3760"/><text x="${x+17}" y="196" font-size="12" text-anchor="middle" fill="#aeb9d6">${MES[m].slice(0,3)}</text>`;if(m<=lim)pts.push([x+17,175-r/max*160])}
 return`<div class="chart"><svg viewBox="0 0 600 205" role="img" aria-label="Meta acumulada planejada e valor guardado">${bars}${pts.length?`<polyline class="line" pathLength="1" fill="none" stroke="#5ddcb3" stroke-width="3.5" points="${pts.join(' ')}"/>`:''}${pts.map(q=>`<circle cx="${q[0]}" cy="${q[1]}" r="4" fill="#5ddcb3"/>`).join('')}</svg></div><div class="muted">Barras: acumulado planejado. Linha: o que está guardado.</div>`}
function donut(){const c=porCategoria();if(!c.length)return'<p class="muted">Sem despesas no período.</p>';const total=soma(c.map(x=>x[1]));let top=c.slice(0,9);if(c.length>9)top.push(['Demais',soma(c.slice(9).map(x=>x[1]))]);let a=0;
 const stops=top.map(([,v],i)=>{const b=a+v/total*100,s=`${CORES[i]} ${a}% ${b}%`;a=b;return s});
 return`<div class="split"><div class="donut" data-total="${money(total)}" style="background:conic-gradient(${stops.join(',')})"></div><div class="legend">${top.map(([n,v],i)=>`<div class="li"><div><span class="dot" style="background:${CORES[i]}"></span>${esc(n)} <span class="muted">${Math.round(v/total*100)}%</span></div><b>${money(v)}</b></div>`).join('')}</div></div>`}
function hero(){const total=soma(metas()),g=guardadoTotal(),p=total?g/total:0,C=439.8,c=mesAtual(),P=plano();
 const atras=soma(P.slice(0,Math.max(0,Math.min(12,c))).map((a,m)=>Math.max(0,a-guardadoMes(m))));
 return`<div class="card hero s8"><svg viewBox="0 0 160 160" role="img" aria-label="${Math.floor(p*100)}% da meta"><circle cx="80" cy="80" r="70" fill="none" stroke="#0d152a" stroke-width="14"/><circle class="ring" cx="80" cy="80" r="70" fill="none" stroke="#5ddcb3" stroke-width="14" stroke-linecap="round" stroke-dasharray="${Math.min(1,p)*C} ${C}" transform="rotate(-90 80 80)"${p?'':' opacity="0"'}/><text x="80" y="90" text-anchor="middle" font-size="30" font-weight="750" fill="#e9edff">${Math.floor(p*100)}%</text></svg>
 <div><div class="muted">Guardado para a meta ${ANO}</div>${count(g)}<div class="muted">de ${money(total)} · faltam ${money(Math.max(0,total-g))}</div><p class="${atras&&!batida()?'red':'green'}">${c<0?'A meta começa em janeiro de '+ANO+'.':batida()?'Meta batida!':atras?'Atrasado em '+money(atras)+'.':'Meses anteriores em dia.'}</p></div></div>`}
function proximo(){const P=plano(),g=guardadoTotal(),total=soma(metas()),c=mesAtual();let m=P.findIndex((a,i)=>guardadoMes(i)<a);if(batida())m=P.findIndex((a,i)=>i>=c&&!guardadoMes(i));
 if(m<0)return`<div class="card s4"><h2>${g>=total?'Meta completa':'Falta repor'}</h2><div class="number">${money(Math.max(0,total-g))}</div><p class="muted">${g>=total?'Você atingiu o valor total.':'Sem parcelas em aberto. Use "Outro valor" na aba Meta.'}</p></div>`;
 const f=P[m]-guardadoMes(m);return`<div class="card s4"><h2>${batida()?'Continue guardando':'Próximo passo'}: ${MES[m]}</h2>${count(f)}<p class="muted">Cerca de ${money(Math.ceil(f*12/52))} por semana.</p><div class="row start"><button data-a="pay" data-v="${m}">Guardei ${money(f)}</button></div></div>`}
function lista(l,acoes){if(!l.length)return'<p class="muted">Nenhum lançamento cadastrado.</p>';return l.map(x=>`<div class="li"><div><b>${esc(x.description)}</b><div class="muted">${br(x.date)} · ${esc(x.category)}</div></div><div class="row" style="flex-wrap:nowrap"><b class="${x.type==='income'?'green':'red'}">${money(x.type==='income'?x.cents:-x.cents)}</b>${acoes?`<button class="secondary mini" data-a="edit" data-v="${esc(x.id)}">Editar</button><button class="danger mini" data-a="del" data-v="${esc(x.id)}">Excluir</button>`:''}</div></div>`).join('')}
const ordenados=()=>inPeriod().slice().sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
const categorias=()=>[...new Set(['Moradia','Alimentação','Transporte','Contas fixas','Saúde','Lazer','Educação','Dívidas','Outros',...tx.map(x=>x.category)])];

/* ---------- telas ---------- */
const VIEWS={
painel(){const i=sumType('income'),e=sumType('expense'),g=guardadoTotal(),all=sumType('income',tx)-sumType('expense',tx);
 return kpi('Receitas',i,'green')+kpi('Despesas',e,'red')+kpi('Saldo calculado',i-e)+kpi('Livre (saldo total − meta)',all-g,all-g<0?'red':'')+hero()+proximo()
 +`<div class="card s7"><h2>Receitas x despesas</h2>${chartFlow()}</div><div class="card s5"><h2>Despesas por categoria</h2>${donut()}</div><div class="card s7"><h2>Evolução da meta</h2>${chartGoal()}</div><div class="card s5"><h2>Últimos lançamentos</h2>${lista(ordenados().slice(0,6))}</div>`},
meta(){const P=plano(),B=metas(),total=soma(B),o=inv(),g=guardadoTotal();
 const f=(id,n,v)=>`<label id="w-${id}">${n}<input id="${id}" inputmode="decimal" value="${txt(v)}" autocomplete="off"></label>`;
 const r=o.tipo?projecao():null;
 return hero()+proximo()
 +`<div class="card s6"><h2>Sua meta do ano</h2><form id="f-goal"><label>Quanto quer juntar (R$)<input id="goal" inputmode="decimal" value="${txt(total)}" required autocomplete="off"></label><button>Calcular aportes</button></form><p class="muted" id="preview" aria-live="polite"></p><label style="flex-direction:row;align-items:center"><input id="fixed" type="checkbox"${fixa()?' checked':''}>Meta fixa: o que eu guardar a mais abate dos próximos meses</label></div>
 <div class="card s6"><h2>Onde o dinheiro vai render</h2><form id="f-inv"><label>Banco<input id="bank" maxlength="40" value="${esc(o.banco)}" autocomplete="off"></label><label class="wide">Tipo de conta ou aplicação<select id="itype"><option value="">Escolha</option>${Object.entries(TIPOS).map(([k,n])=>`<option value="${k}"${k===o.tipo?' selected':''}>${n}</option>`).join('')}</select></label>${f('pct','% do CDI que o banco paga',o.pct)}${f('cdi','CDI ao ano (%)',o.cdi)}${f('poup','Poupança ao mês (%)',o.poup)}${f('rate','Taxa líquida ao ano (%)',o.taxa)}<button>Estimar</button></form><p class="muted">Taxas de referência de ${REF.data}; confira no seu banco. Estimativa sem garantia: aportes no dia 5, taxa constante, resgate em 31/12/${ANO}, IR e IOF aproximados.</p></div>`
 +(r?`<div class="card s4"><div class="muted">Você terá aportado</div>${count(r.ap)}</div><div class="card s4 green"><div class="muted">Rendimento líquido estimado</div>${count(r.rend)}</div><div class="card s4"><div class="muted">Total estimado em 31/12/${ANO}</div>${count(r.total)}</div>`:'')
 +`<div class="card"><h2>Os 12 meses</h2><div class="months">${P.map((a,m)=>{const s=guardadoMes(m),[k,n]=status(m);return`<div class="month"><div class="row"><b>${MES[m]}</b><span class="tag ${k}">${n}</span></div><div class="number">${money(a)}</div><div class="muted">${a===B[m]?(a/total*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'% da meta':'Ajustado: era '+money(B[m])}</div>${bar(s,a)}<div class="muted">Guardado: ${money(s)}</div><div class="row start" style="margin-top:8px">${s<a&&!(batida()&&s)?`<button class="mini" data-a="pay" data-v="${m}">Guardei</button>`:''}<button class="secondary mini" data-a="other" data-v="${m}">Outro valor</button></div></div>`}).join('')}</div></div>`
 +`<div class="card s6" id="c-dep"><h2>Registrar aporte</h2><form id="f-dep"><label>Mês<select id="dm">${MES.map((n,m)=>`<option value="${m}"${m===(parcial??Math.max(0,Math.min(11,mesAtual())))?' selected':''}>${n}</option>`).join('')}</select></label><label>Valor (R$)<input id="dv" inputmode="decimal" required autocomplete="off"></label><label>Data<input id="dd" type="date" max="${today()}" value="${today()}" required></label><button>Guardar</button></form></div>`
 +(g>0?`<div class="card s6"><h2>Retirada de emergência</h2><form id="f-out"><label>Valor (até ${money(g)})<input id="ov" inputmode="decimal" required autocomplete="off"></label><label>Data<input id="od" type="date" max="${today()}" value="${today()}" required></label><label>Motivo<input id="on" maxlength="80" autocomplete="off"></label><button class="danger" id="ob">Retirar</button></form><p class="muted" id="outPreview" aria-live="polite"></p></div>`:'')
 +`<div class="card"><h2>Movimentos da meta</h2>${itens.length?itens.slice().sort((a,b)=>b.d.localeCompare(a.d)||b.ts-a.ts).map(i=>`<div class="li"><div><b>${i.t==='aporte'?'Aporte de '+MES[i.m]:'Retirada de emergência'}</b><div class="muted">${br(i.d)}${i.n?' · '+esc(i.n):''}</div></div><div class="row" style="flex-wrap:nowrap"><b class="${i.t==='aporte'?'green':'red'}">${money(i.t==='aporte'?i.v:-i.v)}</b><button class="danger mini" data-a="delmove" data-v="${esc(i.id)}">Excluir</button></div></div>`).join(''):'<p class="muted">Nenhum aporte ainda.</p>'}</div>
 <details class="card"><summary>Ajuste manual por mês</summary><form id="f-months" style="margin-top:14px">${B.map((v,m)=>`<label>${MES[m]}<input id="g${m}" inputmode="decimal" value="${txt(v)}" required></label>`).join('')}<button>Salvar meses</button></form></details>`},
lancar(){const x=tx.find(t=>t.id===editing);
 return`<div class="card s5"><h2>${x?'Editar lançamento':'Novo lançamento'}</h2><form id="entry"><label>Data<input id="date" type="date" value="${x?x.date:today()}" required></label><label>Tipo<select id="type"><option value="income">Receita</option><option value="expense"${!x||x.type==='expense'?' selected':''}>Despesa</option></select></label><label class="wide">Descrição<input id="description" maxlength="200" value="${esc(x?.description)}" required></label><label>Categoria<input id="category" maxlength="80" list="cats" value="${esc(x?.category)}" placeholder="Ex.: Alimentação" required></label><datalist id="cats">${categorias().map(c=>`<option value="${esc(c)}">`).join('')}</datalist><label>Valor (R$)<input id="amount" inputmode="decimal" value="${x?txt(x.cents):''}" placeholder="0,00" required></label><button id="save">${x?'Salvar alteração':'Salvar lançamento'}</button>${x?'<button type="button" class="secondary" data-a="cancel">Cancelar</button>':''}</form></div>
 <div class="card s7"><h2>Lançamentos</h2>${lista(ordenados(),true)}</div>`},
limites(){const lim=new Map(cfg.orc||[]),gasto=new Map(porCategoria()),nomes=[...new Set([...categorias(),...lim.keys()])];
 return`<div class="card s7"><h2>Gasto por categoria</h2>${period==='all'?'<p class="muted">Escolha um mês em "Período" para comparar com o limite mensal.</p>':''}${nomes.map(n=>{const g=gasto.get(n)||0,l=period==='all'?0:lim.get(n)||0;return`<div class="li" style="display:block"><div class="row"><b>${esc(n)}</b><span class="${l&&g>l?'red':'muted'}">${money(g)}${l?' de '+money(l):''}${l&&g>l?' · estourou':''}</span></div>${l?bar(g,l,true):''}</div>`}).join('')}</div>
 <div class="card s5"><h2>Limites mensais (R$)</h2><form id="f-budget">${nomes.map((n,i)=>`<label>${esc(n)}<input data-cat="${esc(n)}" id="o${i}" inputmode="decimal" value="${lim.get(n)?txt(lim.get(n)):''}" placeholder="sem limite"></label>`).join('')}<button>Salvar limites</button></form></div>`},
relatorios(){const m=porMes().reverse();
 return`<div class="card s6"><h2>Despesas por categoria</h2>${donut()}</div><div class="card s6"><h2>Receitas x despesas</h2>${chartFlow()}</div><div class="card"><h2>Resumo mensal</h2>${m.length?`<div class="scroll"><table><tr><th>Mês</th><th>Receitas</th><th>Despesas</th><th>Saldo</th></tr>${m.map(([k,[r,e]])=>`<tr><td>${mesCurto(k)}</td><td>${money(r)}</td><td>${money(e)}</td><td class="${r<e?'red':'green'}">${money(r-e)}</td></tr>`).join('')}</table></div>`:'<p class="muted">Sem dados.</p>'}<div class="row start" style="margin-top:14px"><button data-a="print">Imprimir</button><button class="secondary" data-a="csv">Exportar CSV</button></div></div>`},
dados(){return`<div class="card s8"><h2>Backup</h2><p class="muted">Exporte regularmente e guarde uma cópia fora do dispositivo. O armazenamento do navegador pode ser apagado pelo sistema ou por você. O backup inclui lançamentos, meta, orçamento e não é criptografado.</p><div class="row start"><button data-a="backup">Exportar backup JSON</button><button class="secondary" data-a="restore">Restaurar backup</button></div><p class="muted" id="backupInfo"></p></div><div class="card s4"><h2>Seus registros</h2><p>${tx.length} lançamento(s)<br>${itens.length} movimento(s) da meta</p><p class="muted">Sem conta, banco conectado ou envio de dados.</p></div>`}};

/* ---------- desenho ---------- */
let atual='';
function message(t,error=false){el('notice').hidden=false;el('notice').textContent=t;el('notice').className='notice'+(error?' error':'')}
let tt;function toast(t){el('toast').textContent=t;clearTimeout(tt);tt=setTimeout(()=>el('toast').textContent='',3500)}
function render(anim){const h=location.hash.slice(1),tab=VIEWS[h]?h:'painel',info=TABS.find(t=>t[0]===tab),muda=anim||tab!==atual;atual=tab;conf='';
 el('nav').innerHTML=TABS.map(([k,n])=>`<a href="#${k}" class="${k===tab?'on':''}"${k===tab?' aria-current="page"':''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}"/></svg>${n}</a>`).join('');
 el('title').textContent=info[2];el('periodBox').hidden=!['painel','lancar','limites','relatorios'].includes(tab);
 const months=[...new Set([today().slice(0,7),...tx.map(x=>x.date.slice(0,7))])].sort().reverse();if(period!=='all'&&!months.includes(period))period='all';
 el('period').innerHTML='<option value="all">Tudo</option>'+months.map(k=>`<option value="${k}">${MES[+k.slice(5)-1]} de ${k.slice(0,4)}</option>`).join('');el('period').value=period;
 if(!ready)return;const v=el('view');v.classList.remove('in');v.innerHTML=VIEWS[tab]();if(muda){void v.offsetWidth;v.classList.add('in');countUp()}fields();preview()}
function countUp(){if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;const els=[...document.querySelectorAll('[data-count]')],t0=performance.now();
 const step=t=>{const k=Math.min(1,(t-t0)/900),e=1-Math.pow(1-k,3);els.forEach(x=>x.textContent=money(Math.round(+x.dataset.count*e)));if(k<1)requestAnimationFrame(step)};requestAnimationFrame(step)}
function fields(){const s=el('itype');if(!s)return;const ver={pct:['cdb','lci','conta'],cdi:['cdb','lci','conta','selic'],poup:['poup'],rate:['outra']};for(const[id,l]of Object.entries(ver))el('w-'+id).hidden=!l.includes(s.value)}
function preview(){const e=el('preview');if(!e)return;const t=num(el('goal').value);e.textContent=t<10000?'Informe pelo menos '+money(10000)+'.':distribuir(t).map((v,i)=>MES[i].slice(0,3)+' '+money(v)).join(' · ')}
const readOut=()=>({id:'preview',t:'retirada',v:num(el('ov').value),d:el('od').value,n:el('on').value.trim(),ts:Date.now()});
function outProblem(o){if(!o.v)return'Informe um valor válido';if(!valido(o)||o.d>today())return'Use uma data até hoje';if(!saldoOk([...itens,o]))return'Valor maior que o saldo guardado nessa data';return''}
function outPreview(){const p=el('outPreview');if(!p)return;conf='';el('ob').textContent='Retirar';if(!el('ov').value){p.textContent='';return}const o=readOut(),erro=outProblem(o);if(erro){p.textContent=erro+'.';return}
 const antes=plano();itens.push(o);const depois=plano(),saldo=guardadoTotal();itens.pop();const mud=depois.map((v,m)=>v!==antes[m]?MES[m].slice(0,3)+' '+money(antes[m])+' → '+money(v):'').filter(Boolean);
 p.textContent='Saldo após a retirada: '+money(saldo)+'. '+(mud.length?'Parcelas: '+mud.join(' · '):'As parcelas não mudam.')}

/* ---------- arquivos ---------- */
async function fingerprint(items){const normalized=JSON.stringify(items.slice().sort((a,b)=>a.id.localeCompare(b.id)));const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(normalized));return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')}
const goalPrint=g=>fingerprint([...g.moves.map(pickMove),{id:'~cfg',cfg:cleanCfg(g.cfg)}]);
function download(content,name,type){const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}
const stamp=()=>new Date().toISOString().replace(/[:.]/g,'-');
async function backupPayload(){await load();const goal={moves:itens.map(pickMove),cfg};return{format:'lacrose-flux-local',version:2,createdAt:new Date().toISOString(),checksum:await fingerprint(tx),transactions:tx,goal:{...goal,checksum:await goalPrint(goal)}}}
const downloadBackup=(p,prefix='FluX-backup')=>download(JSON.stringify(p,null,2),prefix+'-'+stamp()+'.json','application/json');
function csv(){const q=v=>{v=String(v);if(/^[=+\-@\t\r]/.test(v))v="'"+v;return'"'+v.replace(/"/g,'""')+'"'};download('\ufeff'+['Data;Tipo;Categoria;Descrição;Valor (R$)',...ordenados().map(x=>[br(x.date),x.type==='income'?'Receita':'Despesa',x.category,x.description,txt(x.cents)].map(q).join(';'))].join('\r\n'),'FluX-lancamentos-'+stamp()+'.csv','text/csv;charset=utf-8')}
async function restore(f){if(f.size>10*1024*1024){message('Backup acima do limite de 10 MB.',true);return}
 try{const p=JSON.parse(await f.text());
  if(p.format!=='lacrose-flux-local'||p.version!==2||!Array.isArray(p.transactions)||p.transactions.length>50000||p.transactions.some(x=>!valid(x))||new Set(p.transactions.map(x=>x.id)).size!==p.transactions.length)throw Error('Formato, versão ou registros inválidos');
  if(p.checksum!==await fingerprint(p.transactions))throw Error('Integridade do backup inválida: arquivo modificado ou corrompido');
  const g=p.goal??null;
  if(g&&(!Array.isArray(g.moves)||g.moves.length>50000||g.moves.some(x=>!valido(x))||new Set(g.moves.map(x=>x.id)).size!==g.moves.length||!saldoOk(g.moves)||g.checksum!==await goalPrint(g)))throw Error('Dados da meta inválidos no backup');
  const before=await backupPayload();
  if(!confirm('Restaurar '+p.transactions.length+' lançamentos? Os '+before.transactions.length+' registros atuais serão substituídos'+(g?', assim como a meta':'; a meta atual será mantida')+'. Será solicitado um download de segurança antes da restauração.'))return;
  downloadBackup(before,'FluX-ANTES-RESTAURAR');
  if(!confirm('Confirme que salvou o backup de segurança ANTES de continuar. Se não conseguiu salvar, clique em Cancelar.'))return;
  await write(db,STORE,s=>{s.clear();for(const x of p.transactions)s.add(pick(x))});
  if(g){await write(gdb,'moves',s=>{s.clear();for(const x of g.moves)s.add(pickMove(x))});await saveCfg(g.cfg)}
  await load();if(tx.length!==p.transactions.length||await fingerprint(tx)!==p.checksum||(g&&await goalPrint({moves:itens,cfg})!==g.checksum))throw Error('Verificação pós-restauração divergente. Use o backup de segurança');
  render(true);message('Restauração concluída com conferência de integridade: '+tx.length+' lançamentos.')
 }catch(err){message('Restauração NÃO validada: '+err.message,true)}}

/* ---------- ações ---------- */
let busy=false;
async function change(fn,ok){try{await fn();await load();render();toast(ok);return true}catch(e){message('ERRO: não foi salvo. '+e.message,true);return false}}
const addMove=o=>write(gdb,'moves',s=>s.add(pickMove({id:crypto.randomUUID(),ts:Date.now(),...o})));
document.addEventListener('click',async e=>{const b=e.target.closest('[data-a]');if(!b||busy||!ready)return;const{a,v}=b.dataset;busy=true;
 try{
 if(a==='pay'){const f=plano()[+v]-guardadoMes(+v);if(f>0)await change(()=>addMove({t:'aporte',v:f,d:today(),m:+v}),'Aporte de '+MES[+v]+' registrado')}
 if(a==='other'){parcial=+v;render();el('c-dep').scrollIntoView({behavior:'smooth'});el('dv').focus({preventScroll:true})}
 if(a==='edit'){editing=v;render();scrollTo({top:0,behavior:'smooth'})}
 if(a==='cancel'){editing=null;render()}
 if(a==='del'&&confirm('Excluir este lançamento? Faça um backup antes de excluir dados importantes.')){if(editing===v)editing=null;await change(()=>write(db,STORE,s=>s.delete(v)),'Lançamento excluído')}
 if(a==='delmove'){if(!saldoOk(itens.filter(i=>i.id!==v)))toast('Exclua antes a retirada que usa este aporte');else if(confirm('Excluir este movimento da meta?'))await change(()=>write(gdb,'moves',s=>s.delete(v)),'Movimento excluído')}
 if(a==='backup'){try{const p=await backupPayload();downloadBackup(p);el('backupInfo').textContent='Backup preparado com '+p.transactions.length+' lançamento(s) e '+p.goal.moves.length+' movimento(s) da meta. Confira o arquivo baixado.'}catch(err){message('Falha no backup: '+err.message,true)}}
 if(a==='restore')el('restore').click();
 if(a==='csv')csv();
 if(a==='print')print();
 }finally{busy=false}});
document.addEventListener('submit',async e=>{e.preventDefault();if(busy||!ready)return;const f=e.target.id;busy=true;
 try{
 if(f==='entry'){const item={id:editing||crypto.randomUUID(),date:el('date').value,type:el('type').value,description:el('description').value.trim(),category:el('category').value.trim(),cents:num(el('amount').value)};if(!valid(item)){toast('Confira os dados do lançamento');return}
  const was=editing;editing=null;if(!await change(()=>write(db,STORE,s=>was?s.put(item):s.add(item)),was?'Lançamento atualizado':'Lançamento salvo'))editing=was}
 if(f==='f-dep'){const o={id:'x',t:'aporte',v:num(el('dv').value),d:el('dd').value,m:+el('dm').value};if(!valido(o)||o.d>today()){toast('Confira valor e data');return}delete o.id;parcial=null;await change(()=>addMove(o),'Aporte registrado')}
 if(f==='f-out'){const o=readOut(),erro=outProblem(o),k=o.v+'|'+o.d+'|'+o.n;if(erro){toast(erro);return}if(conf!==k){outPreview();conf=k;el('ob').textContent='Confirmar retirada';return}delete o.id;await change(()=>addMove(o),'Retirada registrada')}
 if(f==='f-goal'){const t=num(el('goal').value);if(t<10000){toast('Mínimo de '+money(10000));return}await change(()=>saveCfg({...cfg,metas:distribuir(t)}),'Aportes recalculados')}
 if(f==='f-months'){const m=MES.map((_,i)=>num(el('g'+i).value));if(m.some(x=>!x)){toast('Preencha os 12 meses');return}await change(()=>saveCfg({...cfg,metas:m}),'Meta salva')}
 if(f==='f-inv'){const t=el('itype').value;if(!t){toast('Escolha o tipo de aplicação');return}await change(()=>saveCfg({...cfg,inv:{banco:el('bank').value.trim(),tipo:t,pct:num(el('pct').value)||10000,cdi:num(el('cdi').value)||REF.cdi,poup:num(el('poup').value)||REF.poup,taxa:num(el('rate').value)||1000}}),'Estimativa atualizada')}
 if(f==='f-budget'){const orc=[...e.target.querySelectorAll('[data-cat]')].map(i=>[i.dataset.cat,num(i.value)]).filter(p=>p[1]);await change(()=>saveCfg({...cfg,orc}),'Limites salvos')}
 }finally{busy=false}});
document.addEventListener('input',e=>{if(e.target.id==='goal')preview();if(['ov','od','on'].includes(e.target.id))outPreview()});
document.addEventListener('change',async e=>{const t=e.target;if(t.id==='period'){period=t.value;render(true)}if(t.id==='itype')fields();
 if(t.id==='fixed')await change(()=>saveCfg({...cfg,abate:t.checked}),t.checked?'Meta fixa ligada':'Meta fixa desligada');
 if(t.id==='restore'){const f=t.files[0];t.value='';if(f&&ready)await restore(f)}});
addEventListener('hashchange',()=>{editing=null;if(location.hash!=='#meta')parcial=null;render();scrollTo(0,0)});

(async()=>{render();try{if(!('indexedDB' in window)||!crypto.randomUUID)throw Error('Navegador incompatível');db=await openDB();gdb=await openGoal();await load();ready=true;render(true);el('notice').hidden=true;if(navigator.storage?.persist){navigator.storage.persist().catch(()=>{})}if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('./sw.js').catch(()=>{})}catch(e){message('Armazenamento indisponível. Não utilize para dados reais: '+e.message,true)}})();
