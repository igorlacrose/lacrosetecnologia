(()=>{
'use strict';
const URLC='https://lacrosetecnologia.com.br/card/';
const $=id=>document.getElementById(id);
let tm;
const toast=m=>{const t=$('toast');t.textContent=m;t.classList.add('on');clearTimeout(tm);tm=setTimeout(()=>t.classList.remove('on'),2600)};
const vcf=['BEGIN:VCARD','VERSION:3.0','N:Lacrose;Igor;;;','FN:Igor Lacrose','ORG:Lacrose Tecnologia','TITLE:Consultor de tecnologia e empresário','TEL;TYPE=WORK,VOICE:+5573981097097','TEL;TYPE=WORK,VOICE:+5573982455573','URL:'+URLC,'ADR;TYPE=WORK:;;;Jequié;BA;;Brasil','NOTE:Sites\\, sistemas e automação com IA.','END:VCARD',''].join('\r\n');
$('vcfBtn').addEventListener('click',()=>{
  const href=URL.createObjectURL(new Blob([vcf],{type:'text/vcard;charset=utf-8'}));
  const a=document.createElement('a');a.href=href;a.download='Igor-Lacrose.vcf';document.body.appendChild(a);a.click();document.body.removeChild(a);
  setTimeout(()=>URL.revokeObjectURL(href),1500);
  toast('Contato pronto para salvar.');
});
$('shareBtn').addEventListener('click',async()=>{
  try{if(navigator.share){await navigator.share({title:'Igor Lacrose — Lacrose Tecnologia',url:URLC});return;}}catch(e){if(e&&e.name==='AbortError')return;}
  try{await navigator.clipboard.writeText(URLC);toast('Link do cartão copiado.');}catch{toast(URLC);}
});
$('qrBtn').addEventListener('click',()=>$('dl').showModal());
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('/card/sw.js',{scope:'/card/',updateViaCache:'none'}).then(r=>r.update()).catch(()=>{});

/* polvo */
const c=$('c'),x=c&&c.getContext&&c.getContext('2d');
if(!x||!window.LKZOcto)return;
const calm=matchMedia('(prefers-reduced-motion: reduce)').matches,o=window.LKZOcto(x);
const R=46,H=232,cy=92;let W=0,cx=0,look=[0,0],tx=0,ty=0,last=0,seen=true;
const idle=p=>{const u=(p-3.5)/3.5;return[cx+u*R*3.1,cy+R*(1.55+(1-u*u)*.95-(p%2)*.3)]};
const draw=t=>{
  x.clearRect(0,0,W,H);o.set({R,cx,cy,calm,idle});
  const boot=calm?1:Math.min(1,t/1400);x.globalAlpha=boot*boot*(3-2*boot);
  look=[look[0]+(tx-look[0])*.08,look[1]+(ty-look[1])*.08];
  for(const p of[0,2,4,6,1,3,5,7])o.arm(o.path(p,idle(p),0,t),p,p%2===1,p%2===0,calm?-1:(t-1500-p*420)%3400/700);
  o.head(t,look);x.globalAlpha=1;
};
const size=()=>{W=c.clientWidth;const d=Math.min(devicePixelRatio||1,2);c.width=W*d;c.height=H*d;x.setTransform(d,0,0,d,0,0);cx=W/2;draw(calm?900:performance.now())};
new ResizeObserver(size).observe(c);new IntersectionObserver(v=>seen=v[0].isIntersecting).observe(c);
const loop=t=>{requestAnimationFrame(loop);if(!seen||t-last<33)return;last=t;draw(t)};
if(!calm)requestAnimationFrame(loop);
addEventListener('pointermove',e=>{tx=Math.max(-1,Math.min(1,(e.clientX-innerWidth/2)/200));ty=Math.max(-1,Math.min(1,(e.clientY-200)/300))},{passive:true});
const h=$('nm');
if(!calm){
  const name=h.textContent,G='ABCDEFGHJKLMNPRSTUVXZ0123456789',t0=performance.now();h.setAttribute('aria-label',name);
  const step=()=>{const p=(performance.now()-t0)/900;h.textContent=[...name].map((ch,i)=>ch===' '||p>=1||i/name.length<p?ch:G[Math.random()*G.length|0]).join('');if(p<1)setTimeout(step,55)};
  step();
}
})();
