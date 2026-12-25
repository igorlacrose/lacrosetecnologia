/* Rotinas: o polvo conecta um braço a cada painel. Todos os dados dos painéis são fictícios. */
(()=>{
'use strict';
const c=document.getElementById('routinesCanvas'),x=c&&c.getContext&&c.getContext('2d');
if(!x||!window.LKZOcto)return;
const calm=matchMedia('(prefers-reduced-motion: reduce)').matches,octo=window.LKZOcto(x);
let W=0,H=0,mob=false;
const NAMES=['Respostas','Agenda','Orçamentos','Retornos','Cobranças','Relatórios','Documentos','Cadastros'];
/* cada rotina usa um braço: posição da esquerda (0) para a direita (7) */
const POS=[1,6,2,5,1,6,2,5];
const E=v=>v<0?0:v>1?1:v*v*(3-2*v),L=(a,b,k)=>a+(b-a)*k,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const rr=(X,Y,w,h,r,f,s)=>{x.beginPath();x.roundRect(X,Y,w,h,r);if(f){x.fillStyle=f;x.fill()}if(s){x.strokeStyle=s;x.lineWidth=1;x.stroke()}};
const tx=(s,X,Y,size,col,wt=600,al='left')=>{x.font=wt+' '+size+'px LKZM,system-ui';x.fillStyle=col;x.textAlign=al;x.textBaseline='middle';x.fillText(s,X,Y)};
const tick=(X,Y,r,k)=>{if(k<=0)return;x.save();x.translate(X,Y);const s=E(k)*(1+.25*Math.sin(Math.min(k,1)*Math.PI));x.scale(s,s);x.beginPath();x.arc(0,0,r,0,7);x.fillStyle='#1f9d63';x.fill();x.strokeStyle='#fff';x.lineWidth=r*.24;x.lineCap='round';x.beginPath();x.moveTo(-r*.42,0);x.lineTo(-r*.1,r*.32);x.lineTo(r*.45,-r*.32);x.stroke();x.restore()};
/* telas desenhadas em 240 x 150; p vai de 0 a 1 */
const ink='#eef0f2',soft='#94a0b0',line='#2b323d',blue='#1f6fd6';
const UI=[
p=>{rr(14,44,150,26,9,'#232b36');tx('Vocês atendem sábado?',24,57,11.5,ink);if(p>.2&&p<.45){rr(172,78,54,24,9,blue);for(let i=0;i<3;i++){x.beginPath();x.arc(186+i*13,90-Math.max(0,Math.sin(p*60-i))*3,3,0,7);x.fillStyle='#fff';x.fill()}}if(p>=.45){const k=E((p-.45)/.15);x.globalAlpha=k;rr(52,78+(1-k)*8,174,40,9,blue);tx('Atendemos, das 8h às 12h.',62,91,11.5,'#fff');tx('Posso reservar um horário?',62,106,11.5,'#fff');x.globalAlpha=1}tx('respondido',206,133,10.5,soft,600,'right');tick(218,133,7,(p-.65)/.15)},
p=>{'SEG TER QUA QUI SEX'.split(' ').forEach((d,i)=>{tx(d,36+i*42,48,9.5,soft,700,'center');for(let j=0;j<3;j++){const busy=(i*3+j*5)%4<2;rr(18+i*42,58+j*22,36,18,4,busy?'#3a4452':'#1f2630',line)}});const k=E((p-.3)/.2);if(k){x.globalAlpha=k;rr(102,80,36,18,4,blue);tx('10h',120,89.5,10,'#fff',700,'center');x.globalAlpha=1}tx(p<.6?'Pedido recebido':'Confirmação enviada',18,133,11,ink,700);tick(218,133,8,(p-.65)/.15)},
p=>{[['Site institucional',.1],['Agente de atendimento',.25],['Suporte mensal',.4]].forEach(([n,a],i)=>{const k=E((p-a)/.12),y=50+i*22;x.globalAlpha=k;tx(n,18-(1-k)*10,y,11.5,ink);rr(178,y-4,44,8,4,'#3a4452');x.globalAlpha=1});rr(18,112,204,1,0,line);tx(p<.7?'Montando proposta':'Proposta pronta para revisar',18,132,11,ink,700);tick(218,132,8,(p-.7)/.15)},
p=>{tx('Orçamento sem resposta',18,52,12,ink,700);const d=Math.min(3,1+Math.floor(p*6));for(let i=1;i<=3;i++){rr(18+(i-1)*70,66,62,30,6,i<=d?'#152c4a':'#1f2630',i===d?blue:line);tx('dia '+i,49+(i-1)*70,81,11,i<=d?blue:soft,700,'center')}const k=E((p-.55)/.18);x.globalAlpha=k;rr(18,108+(1-k)*8,204,28,7,'#232b36');tx('Lembrete preparado',30,122+(1-k)*8,11,ink);x.globalAlpha=1;tick(206,122,8,(p-.75)/.15)},
p=>{tx('Vence amanhã',18,52,11,soft);tx('R$ 000,00',18,74,21,ink,800);rr(160,60,62,22,11,p<.62?'#3a2c0c':'#10321f');tx(p<.62?'a aprovar':'enviado',191,71.5,10,p<.62?'#ffcf6e':'#6fdc9f',700,'center');const press=p>.5&&p<.6?2:0;rr(18+press,102+press,204-2*press,32-2*press,7,p<.62?blue:'#232b36');tx(p<.62?'Aprovar aviso':'Aviso enviado',120,118,11.5,p<.62?'#fff':soft,700,'center');if(p>.45&&p<.65){x.beginPath();x.arc(150,118,6+(p-.45)*90,0,7);x.strokeStyle='rgba(31,111,214,'+(1-(p-.45)*5)+')';x.lineWidth=2;x.stroke()}},
p=>{[.45,.62,.5,.78,.66,.95].forEach((v,i)=>{const k=E((p-.12-i*.07)/.2),h=68*v*k;rr(22+i*34,116-h,22,h,4,i===5?blue:'#2c4a72')});rr(18,116,204,1,0,line);tx(p<.7?'Reunindo números':'Resumo pronto',18,133,11,ink,700);tick(218,133,8,(p-.7)/.15)},
p=>{[['scan_0042.pdf','Contrato.pdf'],['IMG_881.jpg','Comprovante.jpg'],['doc(3).pdf','Nota fiscal.pdf']].forEach(([a,b],i)=>{const y=48+i*28,k=(p-.2-i*.17)/.12,done=k>.5;rr(18,y-9,15,19,3,done?blue:'#3a4452');x.save();x.globalAlpha=k>0&&k<1?Math.abs(k-.5)*2:1;tx(done?b:a,42,y,11.5,done?ink:soft,done?700:600);x.restore();tick(214,y,7,k-.5)});tx('Nomeados e guardados',18,136,10.5,soft)},
p=>{[['Nome','Empresa exemplo',.08],['Cidade','Jequié',.28]].forEach(([l,v,a],i)=>{const y=44+i*30;rr(18,y,204,24,6,'#1f2630',line);tx(l,26,y+12,9.5,soft,700);tx(v.slice(0,Math.round(v.length*clamp((p-a)/.18,0,1))),82,y+12,11,ink)});['CRM','Financeiro'].forEach((n,i)=>{const X=18+i*106,on=p>.62+i*.1;rr(X,112,98,28,7,on?'#10321f':'#1f2630',on?'#1f9d63':line);tx(n,X+12,126,11,ink,700);tick(X+82,126,7,(p-.62-i*.1)/.12)})}
];
const card=(i,R,p,a)=>{x.save();x.globalAlpha=a;x.translate(R.x,R.y+(1-a)*24);x.scale(R.s,R.s);x.shadowColor='rgba(0,0,0,.45)';x.shadowBlur=30;x.shadowOffsetY=14;rr(0,0,240,150,8,'#171c23');x.shadowColor='transparent';rr(0,0,240,150,8,null,'#36414f');rr(14,13,8,8,2,blue);tx(NAMES[i],30,17.5,12.5,ink,800);rr(14,32,212,1,0,line);UI[i](p);x.restore()};
let R=60,cx=0,cy=0;
const slots=()=>{if(mob){const s=(W-30)/2/240;return[{x:10,y:H-150*s-8,s},{x:W-10-240*s,y:H-150*s-8,s}]}const s=Math.min(1.12,(W-18)/2/240);return[{x:W/2-240*s-9,y:H*.64,s},{x:W/2+9,y:H*.71,s}]};
const idle=pos=>{const u=(pos-3.5)/3.5,back=pos%2===0?0:1;return[cx+u*R*(mob?2.5:2.55),cy+R*(1.75+(1-u*u)*.85-back*.25)]};
/* estado */
const blocks=[...document.querySelectorAll('.routines .block')];let act=[],start=0,prev=[],reach=Array(8).fill(0),look=[0,0],mx=0,my=0,shown=0,seen=true,last=0,now=0;
const goal=Array.from({length:8},()=>[0,0]);
function draw(t,dt){x.clearRect(0,0,W,H);if(!W)return;
R=mob?Math.min(W*.13,H*.14):Math.min(W*.155,H*.12);cx=W/2;cy=(act.length?H*(mob?.27:.31):H*(mob?.4:.4))+(calm?0:Math.sin(t*.001)*R*.07);
shown=calm?cy:shown?shown+(cy-shown)*.09:cy;cy=shown;
octo.set({R,cx,cy,calm,idle});const{path,arm,head}=octo;
const S=slots(),el=calm?99:(t-start)/1000,pose=[],front=[];
NAMES.forEach((n,i)=>{const k=act.indexOf(i),pos=POS[i];if(k>=0){const r=S[k];goal[i]=[r.x+240*r.s*(k?.6:.72),r.y-R*.2]}});
/* braços livres: os que não têm tarefa ficam recolhidos ao fundo */
const used={};act.forEach(i=>used[POS[i]]=i);
for(const pos of[0,2,4,6,1,3,5,7]){const i=used[pos],on=i!==undefined,key=pos;const want=on?1:0;reach[key]=calm?want:reach[key]+(want-reach[key])*.075;const T=on?goal[i]:(front[pos]||idle(pos));if(on)front[pos]=goal[i];pose.push([pos,on,path(pos,on?goal[i]:idle(pos),on?E(reach[key]):0,t),i])}
/* cartões */
act.forEach((i,k)=>{const a=calm?1:E((el-.15-k*.35)/.5),cyc=calm?1:clamp(((el-1-k*.6)%7)/4.6,0,1);if(a>0)card(i,S[k],el<1+k*.6?0:cyc,a)});
pose.filter(p=>!p[1]).forEach(p=>arm(p[2],p[0],0,true,-1));
const target=act.length?S[el%3.4<1.7?0:act.length-1]:null;const lx=target?(target.x+120*target.s-cx)/(W*.3):mx,ly=target?1:my;look=[look[0]+(clamp(lx,-1,1)-look[0])*.08,look[1]+(ly-look[1])*.08];
head(t,look);
pose.filter(p=>p[1]).forEach(p=>{const k=act.indexOf(p[3]),ph=calm?-1:((el-.55-k*.6)%7)/.55;arm(p[2],p[0],1,false,el>.55+k*.6?ph:-1)});
/* sem tarefa: todos os braços na frente, segurando a rotina */
if(!act.length){pose.forEach(p=>arm(p[2],p[0],0,p[0]%2===1,-1));head(t,look);}
}
const size=()=>{W=c.clientWidth;H=c.clientHeight;mob=matchMedia('(max-width:860px)').matches;const d=Math.min(devicePixelRatio||1,2);c.width=W*d;c.height=H*d;x.setTransform(d,0,0,d,0,0);shown=0;draw(now||performance.now())};
const pick=()=>{const line=innerHeight*(mob?.78:.5);let cur=blocks[0];for(const b of blocks)if(b.getBoundingClientRect().top<line)cur=b;const a=(cur.dataset.arms||'').split(',').filter(Boolean).map(n=>NAMES.indexOf(n));
if(a.join()!==act.join()){act=a;start=performance.now();reach.fill(0);if(calm)draw(0)}};
addEventListener('scroll',pick,{passive:true});
addEventListener('pointermove',e=>{const r=c.getBoundingClientRect();mx=clamp((e.clientX-r.left-r.width/2)/300,-1,1);my=clamp((e.clientY-r.top-r.height*.4)/300,-1,1)},{passive:true});
new IntersectionObserver(e=>seen=e[0].isIntersecting).observe(c);new ResizeObserver(size).observe(c);
const loop=t=>{requestAnimationFrame(loop);if(!seen||t-last<30)return;last=now=t;draw(t)};
document.fonts.ready.then(()=>{size();pick();if(!calm)requestAnimationFrame(loop)});
/* títulos que se decodificam */
if(!calm&&'IntersectionObserver' in window){const G='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const prep=h=>{const t=h.textContent;h.setAttribute('aria-label',t);h.textContent='';t.split(' ').forEach((w,i)=>{if(i)h.append(' ');const s=document.createElement('span');s.className='wd';s.setAttribute('aria-hidden','true');for(const ch of w){const e=document.createElement('span');e.className='ch';e.textContent=ch;e.dataset.c=ch;s.append(e)}h.append(s)})};
const run=h=>{const all=[...h.querySelectorAll('.ch')],t0=performance.now();let prevT=0;const f=t=>{const p=(t-t0)/1100;if(t-prevT>45||p>=1){prevT=t;all.forEach((e,i)=>{const done=p>=1||i/all.length<p*1.15-.15;e.dataset.c=done||/[^A-Za-zÀ-ú]/.test(e.textContent)?e.textContent:G[Math.random()*G.length|0];e.classList.toggle('x',!done)})}if(p<1)requestAnimationFrame(f)};requestAnimationFrame(f)};
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){run(e.target);io.unobserve(e.target)}}),{threshold:.6});
document.querySelectorAll('[data-scramble]').forEach(h=>{prep(h);io.observe(h)})}
})();
