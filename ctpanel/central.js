/* LKZ ADM · Central de comando (LKZ FluX). Login + MFA no servidor.
 * Sessão só em memória; fica no aparelho por até 5 dias apenas se o dono marcar "Manter conectado".
 * Telas montadas sem HTML por texto. Nada aqui movimenta dinheiro. */
(function(){
'use strict';
const LIMITE_SESSAO=5*24*60*60*1000; // contado do código MFA; o servidor também encerra (cron no banco)
const LEMBRAR='lkz-adm-lembrar',CHAVE_SESSAO='lkz-adm-sessao';
let lembrar=false;
try{lembrar=localStorage.getItem(LEMBRAR)==='1'}catch{/* sem armazenamento: só memória */}
const memoria=new Map();
const armazem={
  getItem:k=>{if(lembrar){try{return localStorage.getItem(k)}catch{/* cai na memória */}}return memoria.get(k)??null},
  setItem:(k,v)=>{if(lembrar){try{localStorage.setItem(k,v);return}catch{/* cai na memória */}}memoria.set(k,v)},
  removeItem:k=>{memoria.delete(k);try{localStorage.removeItem(k)}catch{/* nada guardado */}}
};
const sb=window.supabase.createClient('https://icrtewhazpfauuroswri.supabase.co','sb_publishable_6PdAW2f-dpXhsaZXI0lyBg_PcGtuWgs',{auth:{persistSession:true,storage:armazem,storageKey:CHAVE_SESSAO,autoRefreshToken:true,detectSessionInUrl:false}});
const ADMIN_IDLE_MS=30*60*1000;
const URL_ASSINAR='https://flux.lacrosetecnologia.com.br/assinar.html';
const C=window.LKZCalculos;
const $=id=>document.getElementById(id);
const PLANOS={mensal:'Mensal',anual:'Anual',cortesia:'Cortesia'};
const SITUACOES={ativo:['ok','Ativo'],vencido:['warn','Vencido'],bloqueado:['nd','Bloqueado']};
const NOMES_MES=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
const TELAS={geral:'Visão consolidada',clientes:'Clientes',dre:'DRE gerencial',financeiro:'Financeiro',rel:'Relatórios',fontes:'Fontes de dados',flux:'LKZ FluX'};
const CHAVES={geral:'receita faturamento grafico saude atencao atraso indicadores resumo inicio painel',clientes:'cadastro cadastrar assinante assinatura plano acesso cortesia vencimento',
  dre:'resultado lucro prejuizo margem impostos custos demonstrativo',financeiro:'contas a pagar receber boleto despesas gasto dinheiro saldo extrato pessoal empresa imposto marketing',rel:'exportar pdf imprimir resumo',
  fontes:'integracoes asaas banco configuracao',flux:'financas assinatura pix produto'};

let user=null,factorId=null,challengeId=null,ultimaAcao=0,relogio=null,expira=0;
let dados={flux:null,erro:'',lanc:null,consultando:true,cadastro:null,minutas:null,catalogo:[]},rota='geral',periodo=1,filtro='',chip='todos',carga=0;
let oculto=false;
try{oculto=localStorage.getItem('lkz-adm-ocultar-valores')==='1'}catch{/* preferência opcional */}

function h(tag,attrs,...filhos){
  const n=document.createElement(tag);
  for(const [k,v] of Object.entries(attrs||{})){
    if(v===false||v===null||v===undefined)continue;
    if(k.startsWith('on'))n[k]=v;else if(k==='class')n.className=v;else if(k in n&&k!=='list')n[k]=v;else n.setAttribute(k,v);
  }
  n.append(...filhos.flat().filter(x=>x!==null&&x!==undefined&&x!==false));
  return n;
}
function s(tag,attrs,texto){
  const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs||{}))n.setAttribute(k,v);
  if(texto!==undefined)n.textContent=texto;
  return n;
}
const hoje=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date());
const brl=v=>v===null||v===undefined?'sem dados':oculto?'R$ ••••':Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const pct=v=>v===null?'sem dados':(v*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%';
const dataBR=d=>!d?'—':d.startsWith('2099')?'sem prazo':d.split('-').reverse().join('/');
const semAcento=t=>String(t??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const selo=(c,t)=>h('span',{class:'badge '+c},t);
const FLUX='LKZ_FLUX';
const nomeSistema=c=>c===FLUX?'LKZ FluX':dados.catalogo.find(p=>p.code===c)?.name.split(' — ')[0]||c;
const reais=cents=>brl(cents===null?null:cents/100);
// A função do servidor devolve no máximo 200 minutas: chegando nisso, a lista pode estar cortada.
const minutasCompletas=()=>Array.isArray(dados.minutas)&&dados.minutas.length<200;
function clientes(){
  const contas=new Map((dados.flux?.clientes||[]).filter(c=>c.email).map(c=>[c.email.toLowerCase(),c]));
  const minutas=new Map((dados.minutas||[]).map(m=>[m.contact_id,m]));
  const linha=(k,conta)=>{
    const m=k&&minutas.get(k.id),sistemas=[...(m?.product_codes||[])];
    if(conta&&!sistemas.includes(FLUX))sistemas.unshift(FLUX);
    return{...(conta||{assinatura:null,valido_ate:null,situacao:'sem_flux'}),contato:k,conta:conta||null,
      nome:k?.person_name||k?.company_name||conta?.nome||'',empresa:k?.company_name||'',email:k?.email||conta?.email||'',telefone:k?.phone||'',
      sistemas,inativo:Boolean(k?.inactivated_at),mensal:m?m.total_monthly_cents:0,anual:m?m.total_yearly_cents:0,semMinuta:Boolean(k)&&!m&&!minutasCompletas()};
  };
  const linhas=(dados.cadastro||[]).map(k=>{const e=(k.email||'').toLowerCase(),conta=contas.get(e);if(conta)contas.delete(e);return linha(k,conta)});
  return [...linhas,...[...contas.values()].map(c=>linha(null,c)),...(dados.flux?.clientes||[]).filter(c=>!c.email).map(c=>linha(null,c))];
}
const lista=()=>C.meses(hoje(),periodo);
const temHistorico=()=>Array.isArray(dados.flux?.financeiro?.historico);

/* ---------- login, MFA e inatividade ---------- */
function mostrarLogin(texto){
  user=null;carga++;clearTimeout(relogio);
  dados={flux:null,erro:'',lanc:null,consultando:true,cadastro:null,minutas:null,catalogo:[]};filtro='';chip='todos';financeiro.limpar();bancos.limpar();
  if($('dlg').open)$('dlg').close();
  $('dlg').replaceChildren();$('view').replaceChildren();
  $('app').hidden=true;$('mfaScreen').hidden=true;$('auth').hidden=false;
  $('authMsg').textContent=texto||'';$('password').value='';
}
async function autorizado(u){
  const {data,error}=await sb.from('profiles').select('role,active').eq('id',u.id).maybeSingle();
  if(error)throw error;
  return Boolean(data&&data.active&&['master','admin'].includes(data.role));
}
async function exigirMfa(u){
  const {data:aal,error}=await sb.auth.mfa.getAuthenticatorAssuranceLevel();if(error)throw error;
  if(aal?.currentLevel==='aal2')return entrar(u);
  const {data:fatores,error:fe}=await sb.auth.mfa.listFactors();if(fe)throw fe;
  let fator=fatores?.totp?.[0];
  if(!fator){
    const {data,error:ee}=await sb.auth.mfa.enroll({factorType:'totp',friendlyName:'LKZ ADM'});if(ee)throw ee;
    fator=data;$('enroll').hidden=false;$('qr').src=data.totp?.qr_code||'';$('secret').textContent=data.totp?.secret||'';
    $('mfaIntro').textContent='Configure o autenticador e confirme o código.';
  }else $('enroll').hidden=true;
  const {data:ch,error:ce}=await sb.auth.mfa.challenge({factorId:fator.id});if(ce)throw ce;
  user=u;factorId=fator.id;challengeId=ch.id;
  $('auth').hidden=true;$('mfaScreen').hidden=false;$('code').value='';$('code').focus();
}
$('loginForm').onsubmit=async e=>{
  e.preventDefault();$('loginBtn').disabled=true;$('authMsg').textContent='';
  lembrar=$('lembrar').checked; // vale antes do login: define onde a sessão será guardada
  try{if(lembrar)localStorage.setItem(LEMBRAR,'1');else{localStorage.removeItem(LEMBRAR);localStorage.removeItem(CHAVE_SESSAO)}}catch{/* preferência opcional */}
  try{
    const {data,error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});
    if(error)throw error;
    if(!await autorizado(data.user)){await encerrar('local');throw new Error('Conta sem permissão administrativa.')}
    await exigirMfa(data.user);
  }catch(err){$('authMsg').textContent=err.message||'Falha no login.'}
  finally{$('loginBtn').disabled=false;$('password').value=''}
};
$('mfaForm').onsubmit=async e=>{
  e.preventDefault();$('mfaBtn').disabled=true;$('mfaMsg').textContent='';
  try{
    const {error}=await sb.auth.mfa.verify({factorId,challengeId,code:$('code').value.trim()});
    if(error)throw error;
    await entrar(user);
  }catch{$('mfaMsg').textContent='Código inválido ou expirado.'}
  finally{$('mfaBtn').disabled=false}
};
// Saídas automáticas encerram só este aparelho; o botão "Sair" encerra todos (serve se um aparelho sumir).
async function encerrar(escopo){
  try{await sb.auth.signOut({scope:escopo})}catch{/* a sessão local é descartada mesmo assim */}
  armazem.removeItem(CHAVE_SESSAO);
}
async function sair(texto,escopo='local'){await encerrar(escopo);mostrarLogin(texto)}
$('cancelMfa').onclick=()=>sair();
$('logout').onclick=()=>sair('','global');
// Momento do código MFA, lido do token assinado pelo servidor (não muda quando o token é renovado).
function momentoMfa(token){
  try{
    const p=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
    const t=p.aal==='aal2'&&(p.amr||[]).find(x=>String(x.method).includes('totp'));
    return t&&Number.isFinite(t.timestamp)?t.timestamp*1000:null;
  }catch{return null}
}
const vencida=()=>lembrar?Date.now()>=expira:Date.now()-ultimaAcao>=ADMIN_IDLE_MS;
const motivo=()=>lembrar?'Prazo de 5 dias encerrado. Entre novamente.':'Sessão encerrada após 30 minutos sem atividade.';
function vigiar(){
  clearTimeout(relogio);
  if(!user||$('app').hidden)return;
  if(vencida()){void sair(motivo());return}
  relogio=setTimeout(vigiar,60000);
}
function atividade(e){
  if(!user||$('app').hidden)return;
  if(vencida()){e.preventDefault();e.stopImmediatePropagation();vigiar();return}
  ultimaAcao=Date.now();
}
document.addEventListener('pointerdown',atividade,true);
document.addEventListener('keydown',atividade,true);
document.addEventListener('visibilitychange',vigiar);
async function entrar(u){
  if(lembrar){
    const {data}=await sb.auth.getSession();
    const t=momentoMfa(data?.session?.access_token||'');
    expira=t===null?0:t+LIMITE_SESSAO;
    if(expira<=Date.now())return sair('Entre novamente.');
  }
  user=u;ultimaAcao=Date.now();rota='geral';periodo=1;
  $('auth').hidden=true;$('mfaScreen').hidden=true;$('app').hidden=false;
  vigiar();desenhar();void carregar();
}
async function retomar(){
  $('lembrar').checked=lembrar;
  if(!lembrar)return;
  try{
    const {data}=await sb.auth.getSession(),token=data?.session?.access_token;
    if(!token)return;
    const t=momentoMfa(token);
    if(t===null||Date.now()>=t+LIMITE_SESSAO)return sair(t===null?'':'Prazo de 5 dias encerrado. Entre novamente.');
    const {data:atual,error}=await sb.auth.getUser();
    // Falta de rede não descarta a sessão guardada.
    if(error?.name==='AuthRetryableFetchError')throw error;
    if(error||!atual?.user||!await autorizado(atual.user))return sair('Sessão encerrada. Entre novamente.');
    await entrar(atual.user);
  }catch{mostrarLogin('Sem conexão para retomar a sessão. Recarregue quando a internet voltar.')}
}
sb.auth.onAuthStateChange(evento=>{if(evento==='SIGNED_OUT'&&user)mostrarLogin('Sessão encerrada. Entre novamente.')});

/* ---------- dados ---------- */
// Lê o cadastro inteiro: uma lista cortada faria um cliente existente parecer novo.
async function lerCadastro(){
  const todos=[];
  for(let de=0;;de+=500){
    const {data,error}=await sb.from('contacts').select('id,company_name,person_name,segment,email,phone,city,state,updated_at,inactivated_at').order('created_at',{ascending:false}).range(de,de+499);
    if(error)throw error;
    todos.push(...data);
    if(data.length<500)return todos;
  }
}
async function rpc(nome,args){
  const {data,error}=await sb.rpc(nome,args);
  if(error)throw error;
  return data;
}
async function carregar(){
  const minha=++carga;
  $('sub').textContent='Consultando…';
  const [f,d,k,m,cat]=await Promise.allSettled([window.LKZPainelFlux.buscar({sb}),window.LKZFinanceiro.ler(sb),lerCadastro(),rpc('lkz_adm_list_contract_drafts'),rpc('lkz_adm_catalog_and_contract',{p_contact:null})]);
  if(minha!==carga||!user)return; // saiu ou pediu outra atualização
  dados.flux=f.status==='fulfilled'?f.value:null;
  dados.erro=f.status==='fulfilled'?'':f.reason.message;
  dados.lanc=d.status==='fulfilled'?d.value:null;dados.consultando=false;
  dados.cadastro=k.status==='fulfilled'?k.value:null;
  dados.minutas=m.status==='fulfilled'&&Array.isArray(m.value)?m.value:null; // falha não vira lista vazia
  dados.catalogo=cat.status==='fulfilled'&&Array.isArray(cat.value?.catalog)?cat.value.catalog:[];
  desenhar();
}
$('atualizar').onclick=()=>{bancos.limpar();void carregar()};

/* ---------- peças ---------- */
const cartao=(rotulo,valor,nota)=>h('div',{class:'card k'},h('span',{},rotulo),h('b',{},valor),h('i',{class:'note'},nota));
function indicadores(t){
  const f=dados.flux?.financeiro,ok=f?.estado==='ok';
  return h('div',{class:'grid kpis'},
    cartao('Receita bruta',brl(t.bruta),t.bruta===null?'sem histórico neste período':'recebida no Asaas'),
    cartao('Receita líquida',brl(t.liquida),t.liquida===null?'—':'após tarifas'),
    cartao('Despesas',brl(t.despesas),t.despesas===null?'nenhuma da empresa paga':'da empresa, no Financeiro'),
    cartao('Resultado',brl(t.resultado),t.margem===null?'precisa de receita e despesas':'margem '+pct(t.margem)),
    cartao('Em atraso',brl(ok?f.atrasado:null),ok?f.cobrancas_atrasadas+' cobrança(s)':'—'));
}
function grafico(){
  if(!temHistorico())return h('div',{class:'card'},h('h3',{},'Receita × despesas · 12 meses'),h('p',{class:'note'},'Histórico ainda não disponível. Aparece depois que a leitura do FluX for atualizada no servidor.'));
  const gastos=despesas();
  const d=C.meses(hoje(),12).map(m=>({m,r:C.receitaDoMes(dados.flux,m).bruto,d:(gastos||[]).filter(x=>x.data.startsWith(m)).reduce((a,x)=>a+Number(x.valor),0)}));
  return barras('Receita × despesas · 12 meses',['Receita','Despesas lançadas'],d,gastos?'Despesas':null,'Empresa: recebimentos do FluX e despesas lançadas no Financeiro.');
}
// Barras de entrada e saída por mês; serve ao resultado da empresa e ao dinheiro nos bancos.
function barras(titulo,[nomeR,nomeD],d,temDespesa,nota){
  const max=Math.max(10,...d.map(x=>Math.max(x.r,x.d))),passo=Math.pow(10,Math.floor(Math.log10(max))),topo=Math.ceil(max/passo*2)/2*passo;
  // No celular o desenho é mais estreito: cabe na tela sem encolher as letras.
  const W=estreita.matches?360:720,x0=estreita.matches?44:54,y0=218,alt=200,cw=(W-x0-6)/12,bw=Math.min(18,cw/2-(estreita.matches?3:5));
  const svg=s('svg',{class:'chart',viewBox:'0 0 '+W+' 244',role:'img','aria-label':nomeR+' e '+nomeD.toLowerCase()+' por mês'});
  for(let i=0;i<=4;i++){const y=y0-alt*i/4;svg.append(s('line',{class:'grid-l',x1:x0,x2:W,y1:y,y2:y}),s('text',{x:x0-8,y:y+4,'text-anchor':'end'},oculto?'••':(topo*i/4).toLocaleString('pt-BR',{maximumFractionDigits:2})))}
  d.forEach((x,k)=>{
    const c=x0+cw*k+cw/2,rotulo=NOMES_MES[Number(x.m.slice(5))-1];
    const tip=rotulo+' '+x.m.slice(0,4)+'\n'+nomeR+' '+brl(x.r)+'\n'+(temDespesa===null?nomeD+' sem dados':temDespesa+' '+brl(x.d));
    for(const [px,v,cor] of [[c-bw-1,x.r,'rec'],[c+1,x.d,'des']]){
      const a=v/topo*alt,r=Math.min(4,a);
      svg.append(s('path',{class:'bar',style:'--i:'+k,fill:'var(--'+cor+')',d:`M${px} ${y0}V${y0-a+r}q0-${r} ${r}-${r}h${bw-2*r}q${r} 0 ${r} ${r}V${y0}Z`,'data-tip':tip}));
    }
    svg.append(s('text',{x:c,y:236,'text-anchor':'middle'},rotulo));
  });
  const marca=(cor,t)=>h('span',{},h('i',{style:'background:var(--'+cor+')'}),t);
  return h('div',{class:'card'},h('h3',{},titulo),h('div',{class:'legend'},marca('rec',nomeR),marca('des',nomeD)),h('div',{class:'scroll'},svg),h('p',{class:'note'},nota));
}
function cartaoSaude(t){
  const x=C.saude(dados.flux,t);
  return h('div',{class:'card',style:'margin-bottom:14px'},h('h3',{},'Saúde financeira · LKZ FluX'),
    h('div',{class:'health','aria-hidden':'true'},h('i',{style:'flex:1;background:var(--'+x.c+')'})),h('div',{class:'hl'},h('span',{},selo(x.c,x.s),' '+x.p)));
}
function alertas(){
  const todos=clientes(),l=C.atencao(todos,hoje()).filter(a=>!todos[a.indice].inativo),vencidas=(dados.lanc||[]).filter(x=>!x.pago_em&&x.vencimento<hoje()).length;
  return h('div',{class:'card'},h('h3',{},'Precisa da sua atenção'),
    vencidas?h('button',{class:'alert',type:'button',onclick:()=>{financeiro.abrir('resumo');ir('financeiro')}},selo('warn','Contas'),h('span',{},h('b',{},vencidas+' conta(s) vencida(s)'),h('br'),'Ver no Financeiro.')):null,
    l.length?l.map(a=>h('button',{class:'alert',type:'button',onclick:()=>ficha(a.indice)},selo('warn',a.rotulo),
      h('span',{},h('b',{},a.c.nome||a.c.email||'Sem e-mail'),h('br'),a.dias===undefined?'Venceu em '+dataBR(a.c.valido_ate)+'.':'Vence em '+a.dias+' dia(s).')))
    :vencidas?null:h('p',{class:'note'},dados.flux?'Nada pendente.':'Sem dados.'));
}
const FILTROS={todos:['Todos',c=>!c.inativo],pagantes:['Pagantes',c=>c.assinatura!=='cortesia'&&c.situacao==='ativo'],cortesias:['Cortesias',c=>c.assinatura==='cortesia'],
  vencidos:['Vencidos',c=>c.situacao==='vencido'],bloqueados:['Bloqueados',c=>c.situacao==='bloqueado'],inativos:['Inativos',c=>c.inativo]};
function visiveis(){
  const termos=semAcento(filtro).split(/\s+/).filter(Boolean);
  return clientes().map((c,i)=>[c,i]).filter(([c])=>{const alvo=semAcento([c.nome,c.empresa,c.email,c.telefone,...c.sistemas.map(nomeSistema),PLANOS[c.assinatura],SITUACOES[c.situacao]?.[1]].join(' '));
    return (chip==='inativos'?c.inativo:!c.inativo&&FILTROS[chip][1](c))&&termos.every(t=>alvo.includes(t))});
}
function exportar(){
  // Aspas em tudo e apóstrofo no início de fórmula: a planilha não executa o que veio de um cadastro.
  const cel=v=>{let t=String(v??'');if(/^[=+\-@\t\r]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"'};
  const num=c=>(c/100).toFixed(2).replace('.',',');
  const linhas=[['Nome','Empresa','E-mail','Telefone','Sistemas','Mensal','Anual','FluX','Válido até','Situação FluX'],...visiveis().map(([c])=>[c.nome,c.empresa,c.email,c.telefone,c.sistemas.map(nomeSistema).join(', '),c.semMinuta?'não carregado':num(c.mensal),c.semMinuta?'não carregado':num(c.anual),PLANOS[c.assinatura]||'',c.conta?dataBR(c.valido_ate):'',SITUACOES[c.situacao]?.[1]||''])];
  const url=URL.createObjectURL(new Blob(['\ufeff'+linhas.map(l=>l.map(cel).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  h('a',{href:url,download:'clientes-'+hoje()+'.csv'}).click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function tabelaClientes(){
  const l=visiveis();
  return h('tbody',{id:'tb'},l.length?l.map(([c,i])=>{
    const sit=c.conta?SITUACOES[c.situacao]||['nd',c.situacao]:null;
    return h('tr',{'data-cli':i,onclick:()=>ficha(i)},h('td',{},h('button',{class:'linkb',type:'button'},c.nome||c.email||'Sem nome'),h('br'),h('span',{class:'note'},c.email||c.telefone||''),c.inativo?[' ',selo('nd','Inativo')]:null),
      h('td',{},c.semMinuta?h('span',{class:'note'},'abra para ver'):c.sistemas.length?c.sistemas.map(nomeSistema).join(', '):'—'),
      h('td',{class:'n'},c.mensal?reais(c.mensal):c.anual?reais(c.anual)+'/ano':'—'),
      h('td',{},sit?[selo(sit[0],sit[1]),' ',h('span',{class:'note'},c.assinatura==='cortesia'?'cortesia':'até '+dataBR(c.valido_ate))]:'—'));
  }):h('tr',{},h('td',{colSpan:4},dados.cadastro||dados.flux?'Nenhum cliente encontrado.':'Sem dados.')));
}
function quadroClientes(){
  const chips=h('div',{class:'seg chips',role:'group','aria-label':'Filtro rápido'},Object.entries(FILTROS).map(([k,[r]])=>h('button',{type:'button','aria-pressed':String(chip===k),onclick:()=>{chip=k;desenhar()}},r)));
  const busca=h('input',{class:'campo',type:'search',placeholder:'Nome, e-mail, telefone ou sistema',value:filtro,autocomplete:'off','aria-label':'Filtrar clientes',
    oninput:e=>{filtro=e.target.value;$('tb').replaceWith(tabelaClientes())}});
  return h('div',{class:'card'},h('div',{class:'bar-cli'},busca,h('button',{class:'btn',type:'button',onclick:exportar},'Exportar CSV'),h('button',{class:'prim',type:'button',disabled:!dados.cadastro,onclick:()=>editor()},'+ Cadastrar cliente')),chips,
    dados.cadastro?null:h('p',{class:'aviso'},'O cadastro não pôde ser lido agora. Atualize antes de cadastrar.'),
    h('div',{class:'scroll'},h('table',{class:'esq',style:'min-width:640px'},
      h('thead',{},h('tr',{},h('th',{},'Cliente'),h('th',{},'Sistemas'),h('th',{class:'n'},'Valor mensal'),h('th',{},'Acesso FluX'))),tabelaClientes())));
}
function telaClientes(){
  const l=clientes().filter(c=>!c.inativo),n=f=>dados.flux?String(l.filter(f).length):'sem dados';
  const contratado=dados.cadastro&&minutasCompletas()?Math.round(dados.minutas.filter(m=>!dados.cadastro.some(k=>k.id===m.contact_id&&k.inactivated_at)).reduce((a,m)=>a+m.total_monthly_cents+m.total_yearly_cents/12,0)):null;
  return [h('div',{class:'grid kpis'},cartao('Clientes',dados.cadastro||dados.flux?String(l.length):'sem dados',dados.flux?dados.flux.contas+' conta(s) no FluX':'—'),
    cartao('Mensalidade contratada',reais(contratado),contratado===null?'lista de contratos incompleta':'registrada no cadastro, não é recebimento'),
    cartao('Pagantes FluX',n(c=>c.situacao==='ativo'&&c.assinatura!=='cortesia'),'assinatura em dia'),
    cartao('Cortesias FluX',n(c=>c.assinatura==='cortesia'),'sem cobrança no Asaas')),quadroClientes()];
}
function tabelaDre(){
  const t=C.dre(dados.flux,despesas(),lista());
  const linhas=[['Receita bruta',t.bruta],['(-) Tarifas de pagamento',t.taxas],['Receita líquida',t.liquida,1],['(-) Impostos',t.imposto],['(-) Custos do serviço',t.custo],
    ['(-) Despesas operacionais',t.operacional],['(-) Marketing',t.marketing],['Resultado',t.resultado,1]];
  return h('div',{class:'card'},h('h3',{},'DRE gerencial · LKZ FluX'),h('div',{class:'scroll'},h('table',{},h('tbody',{},linhas.map(([n,v,tot])=>h('tr',{class:tot?'tot':''},h('td',{},n),h('td',{},brl(v))))))),
    h('p',{class:'note'},'Regime de caixa. Visão de gestão, não substitui a contabilidade.'));
}
const despesas=()=>window.LKZFinanceiro.despesasDre(dados.lanc);
// Financeiro = o que foi lançado aqui + o que o dono lançou na conta dele no app (só consulta).
function lancamentos(){
  const app=dados.flux?.meus?.estado==='ok'?window.LKZFinanceiro.doApp(dados.flux.meus.lancamentos,hoje()):null;
  const asaas=dados.flux?.financeiro?.estado==='ok'?window.LKZFinanceiro.doAsaas(dados.flux.clientes):null;
  return dados.lanc===null&&app===null&&asaas===null?null:[...(dados.lanc||[]),...(app||[]),...(asaas||[])];
}
function avisoFinanceiro(){
  if(dados.consultando)return '';
  const e=dados.flux?.meus?.estado;
  return [dados.lanc===null?'Os lançamentos feitos neste painel não puderam ser lidos (ou ainda não foram ativados no banco).':'',
    e==='ok'?'':e==='sem_conta'?'Nenhuma conta do app usa o e-mail deste login.':e==='falha'||!dados.flux?'Os lançamentos do seu app não puderam ser lidos agora.':'Os lançamentos do seu app aguardam a atualização do servidor.',
    dados.flux?.financeiro?.estado==='sem_dados'?'Recebimentos do Asaas não ligados: falta cadastrar a chave só de leitura no servidor.':dados.flux?.financeiro?.estado==='falha'?'Os recebimentos do Asaas não puderam ser lidos agora.':''].filter(Boolean).join(' ');
}
const bancos=window.LKZBancos.criar({h,brl,dataBR,cartao:(...a)=>cartao(...a),desenhar:()=>desenhar(),sb:()=>sb,
  meses:()=>C.meses(hoje(),12),barras:(...a)=>barras(...a)});
const financeiro=window.LKZFinanceiro.criar({h,brl,dataBR,hoje,selo,cartao:(...a)=>cartao(...a),abrirDlg:(...a)=>abrirDlg(...a),fechar:()=>fechar(),desenhar:()=>desenhar(),
  sb:()=>sb,lista:()=>lancamentos(),aviso:()=>avisoFinanceiro(),guardado:()=>dados.flux?.meus?.estado==='ok'?dados.flux.meus.guardado:null,consultando:()=>dados.consultando,recarregar:()=>carregar(),ocultar:()=>oculto,bancos:m=>bancos.tela(m)});
const atalho=(destino,titulo,texto)=>h('button',{class:'op',type:'button',onclick:()=>ir(destino)},h('strong',{},titulo),h('small',{},texto));
function telaFontes(){
  const f=dados.flux?.financeiro;
  const linhas=[['Clientes e validade','Banco do FluX, pelo servidor',dados.flux?'Ligado':'Falhou'],['Recebimentos do mês','Asaas (somente leitura)',f?.estado==='ok'?'Ligado':'Indisponível'],
    ['Histórico de 12 meses','Asaas (somente leitura)',temHistorico()?'Ligado':'Aguarda atualização do servidor'],['Financeiro (pagar, receber, despesas)','Lançamento neste painel',dados.lanc?'Ligado':'Aguarda ativação'],['Cadastro, sistemas e valores','Banco do LKZ ADM',dados.cadastro?'Ligado':'Falhou']];
  return h('div',{class:'card'},h('h3',{},'De onde vêm os números'),h('div',{class:'scroll'},h('table',{class:'esq'},h('thead',{},h('tr',{},h('th',{},'Dado'),h('th',{},'Fonte'),h('th',{},'Situação'))),
    h('tbody',{},linhas.map(l=>h('tr',{},l.map(x=>h('td',{},x))))))),h('p',{class:'note'},'O painel não transfere, não paga, não saca e não estorna.'));
}

/* ---------- ficha e cadastro ---------- */
function abrirDlg(...filhos){const d=$('dlg');d.replaceChildren(...filhos.filter(Boolean));if(!d.open)d.showModal()}
const fechar=()=>$('dlg').close();
const btnFechar=()=>h('button',{class:'btn',type:'button',onclick:fechar},'Fechar');
function resultado(titulo,texto){abrirDlg(h('h2',{},titulo),h('p',{class:'aviso',role:'status'},texto),h('div',{class:'acoes'},btnFechar()))}
async function agir(corpo,titulo,feito,botao){
  botao.disabled=true;
  try{
    const d=await window.LKZAcessos.enviar(sb,corpo);
    resultado(titulo,feito+(corpo.acao==='revogar'?'':d.email_enviado?' E-mail com o link enviado.':' Atenção: o e-mail não saiu. Use "Reenviar link".'));
    await carregar();
  }catch(e){resultado(titulo,e.message)}
}
function copiar(botao){navigator.clipboard?.writeText(URL_ASSINAR).then(()=>{botao.textContent='Link copiado'},()=>{botao.textContent='Copie o link acima'})}
const PAGTO={pago:['ok','Pago'],atrasado:['warn','Atrasado'],pendente:['nd','Pendente'],outro:['nd','Outro']};
function historico(c){
  if(c.assinatura==='cortesia')return h('p',{class:'note'},'Cortesia: sem cobranças.');
  if(!c.pagamentos)return h('p',{class:'note'},'Pagamentos aparecem depois que a leitura do FluX for atualizada no servidor.');
  if(!c.pagamentos.length)return h('p',{class:'note'},'Nenhuma cobrança no Asaas.');
  return h('div',{class:'scroll'},h('table',{class:'esq'},h('thead',{},h('tr',{},h('th',{},'Vencimento'),h('th',{},'Pago em'),h('th',{class:'n'},'Valor'),h('th',{},'Situação'))),
    h('tbody',{},c.pagamentos.map(p=>{const s=PAGTO[p.situacao]||PAGTO.outro;return h('tr',{},h('td',{},dataBR(p.vencimento)),h('td',{},dataBR(p.pago_em)),h('td',{class:'n'},brl(p.valor)),h('td',{},selo(s[0],s[1])))}))));
}
function validade(c){
  const email=c.conta?.email;
  if(!email||c.assinatura!=='cortesia'||c.situacao==='bloqueado')return null;
  const fim=h('input',{class:'campo',type:'date',min:hoje(),max:'2099-12-31',value:c.valido_ate?.startsWith('2099')||c.valido_ate<hoje()?'':c.valido_ate||'','aria-label':'Nova validade'});
  return h('div',{class:'bar-cli'},fim,h('button',{class:'btn',type:'button',onclick:e=>{
    const ate=fim.value||null;
    if(window.confirm('Alterar a cortesia de '+email+(ate?' para até '+dataBR(ate):' para sem prazo')+'? O cliente recebe um novo e-mail de acesso.'))
      void agir({acao:'cortesia',nome:c.nome.length>=3?c.nome:email,email,ate},c.nome||email,'Validade atualizada.',e.target);
  }},'Alterar validade'));
}
function acoesAcesso(c){
  const nome=c.nome||c.email,cortesia=c.assinatura==='cortesia',bloqueado=c.situacao==='bloqueado',acoes=[];
  const fone=(c.telefone||'').replace(/\D/g,'');
  if(fone.length>=10)acoes.push(h('a',{class:'btn',href:'https://wa.me/'+(fone.length<=11?'55':'')+fone,target:'_blank',rel:'noopener noreferrer'},'WhatsApp'));
  if(c.email)acoes.push(h('a',{class:'btn',href:'mailto:'+encodeURIComponent(c.email)},'E-mail'));
  const email=c.conta?.email;
  if(!email)return acoes;
  if(!bloqueado)acoes.push(h('button',{class:'btn',type:'button',onclick:e=>{if(window.confirm('Enviar um novo link de senha para '+email+'?'))void agir({acao:'reenviar',email},nome,'Feito.',e.target)}},'Reenviar link de senha'));
  if(!cortesia&&c.situacao==='vencido')acoes.push(h('button',{class:'btn',type:'button',onclick:e=>copiar(e.target)},'Copiar link de assinatura'));
  if(cortesia&&c.situacao==='ativo')acoes.push(h('button',{class:'btn',type:'button',onclick:e=>{
    if(window.confirm('Bloquear a cortesia de '+email+'? Os dados do cliente não são apagados.'))void agir({acao:'revogar',email},nome,'Cortesia bloqueada.',e.target);
  }},'Bloquear acesso'));
  return acoes;
}
// Inativar esconde e pode ser desfeito; excluir é definitivo e o servidor recusa quando há histórico.
function situacaoCadastro(c){
  const k=c?.contato;
  if(!k)return null;
  const nome=c.nome||c.email||'este cliente',login=c.conta?.email;
  const resto=login?' O login dele no FluX ('+login+') continua como está; para cortar o acesso, use "Bloquear acesso".':'';
  const executar=async(botao,rpcNome,args,feito)=>{
    botao.disabled=true;
    try{await rpc(rpcNome,args);resultado(nome,feito+resto);await carregar()}
    catch(e){resultado(nome,e.code==='23503'?'Este cliente tem histórico registrado e não pode ser excluído. Use "Inativar".':'Não foi possível concluir'+(e.code?' (código '+e.code+').':'. Atualize a lista antes de repetir.'))}
  };
  return h('div',{class:'acoes'},
    h('button',{class:'btn',type:'button',onclick:e=>{
      if(window.confirm((c.inativo?'Reativar ':'Inativar ')+nome+'?'+(c.inativo?'':' Ele sai da lista e dos totais, sem apagar nada.')+resto))
        void executar(e.target,'lkz_adm_set_client_active',{p_id:k.id,p_active:c.inativo},c.inativo?'Cliente reativado.':'Cliente inativado.');
    }},c.inativo?'Reativar cliente':'Inativar cliente'),
    h('button',{class:'btn down',type:'button',onclick:e=>{
      if(window.confirm('Excluir DEFINITIVAMENTE o cadastro de '+nome+', com os sistemas e valores registrados? Não dá para desfazer.'+resto))
        void executar(e.target,'lkz_adm_delete_client',{p_id:k.id},'Cadastro excluído.');
    }},'Excluir cliente'));
}
const centavos=t=>{
  const v=String(t).trim();
  if(!v)return 0;
  if(!/^\d{1,6}([.,]\d{1,2})?$/.test(v))throw new Error('Valor inválido. Use o formato 149,90.');
  return Math.round(Number(v.replace(',','.'))*100);
};
const texto=c=>c?(c/100).toFixed(2).replace('.',','):'';
const fluxLiberado=c=>Boolean(c?.conta&&c.situacao==='ativo');
function ficha(i){const c=clientes()[i];if(c)void editor(c)}
async function editor(c){
  if(!c&&!dados.cadastro)return;
  let k=c?.contato||null,contrato={version:0,items:[]},catalogo=dados.catalogo,pronto=false,pedido=crypto.randomUUID(),id=crypto.randomUUID(),salvando=false;
  const campo=(valor,extra)=>h('input',{class:'campo',autocomplete:'off',maxLength:120,value:valor||'',...extra});
  const f={nome:campo(k?.person_name||(!k&&c?.conta?.nome)||''),empresa:campo(k?.company_name),email:campo(k?.email||c?.conta?.email,{type:'email',maxLength:200}),
    telefone:campo(k?.phone,{type:'tel',maxLength:32}),segmento:campo(k?.segment,{maxLength:100}),cidade:campo(k?.city,{maxLength:100}),uf:campo(k?.state,{maxLength:2})};
  const caixa=h('div',{class:'sistemas'},h('p',{class:'note'},'Carregando sistemas…'));
  const acesso=h('div',{class:'liberar',hidden:true}),aviso=h('p',{class:'down',role:'alert'}),salvar=h('button',{class:'prim',disabled:true},k?'Salvar alterações':'Cadastrar');
  const liberar=h('input',{type:'checkbox'}),ate=h('input',{class:'campo',type:'date',min:hoje(),max:'2099-12-31','aria-label':'Validade do acesso'});
  const escolhas=new Map();
  const temFlux=()=>Boolean(escolhas.get(FLUX)?.marca.checked);
  function pintarAcesso(){
    acesso.hidden=!temFlux();
    if(fluxLiberado(c)){acesso.replaceChildren(h('p',{class:'note'},'Acesso ao FluX já liberado até '+dataBR(c.valido_ate)+' ('+(PLANOS[c.assinatura]||c.assinatura)+').'));return}
    acesso.replaceChildren(h('label',{class:'marca'},liberar,'Liberar o acesso ao LKZ FluX agora'),h('label',{},'Validade (vazio = sem prazo)',ate),
      h('p',{class:'note'},'O cliente recebe um e-mail e cria a própria senha. Entra como cortesia no FluX: o painel não cria cobrança no Asaas.'));
  }
  function pintarSistemas(){
    const itens=catalogo.filter(p=>p.selectable||contrato.items.some(x=>x.code===p.code));
    // O FluX sempre aparece; sem ele no catálogo, dá para liberar o acesso, mas não guardar o valor.
    if(!itens.some(p=>p.code===FLUX))itens.unshift({code:FLUX,name:'LKZ FluX',foraDoCatalogo:true});
    escolhas.clear();
    caixa.replaceChildren(...itens.map(p=>{
      const atual=contrato.items.find(x=>x.code===p.code);
      const marca=h('input',{type:'checkbox',checked:Boolean(atual)||(p.code===FLUX&&Boolean(c?.conta))});
      const valor=h('input',{class:'campo',inputMode:'decimal',maxLength:9,placeholder:p.code===FLUX?'9,90':'0,00',value:texto(atual?.recurring_cents),'aria-label':'Valor da assinatura de '+p.name});
      const ciclo=h('select',{class:'campo','aria-label':'Periodicidade de '+p.name},h('option',{value:'monthly'},'por mês'),h('option',{value:'yearly'},'por ano'));
      ciclo.value=atual?.billing_interval==='yearly'?'yearly':'monthly';
      const implantacao=h('input',{class:'campo',inputMode:'decimal',maxLength:9,placeholder:'0,00',value:texto(atual?.setup_cents),'aria-label':'Implantação de '+p.name});
      const detalhes=h('div',{class:'valores',hidden:!marca.checked},p.foraDoCatalogo?h('p',{class:'note'},'O valor do FluX passa a ser guardado depois da ativação no banco.')
        :[h('label',{},'Assinatura (R$)',valor),h('label',{},'Cobrança',ciclo),h('label',{},'Implantação (R$)',implantacao)]);
      marca.onchange=()=>{detalhes.hidden=!marca.checked;if(p.code===FLUX){liberar.checked=marca.checked&&!fluxLiberado(c);pintarAcesso()}};
      escolhas.set(p.code,{marca,valor,ciclo,implantacao,atual,fora:p.foraDoCatalogo});
      return h('div',{class:'sistema'},h('label',{class:'marca'},marca,p.name),detalhes);
    }));
    pintarAcesso();
  }
  async function gravar(){
    const nome=f.nome.value.trim(),empresa=f.empresa.value.trim(),email=f.email.value.trim().toLowerCase(),uf=f.uf.value.trim().toUpperCase();
    if(nome.length<2&&empresa.length<2)throw new Error('Informe o nome ou a empresa.');
    const quer=temFlux()&&liberar.checked&&!fluxLiberado(c);
    if(quer&&(!email||(nome||empresa).length<3))throw new Error('Para liberar o FluX, informe o e-mail e um nome com 3 letras ou mais.');
    const items=[...escolhas].filter(([,x])=>x.marca.checked&&!x.fora).map(([code,x])=>{
      const recorrente=centavos(x.valor.value);
      return{code,setup_cents:centavos(x.implantacao.value),recurring_cents:recorrente,
        billing_interval:recorrente?x.ciclo.value:x.atual&&x.atual.billing_interval!=='none'?x.ciclo.value:'none'};
    });
    if(!k){
      const fone=f.telefone.value.replace(/\D/g,''),igual=dados.cadastro.find(o=>(email&&o.email?.toLowerCase()===email)||(fone&&o.phone?.replace(/\D/g,'')===fone));
      if(igual&&!window.confirm('Já existe cadastro com o mesmo e-mail ou telefone: '+(igual.person_name||igual.company_name)+'. Criar outro mesmo assim?'))return null;
    }
    if(quer&&!window.confirm('Salvar e liberar o LKZ FluX para '+email+(ate.value?' até '+dataBR(ate.value):' sem prazo')+'?'))return null;
    const corpo={p_company:empresa,p_name:nome,p_segment:f.segmento.value.trim(),p_email:email,p_phone:f.telefone.value.trim(),p_city:f.cidade.value.trim(),p_state:uf};
    const salvo=k?await rpc('lkz_adm_edit_client_with_draft',{p_id:k.id,p_version:k.updated_at,...corpo,p_items:items,p_contract_version:contrato.version,p_request_id:pedido})
      :await rpc('lkz_adm_create_client_with_draft',{p_id:id,p_conversation:null,p_expected_lead:null,...corpo,p_items:items,p_request_id:pedido});
    if(!salvo?.id)throw new Error('O servidor não confirmou a gravação.');
    return{nome:nome||empresa,email,quer};
  }
  const form=h('form',{autocomplete:'off',onsubmit:async e=>{
    e.preventDefault();
    if(!pronto||salvando)return;
    salvando=true;salvar.disabled=true;aviso.textContent='';
    let r;
    try{r=await gravar()}
    catch(err){
      aviso.textContent=err.code==='40001'?'Este cadastro mudou em outra tela. Feche, atualize e abra de novo.':err.code?'Não foi possível salvar. Confira os campos (código '+err.code+').':err.message;
      salvando=false;salvar.disabled=false;return;
    }
    if(!r){salvando=false;salvar.disabled=false;return}
    let recado='Cadastro salvo.';
    if(r.quer){
      try{
        const d=await window.LKZAcessos.enviar(sb,{acao:'cortesia',nome:r.nome,email:r.email,ate:ate.value||null});
        recado+=' Acesso ao FluX liberado.'+(d.email_enviado?' E-mail com o link enviado.':' Atenção: o e-mail não saiu. Use "Reenviar link de senha".');
      }catch(err){recado+=' Mas o acesso NÃO foi liberado: '+err.message}
    }
    resultado(r.nome,recado);
    await carregar();
  },oninput:e=>{if(e.target!==ate&&e.target!==liberar)pedido=crypto.randomUUID()}},
    h('div',{class:'f2'},h('label',{},'Nome',f.nome),h('label',{},'Empresa',f.empresa),h('label',{},'E-mail',f.email),h('label',{},'Telefone (com DDD)',f.telefone),
      h('label',{},'Segmento',f.segmento),h('label',{},'Cidade',f.cidade),h('label',{},'UF',f.uf)),
    c?.conta?h('p',{class:'note'},'O login do FluX é '+c.conta.email+'. Mudar o e-mail aqui não muda o login.'):null,
    h('h3',{},'Sistemas contratados'),h('p',{class:'note'},'Marque um ou mais. O valor fica registrado no ADM; não cria nem altera cobrança no Asaas.'),caixa,acesso,aviso,
    h('div',{class:'acoes'},h('button',{class:'btn',type:'button',onclick:fechar},'Cancelar'),salvar));
  abrirDlg(h('h2',{},c?c.nome||c.email||'Cliente':'Cadastrar cliente'),form,
    c?.conta?h('h3',{},'Pagamentos do FluX'):null,c?.conta?historico(c):null,
    c?.conta?validade(c):null,c?h('div',{class:'acoes'},acoesAcesso(c)):null,situacaoCadastro(c));
  try{
    const d=await rpc('lkz_adm_catalog_and_contract',{p_contact:k?.id||null});
    if(!Array.isArray(d?.catalog)||!Array.isArray(d?.contract?.items))throw new Error('resposta incompleta');
    catalogo=d.catalog;contrato=d.contract;
  }catch{
    if(form.isConnected)caixa.replaceChildren(h('p',{class:'down'},'Não foi possível ler os sistemas deste cliente. Feche e tente de novo.'));
    return;
  }
  if(!form.isConnected||!user)return;
  pintarSistemas();
  if(!c)liberar.checked=temFlux();
  pronto=true;salvar.disabled=false;
}

/* ---------- navegação e desenho ---------- */
function menu(abrir){$('menu').setAttribute('aria-expanded',String(abrir));$('menu').closest('aside').classList.toggle('aberto',abrir)}
$('menu').onclick=()=>menu($('menu').getAttribute('aria-expanded')!=='true');
document.addEventListener('keydown',e=>{if(e.key==='Escape')menu(false)});
function ir(destino){rota=destino;menu(false);fecharBusca();desenhar();window.scrollTo(0,0)}
let anterior='';
function desenhar(){
  if(!user)return;
  const x=C.saude(dados.flux,C.dre(dados.flux,despesas(),lista()));
  const item=(id,dot)=>h('button',{type:'button','aria-current':rota===id?'page':false,onclick:()=>ir(id)},dot?h('span',{class:'dot '+dot}):null,TELAS[id]);
  $('nav').replaceChildren(...['geral','financeiro','clientes','dre','rel','fontes'].map(id=>item(id)),h('h2',{},'Operações'),item('flux',x.c));
  $('title').textContent=TELAS[rota];
  $('sub').textContent=dados.erro||(dados.flux?'Atualizado em '+new Date(dados.flux.atualizado_em).toLocaleString('pt-BR'):'Consultando…');
  const t=C.dre(dados.flux,despesas(),lista());
  let v;
  if(rota==='geral')v=[indicadores(t),bancos.geral(lista()),cartaoSaude(t),h('div',{class:'grid two'},grafico(),alertas())];
  else if(rota==='clientes')v=telaClientes();
  else if(rota==='dre')v=[tabelaDre()];
  else if(rota==='financeiro')v=financeiro.tela();
  else if(rota==='rel')v=[h('div',{class:'grid ops'},atalho('dre','DRE gerencial','Receita, despesas e resultado.'),atalho('geral','Resumo executivo','Indicadores, saúde e alertas.'),atalho('clientes','Clientes','Assinaturas e validade.'),atalho('financeiro','Financeiro','Contas a pagar, a receber e extrato.'))];
  else if(rota==='fontes')v=[telaFontes()];
  else v=[cartaoSaude(t),indicadores(t),h('div',{class:'grid two'},grafico(),tabelaDre()),quadroClientes()];
  if(['geral','clientes','dre','financeiro','flux'].includes(rota))v.push(h('button',{class:'btn nao-imprime',type:'button',onclick:()=>window.print()},'Imprimir ou salvar PDF'));
  const alvo=$('view');alvo.replaceChildren(...v);
  alvo.classList.toggle('anim',rota!==anterior);
  if(rota!==anterior)alvo.querySelectorAll('.card,.op').forEach((el,i)=>{el.style.setProperty('--i',Math.min(i,12));el.classList.add('enter');el.addEventListener('animationend',()=>el.classList.remove('enter'),{once:true})});
  anterior=rota;
  $('per').replaceChildren(...[[1,'Mês'],[3,'Trimestre'],[12,'12 meses']].map(([n,r])=>h('button',{type:'button',disabled:n>1&&!temHistorico(),'aria-pressed':String(periodo===n),onclick:()=>{periodo=n;desenhar()}},r)));
}

/* ---------- ocultar valores e tema ---------- */
function olho(){
  const b=$('olho'),svg=s('svg',{viewBox:'0 0 24 24','aria-hidden':'true'});
  svg.append(s('path',{d:'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z'}),s('circle',{cx:12,cy:12,r:3}));
  if(oculto)svg.append(s('path',{d:'M3 3l18 18'}));
  b.replaceChildren(svg);b.title=oculto?'Mostrar valores':'Ocultar valores';b.setAttribute('aria-pressed',String(oculto));
}
$('olho').onclick=()=>{oculto=!oculto;try{localStorage.setItem('lkz-adm-ocultar-valores',oculto?'1':'0')}catch{/* preferência opcional */}$('tip').style.opacity=0;olho();desenhar()};
const tema=t=>{document.documentElement.dataset.theme=t};
let salvo;try{salvo=localStorage.getItem('lkz-adm-tema')}catch{/* preferência opcional */}
tema(salvo||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'));
$('theme').onclick=()=>{const t=document.documentElement.dataset.theme==='dark'?'light':'dark';tema(t);try{localStorage.setItem('lkz-adm-tema',t)}catch{/* preferência opcional */}};
document.addEventListener('pointermove',e=>{
  const tip=$('tip'),el=e.target.closest&&e.target.closest('[data-tip]');
  if(!el){tip.style.opacity=0;return}
  tip.textContent=el.getAttribute('data-tip');tip.style.opacity=1;
  tip.style.left=Math.min(e.clientX+12,innerWidth-tip.offsetWidth-8)+'px';tip.style.top=(e.clientY+12)+'px';
});

/* ---------- tabelas no celular ---------- */
// Cada célula leva o nome da coluna: em tela estreita a linha vira um cartão, sem rolar para o lado.
const estreita=window.matchMedia('(max-width:700px)');
function rotular(raiz){
  for(const tabela of raiz.querySelectorAll('table')){
    const nomes=[...tabela.querySelectorAll('thead th')].map(t=>t.textContent);
    if(!nomes.length)continue;
    tabela.classList.add('cartoes');
    for(const linha of tabela.querySelectorAll('tbody tr'))[...linha.children].forEach((td,i)=>{
      if(!td.hasAttribute('data-l'))td.setAttribute('data-l',nomes[i]||'');
      td.toggleAttribute('data-vazio',td.textContent==='—');
    });
  }
}
for(const id of ['view','dlg']){const alvo=$(id);new MutationObserver(()=>rotular(alvo)).observe(alvo,{childList:true,subtree:true})}
estreita.addEventListener('change',()=>desenhar());

/* ---------- busca no menu ---------- */
let achados=[],sel=0;
function fecharBusca(){$('q').value='';achados=[];$('res').hidden=true;$('res').replaceChildren();$('q').setAttribute('aria-expanded','false')}
function marcar(){[...$('res').querySelectorAll('.res')].forEach((b,i)=>{b.classList.toggle('on',i===sel);b.setAttribute('aria-selected',String(i===sel))})}
function buscar(){
  const termos=semAcento($('q').value).split(/\s+/).filter(Boolean);
  if(!termos.length){$('res').hidden=true;achados=[];return}
  achados=Object.keys(TELAS).filter(id=>termos.every(t=>semAcento(TELAS[id]+' '+CHAVES[id]).includes(t)))
    .sort((a,b)=>Number(semAcento(TELAS[b]).includes(termos[0]))-Number(semAcento(TELAS[a]).includes(termos[0])));
  sel=0;
  $('res').replaceChildren(...(achados.length?achados.map(id=>h('button',{class:'res',type:'button',role:'option',onmousedown:e=>e.preventDefault(),onclick:()=>ir(id)},h('b',{},TELAS[id]))):[h('p',{class:'note'},'Nada encontrado.')]));
  $('res').hidden=false;$('q').setAttribute('aria-expanded','true');marcar();
}
$('q').oninput=buscar;$('q').onfocus=buscar;$('q').onblur=()=>{$('res').hidden=true};
$('q').onkeydown=e=>{
  if(e.key==='Escape'){fecharBusca();return}
  if(!achados.length)return;
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();sel=(sel+(e.key==='ArrowDown'?1:-1)+achados.length)%achados.length;marcar()}
  else if(e.key==='Enter'){e.preventDefault();ir(achados[sel]);$('q').blur()}
};
document.addEventListener('keydown',e=>{
  if(e.key!=='/'||e.ctrlKey||e.metaKey||$('app').hidden||e.target.closest?.('input,textarea,select'))return;
  e.preventDefault();$('q').focus();
});
olho();
void retomar();
})();
