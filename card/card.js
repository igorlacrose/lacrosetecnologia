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
})();
