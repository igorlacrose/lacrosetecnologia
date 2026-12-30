/* LKZ ADM · Fila de cadastros feitos sem internet. Fica cifrada neste aparelho e some depois de enviada.
 * A chave não pode ser exportada pelo navegador. Isso não protege um aparelho desbloqueado com código malicioso. */
(function(){
'use strict';
const BANCO='lkz-adm-fila',LIMITE=100;
const pedir=r=>new Promise((ok,falha)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>falha(r.error)});
function abrir(){
  const r=indexedDB.open(BANCO,1);
  r.onupgradeneeded=()=>{r.result.createObjectStore('fila',{keyPath:'id'});r.result.createObjectStore('chave')};
  return pedir(r);
}
async function usar(loja,modo,acao){
  const db=await abrir();
  try{
    const tx=db.transaction(loja,modo),fim=new Promise((ok,falha)=>{tx.oncomplete=ok;tx.onabort=tx.onerror=()=>falha(tx.error)});
    const [valor]=await Promise.all([pedir(acao(tx.objectStore(loja))),fim]);
    return valor;
  }finally{db.close()}
}
async function chave(){
  const atual=await usar('chave','readonly',s=>s.get('aes'));
  if(atual)return atual;
  const nova=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  // add falha se outra aba criou primeiro: vale a que já está gravada.
  try{await usar('chave','readwrite',s=>s.add(nova,'aes'));return nova}catch{return usar('chave','readonly',s=>s.get('aes'))}
}
const contar=()=>usar('fila','readonly',s=>s.count());
async function adicionar(dados){
  if(await contar()>=LIMITE)throw new Error('A fila do aparelho está cheia. Conecte-se e envie os cadastros.');
  const id=crypto.randomUUID(),iv=crypto.getRandomValues(new Uint8Array(12)),k=await chave();
  const cifra=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,new TextEncoder().encode(JSON.stringify(dados)));
  await usar('fila','readwrite',s=>s.add({id,iv,cifra,criado:Date.now()}));
  return id;
}
async function listar(){
  const itens=await usar('fila','readonly',s=>s.getAll());
  if(!itens.length)return[];
  const k=await chave(),saida=[];
  for(const x of itens.sort((a,b)=>a.criado-b.criado)){
    try{saida.push({id:x.id,dados:JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:x.iv},k,x.cifra)))})}
    catch{saida.push({id:x.id,dados:null})}
  }
  return saida;
}
const remover=id=>usar('fila','readwrite',s=>s.delete(id));
window.LKZFila={adicionar,contar,listar,remover};
})();
