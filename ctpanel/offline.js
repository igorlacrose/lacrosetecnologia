/* LKZ ADM · Cadastro sem internet: só grava. Não lê nem mostra nenhum cliente. */
(function(){
'use strict';
const $=id=>document.getElementById(id),form=$('novo'),aviso=$('aviso'),botao=$('salvar');
async function contagem(){
  const n=await window.LKZFila.contar();
  $('pendentes').textContent=n?n+' cadastro(s) aguardando envio neste aparelho.':'Nenhum cadastro aguardando envio.';
}
const rede=()=>{$('rede').textContent=navigator.onLine?'Há conexão. Abra o painel e entre para enviar.':'Sem internet. O cadastro fica guardado neste aparelho.'};
form.onsubmit=async e=>{
  e.preventDefault();
  const v=n=>form.elements[n].value.trim();
  const d={p_company:v('empresa'),p_name:v('nome'),p_segment:v('segmento'),p_email:v('email').toLowerCase(),p_phone:v('telefone'),p_city:v('cidade'),p_state:v('uf').toUpperCase()};
  // As mesmas regras do servidor, para o erro aparecer agora e não só no envio.
  const erro=d.p_name.length<2&&d.p_company.length<2?'Informe o nome ou a empresa.'
    :d.p_email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.p_email)?'E-mail inválido.'
    :d.p_phone&&!/^[+0-9(). -]+$/.test(d.p_phone)?'Telefone: use só números, espaços e ( ) - +.'
    :d.p_state&&!/^[A-Z]{2}$/.test(d.p_state)?'UF deve ter 2 letras.':'';
  if(erro){aviso.className='down';aviso.textContent=erro;return}
  botao.disabled=true;
  try{await window.LKZFila.adicionar(d);form.reset();aviso.className='up';aviso.textContent='Guardado. Será enviado quando você entrar no painel com internet.';await contagem()}
  catch(err){aviso.className='down';aviso.textContent=err.message||'Este aparelho não permitiu guardar o cadastro.'}
  finally{botao.disabled=false}
};
addEventListener('online',rede);addEventListener('offline',rede);
rede();contagem().catch(()=>{aviso.className='down';aviso.textContent='Este navegador não permite guardar cadastros.';botao.disabled=true});
})();
