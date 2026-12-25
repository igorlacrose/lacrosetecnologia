/* Polvo robótico da Lacrose Tecnologia: desenho em canvas 2D, sem bibliotecas. */
window.LKZOcto=function(x){
'use strict';
const L=(a,b,k)=>a+(b-a)*k,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
let R=40,cx=0,cy=0,calm=false,idle=()=>[0,0];
const SEG=44;
function path(pos,T,reach,t){const u=(pos-3.5)/3.5,dir=u<0?-1:1,P0=[cx+u*R*.62,cy+R*.5],I=idle(pos),P3=[L(I[0],T[0],reach),L(I[1],T[1],reach)];
const wob=calm?0:Math.sin(t*.0014+pos*1.9)*R*.16*(1-reach*.6),dy=P3[1]-P0[1];
const P1=[P0[0]+u*R*.55+wob,P0[1]+Math.max(R*.7,dy*.55)],P2=[P3[0]+dir*R*L(.55,.12,reach)-wob,P3[1]-Math.max(R*.15,dy*L(.05,.45,reach))];
const pts=[];for(let k=0;k<=30;k++){const s=k/30,m=1-s;pts.push([0,1].map(j=>m*m*m*P0[j]+3*m*m*s*P1[j]+3*m*s*s*P2[j]+s*s*s*P3[j]))}
/* ponta enrolada */
let ang=Math.atan2(P3[1]-P2[1],P3[0]-P2[0]),px=P3[0],py=P3[1];const cl=R*L(.8,.12,reach)/(SEG-30),turn=dir*-1*L(.26,.05,reach);
for(let k=1;k<=SEG-30;k++){ang+=turn*(.55+k/14)+(calm?0:Math.sin(t*.002+pos)*.02);px+=Math.cos(ang)*cl;py+=Math.sin(ang)*cl;pts.push([px,py])}
return pts}
const poly=(p,f,st,lw=1)=>{x.beginPath();p.forEach((q,i)=>i?x.lineTo(...q):x.moveTo(...q));x.closePath();if(f){x.fillStyle=f;x.fill()}if(st){x.strokeStyle=st;x.lineWidth=lw;x.stroke()}};
const stroke=(p,col,w)=>{x.beginPath();p.forEach((q,i)=>i?x.lineTo(...q):x.moveTo(...q));x.strokeStyle=col;x.lineWidth=w;x.lineCap='round';x.lineJoin='round';x.stroke()};
const glowDot=(X,Y,r,a=1)=>{const g=x.createRadialGradient(X,Y,0,X,Y,r);g.addColorStop(0,'rgba(190,230,255,'+a+')');g.addColorStop(.3,'rgba(63,160,255,'+.7*a+')');g.addColorStop(1,'rgba(47,134,238,0)');x.fillStyle=g;x.beginPath();x.arc(X,Y,r,0,7);x.fill()};
/* braço articulado: segmentos de carapaça sobre um cabo luminoso */
function arm(pts,pos,on,back,pulse){
const len=[0];for(let k=1;k<pts.length;k++)len.push(len[k-1]+Math.hypot(pts[k][0]-pts[k-1][0],pts[k][1]-pts[k-1][1]));const T=len[len.length-1]||1;
const at=d=>{let k=1;while(k<len.length-1&&len[k]<d)k++;const f=clamp((d-len[k-1])/((len[k]-len[k-1])||1),0,1),a=pts[k-1],b=pts[k],an=Math.atan2(b[1]-a[1],b[0]-a[0]);return[L(a[0],b[0],f),L(a[1],b[1],f),an]};
stroke(pts,back?'#1f5590':on?'#3fa0ff':'#2568b8',R*(on?.07:.05));
let d=R*.05,n=0;while(d<T-R*.18){const s=d/T,w=R*(.23*Math.pow(1-s,1.05)+.045),h=Math.max(R*.075,w*1.05),[X,Y,an]=at(d+h/2),co=Math.cos(an),si=Math.sin(an),P=(u,v)=>[X+co*u-si*v,Y+si*u+co*v];
const g=x.createLinearGradient(...P(0,-w),...P(0,w));const c3=back?['#44536a','#2a3546','#19212d']:['#7c8ba3','#3b475a','#1d2531'];g.addColorStop(0,c3[0]);g.addColorStop(.42,c3[1]);g.addColorStop(1,c3[2]);
poly([P(-h*.46,-w*.82),P(-h*.2,-w),P(h*.36,-w*.86),P(h*.46,0),P(h*.36,w*.86),P(-h*.2,w),P(-h*.46,w*.82),P(-h*.3,0)],g,back?'#0b0f15':'#0c1119',1);
if(!back){stroke([P(-h*.18,-w*.9),P(h*.3,-w*.78)],'rgba(214,228,250,.55)',1);if(on&&n%2===0){stroke([P(-h*.08,0),P(h*.22,0)],'#6fbcff',Math.max(1.4,w*.16))}}
d+=h*1.06;n++}
/* conector na ponta */
const[X,Y,an]=at(T-R*.04),co=Math.cos(an),si=Math.sin(an),P=(u,v)=>[X+co*u-si*v,Y+si*u+co*v],q=R*.085;
for(const s of[-1,1])stroke([P(-q*1.2,s*q*.45),P(0,s*q*.95),P(q*.9,s*q*.3)],back?'#3a4658':'#a9b8cf',Math.max(1.6,R*.035));
glowDot(...P(0,0),R*(on?.24:.13),back?.5:1);
if(pulse>=0&&pulse<=1){const[u,v]=at(pulse*T);glowDot(u,v,R*.42)}}
/* cabeça: carapaça facetada com visor */
function head(t,look){x.save();x.translate(cx,cy+(calm?0:Math.sin(t*.0018)*R*.015));const S=(a)=>a.map(([u,v])=>[u*R,v*R]),M=(a)=>S(a.map(([u,v])=>[-u,v]));
const out=[[0,-1.72],[.5,-1.6],[.9,-1.22],[1.08,-.66],[1,-.05],[.82,.4],[.62,.72],[.26,.9],[0,.94]];
const full=S(out).concat(M(out.slice(1,-1)).reverse());
let g=x.createLinearGradient(-R*1.1,-R*1.5,R*1.1,R*.8);g.addColorStop(0,'#59687f');g.addColorStop(.4,'#2b3545');g.addColorStop(1,'#131a24');poly(full,g,'#7d8da8',1.2);
g=x.createLinearGradient(0,-R*1.7,0,-R*.3);g.addColorStop(0,'#74849d');g.addColorStop(1,'#2a3443');poly(S([[0,-1.66],[.4,-1.5],[.56,-1.02],[.34,-.46],[0,-.36],[-.34,-.46],[-.56,-1.02],[-.4,-1.5]]),g,'#0d121a',1.4);
for(const m of[1,-1]){const F=a=>S(a.map(([u,v])=>[u*m,v]));poly(F([[.66,-1.3],[.9,-1.08],[1,-.62],[.76,-.44],[.54,-.98]]),'#1a222e','#48566c');poly(F([[.93,.0],[.76,.38],[.56,.66],[.42,.42],[.56,.14]]),'#171e29','#48566c');stroke(F([[.72,-1.16],[.86,-.66]]),'#3fa0ff',R*.035)}
stroke(S([[0,-1.56],[0,-.72]]),'#3fa0ff',R*.045);glowDot(0,-R*.56,R*.16);
/* visor */
poly(S([[-.86,-.22],[-.3,-.14],[0,-.04],[.3,-.14],[.86,-.22],[.74,.12],[.34,.24],[0,.3],[-.34,.24],[-.74,.12]]),'#05080d','#8293ae',1.2);
for(const m of[1,-1]){const ox=look[0]*R*.05,oy=look[1]*R*.03,e=[[.66*m,-.08],[.2*m,.03],[.24*m,.12],[.62*m,.04]].map(([u,v])=>[u*R+ox,v*R+oy]);x.save();x.shadowColor='#3fa0ff';x.shadowBlur=R*.35;poly(e,'#8fd0ff');x.restore()}
for(const v of[.46,.57,.68])stroke(S([[-.2+v*.12,v],[.2-v*.12,v]]),'#0a0f16',R*.035);
x.restore()}

return{path,arm,head,set(o){({R,cx,cy,calm,idle}=o)}};
};
