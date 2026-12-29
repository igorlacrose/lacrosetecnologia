/* LKZ ADM · Cadastro e liberação de acesso do LKZ FluX. Quem decide é a função painel-acesso (MFA no servidor).
 * O painel não vê nem define senhas: o cliente recebe um link e cria a própria. Nada é guardado no navegador. */
(function(){
'use strict';
const URL_ACESSO='https://yfhzzqtojoldvjrztqxz.supabase.co/functions/v1/painel-acesso';
const URL_ASSINAR='https://flux.lacrosetecnologia.com.br/assinar.html';
const ERROS={acesso:'Acesso negado: entre novamente com o MFA.',email:'E-mail inválido.',nome:'Informe o nome do cliente.',data:'Data inválida ou no passado.',
  pagante:'Esse cliente já tem assinatura paga. Nada foi alterado.',nao_cortesia:'Só é possível bloquear cortesias. Nada foi alterado.',
  sem_acesso:'Esse e-mail não tem acesso ativo no FluX.',limite:'Muitas ações na última hora. Aguarde e tente de novo.',indisponivel:'Envio de e-mail indisponível no FluX.'};

function node(tag,cls,value){
  const n=document.createElement(tag);
  if(cls)n.className=cls;
  if(value!==undefined)n.textContent=String(value);
  return n;
}
function botao(texto,cls,acao){const b=node('button',cls,texto);b.type='button';b.onclick=acao;return b}

async function enviar(sb,corpo,fetcher=window.fetch.bind(window)){
  const {data:{session}}=await sb.auth.getSession();
  if(!session?.access_token)throw new Error('Sessão encerrada. Entre novamente.');
  let r;
  try{
    r=await fetcher(URL_ACESSO,{method:'POST',headers:{authorization:'Bearer '+session.access_token,'content-type':'application/json'},body:JSON.stringify(corpo),
      cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000)});
  }catch{throw new Error('Sem resposta do FluX. Atualize a lista antes de repetir: a ação pode ter sido feita.')}
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(ERROS[d.error]||'O FluX não concluiu a ação. Atualize a lista antes de repetir.');
  return d;
}
const avisoEmail=d=>d.email_enviado?' E-mail com o link enviado.':' Atenção: o e-mail não saiu. Use "Reenviar link".';

// Barra com o botão "Novo cliente" e o formulário.
function barra({sb,recarregar}){
  const caixa=node('div','cc-novo'),status=node('p','cc-aviso');status.hidden=true;status.setAttribute('role','status');
  const form=node('form','cc-form');form.hidden=true;form.autocomplete='off';
  const campo=(rotulo,el)=>{const l=node('label','',rotulo);l.append(el);form.append(l);return l};
  const entrada=(tipo,max)=>{const i=node('input');i.type=tipo;if(max)i.maxLength=max;return i};
  const escolha=opcoes=>{const s=node('select');for(const [v,t,off] of opcoes){const o=node('option','',t);o.value=v;o.disabled=Boolean(off);s.append(o)}return s};
  const produto=escolha([['flux','LKZ FluX'],['liberty','LibertyOS (em breve)',true],['barber','BarbarOS (em breve)',true],['escala','LKZ Escala (em breve)',true]]);
  const tipo=escolha([['cortesia','Cortesia (sem cobrança)'],['pago','Assinatura paga']]);
  const nome=entrada('text',120),email=entrada('email',200),ate=entrada('date');
  nome.required=true;email.required=true;
  const prazo=escolha([['','Sem prazo'],['30','30 dias'],['365','1 ano'],['data','Até uma data']]);
  campo('Produto',produto);campo('Tipo de acesso',tipo);
  const lNome=campo('Nome do cliente',nome),lEmail=campo('E-mail do cliente',email),lPrazo=campo('Validade',prazo),lData=campo('Data final',ate);
  const pago=node('div','cc-pago');
  const link=node('input');link.readOnly=true;link.value=URL_ASSINAR;link.setAttribute('aria-label','Link de assinatura');
  pago.append(node('p','cc-nota','O cliente paga por Pix na própria página do FluX e o acesso libera sozinho. O painel não cria cobranças.'),link,
    botao('Copiar link','cc-imprimir',async e=>{try{await navigator.clipboard.writeText(URL_ASSINAR);e.target.textContent='Link copiado'}catch{link.select()}}));
  const salvar=node('button','cta','Liberar acesso');salvar.type='submit';
  form.append(pago,salvar);
  const ajustar=()=>{
    const cortesia=tipo.value==='cortesia';
    for(const l of [lNome,lEmail,lPrazo,salvar])l.hidden=!cortesia;
    lData.hidden=!cortesia||prazo.value!=='data';pago.hidden=cortesia;
    nome.required=email.required=cortesia;ate.required=cortesia&&prazo.value==='data';
  };
  tipo.onchange=prazo.onchange=ajustar;ajustar();
  form.onsubmit=async e=>{
    e.preventDefault();
    let fim=null;
    if(prazo.value==='data')fim=ate.value;
    else if(prazo.value)fim=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date(Date.now()+Number(prazo.value)*86400000));
    if(!window.confirm('Liberar o LKZ FluX como cortesia para '+email.value.trim()+(fim?' até '+fim.split('-').reverse().join('/'):' sem prazo')+'?'))return;
    salvar.disabled=true;status.hidden=false;status.classList.remove('cc-erro');status.textContent='Liberando…';
    try{
      const d=await enviar(sb,{acao:'cortesia',nome:nome.value,email:email.value,ate:fim});
      recarregar('Acesso liberado.'+avisoEmail(d));
    }catch(erro){status.textContent=erro.message;status.classList.add('cc-erro');salvar.disabled=false}
  };
  const abrir=botao('Novo cliente','cta',()=>{form.hidden=!form.hidden;abrir.setAttribute('aria-expanded',String(!form.hidden))});
  abrir.setAttribute('aria-expanded','false');
  caixa.append(abrir,form,status);
  return caixa;
}

// Ações por linha. Assinatura paga só pode receber o link de senha de novo.
function acoes(cliente,{sb,recarregar}){
  const caixa=node('div','cc-acoes');
  if(!cliente.email)return caixa;
  const fazer=(acao,pergunta,feito)=>async e=>{
    if(!window.confirm(pergunta))return;
    e.target.disabled=true;
    try{const d=await enviar(sb,{acao,email:cliente.email});recarregar(feito+(acao==='reenviar'?avisoEmail(d):''))}
    catch(erro){window.alert(erro.message);e.target.disabled=false}
  };
  if(cliente.situacao!=='bloqueado')caixa.append(botao('Reenviar link','cc-mini',fazer('reenviar','Enviar um novo link de senha para '+cliente.email+'?','Feito.')));
  if(cliente.assinatura==='cortesia'&&cliente.situacao!=='bloqueado')
    caixa.append(botao('Bloquear','cc-mini perigo',fazer('revogar','Bloquear a cortesia de '+cliente.email+'? Os dados do cliente não são apagados.','Cortesia bloqueada.')));
  return caixa;
}
window.LKZAcessos={barra,acoes,enviar};
})();
