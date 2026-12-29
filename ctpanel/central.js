/* LKZ ADM · Central de comando (LKZ FluX). Login + MFA no servidor; sessão só em memória.
 * Telas montadas sem HTML por texto. Nada aqui movimenta dinheiro. */
(function(){
'use strict';
const sb=window.supabase.createClient('https://icrtewhazpfauuroswri.supabase.co','sb_publishable_6PdAW2f-dpXhsaZXI0lyBg_PcGtuWgs',{auth:{persistSession:false,autoRefreshToken:true,detectSessionInUrl:false}});
const ADMIN_IDLE_MS=30*60*1000;
const URL_ASSINAR='https://flux.lacrosetecnologia.com.br/assinar.html';
const C=window.LKZCalculos;
const $=id=>document.getElementById(id);
const PLANOS={mensal:'Mensal',anual:'Anual',cortesia:'Cortesia'};
const SITUACOES={ativo:['ok','Ativo'],vencido:['warn','Vencido'],bloqueado:['nd','Bloqueado']};
const NOMES_MES=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
const TELAS={geral:'Visão consolidada',clientes:'Clientes',dre:'DRE gerencial',despesas:'Despesas',rel:'Relatórios',fontes:'Fontes de dados',flux:'LKZ FluX'};
const CHAVES={geral:'receita faturamento grafico saude atencao atraso indicadores resumo inicio painel',clientes:'cadastro cadastrar assinante assinatura plano acesso cortesia vencimento',
  dre:'resultado lucro prejuizo margem impostos custos demonstrativo',despesas:'lancar gasto imposto custo marketing conta pagar',rel:'exportar pdf imprimir resumo',
  fontes:'integracoes asaas banco configuracao',flux:'financas assinatura pix produto'};

let user=null,factorId=null,challengeId=null,ultimaAcao=0,relogio=null;
let dados={flux:null,erro:'',despesas:null,erroDespesas:'',fichas:null},rota='geral',periodo=1,filtro='',chip='todos',carga=0;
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
const ficha_=email=>(email&&dados.fichas?.find(x=>x.email===email.toLowerCase()))||null;
const clientes=()=>(dados.flux?.clientes||[]).map(c=>{const f=ficha_(c.email);return{...c,nome:f?.nome||c.nome,telefone:f?.telefone||'',observacao:f?.observacao||''}});
const lista=()=>C.meses(hoje(),periodo);
const temHistorico=()=>Array.isArray(dados.flux?.financeiro?.historico);

/* ---------- login, MFA e inatividade ---------- */
function mostrarLogin(texto){
  user=null;carga++;clearTimeout(relogio);
  dados={flux:null,erro:'',despesas:null,erroDespesas:'',fichas:null};filtro='';chip='todos';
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
  try{
    const {data,error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});
    if(error)throw error;
    if(!await autorizado(data.user)){await sb.auth.signOut();throw new Error('Conta sem permissão administrativa.')}
    await exigirMfa(data.user);
  }catch(err){$('authMsg').textContent=err.message||'Falha no login.'}
  finally{$('loginBtn').disabled=false;$('password').value=''}
};
$('mfaForm').onsubmit=async e=>{
  e.preventDefault();$('mfaBtn').disabled=true;$('mfaMsg').textContent='';
  try{
    const {error}=await sb.auth.mfa.verify({factorId,challengeId,code:$('code').value.trim()});
    if(error)throw error;
    entrar(user);
  }catch{$('mfaMsg').textContent='Código inválido ou expirado.'}
  finally{$('mfaBtn').disabled=false}
};
async function sair(texto){try{await sb.auth.signOut()}catch{/* a sessão em memória é descartada mesmo assim */}mostrarLogin(texto)}
$('cancelMfa').onclick=()=>sair();
$('logout').onclick=()=>sair();
function vigiar(){
  clearTimeout(relogio);
  if(!user||$('app').hidden)return;
  if(Date.now()-ultimaAcao>=ADMIN_IDLE_MS){void sair('Sessão encerrada após 30 minutos sem atividade.');return}
  relogio=setTimeout(vigiar,60000);
}
function atividade(e){
  if(!user||$('app').hidden)return;
  if(Date.now()-ultimaAcao>=ADMIN_IDLE_MS){e.preventDefault();e.stopImmediatePropagation();vigiar();return}
  ultimaAcao=Date.now();
}
document.addEventListener('pointerdown',atividade,true);
document.addEventListener('keydown',atividade,true);
document.addEventListener('visibilitychange',vigiar);
function entrar(u){
  user=u;ultimaAcao=Date.now();rota='geral';periodo=1;
  $('auth').hidden=true;$('mfaScreen').hidden=true;$('app').hidden=false;
  vigiar();desenhar();void carregar();
}

/* ---------- dados ---------- */
async function lerDespesas(){
  const {data,error}=await sb.from('central_despesas').select('id,data,categoria,descricao,valor').is('excluida_em',null)
    .gte('data',C.meses(hoje(),12)[0]+'-01').order('data',{ascending:false}).limit(1000);
  if(error)throw error;
  if(data.length>=1000)throw new Error('lista cortada');
  return data;
}
// Lê todas as fichas: uma lista cortada faria o formulário apagar o contato de quem ficou de fora.
async function lerFichas(){
  const todas=[];
  for(let de=0;;de+=500){
    const {data,error}=await sb.from('central_fichas').select('email,nome,telefone,observacao').order('email').range(de,de+499);
    if(error)throw error;
    todas.push(...data);
    if(data.length<500)return todas;
  }
}
async function carregar(){
  const minha=++carga;
  $('sub').textContent='Consultando…';
  const [f,d,fi]=await Promise.allSettled([window.LKZPainelFlux.buscar({sb}),lerDespesas(),lerFichas()]);
  if(minha!==carga||!user)return; // saiu ou pediu outra atualização
  dados.flux=f.status==='fulfilled'?f.value:null;
  dados.erro=f.status==='fulfilled'?'':f.reason.message;
  dados.despesas=d.status==='fulfilled'?d.value:null;
  dados.erroDespesas=d.status==='fulfilled'?'':'O lançamento de despesas ainda não está disponível.';
  dados.fichas=fi.status==='fulfilled'?fi.value:null;
  desenhar();
}
$('atualizar').onclick=()=>void carregar();

/* ---------- peças ---------- */
const cartao=(rotulo,valor,nota)=>h('div',{class:'card k'},h('span',{},rotulo),h('b',{},valor),h('i',{class:'note'},nota));
function indicadores(t){
  const f=dados.flux?.financeiro,ok=f?.estado==='ok';
  return h('div',{class:'grid kpis'},
    cartao('Receita bruta',brl(t.bruta),t.bruta===null?'sem histórico neste período':'recebida no Asaas'),
    cartao('Receita líquida',brl(t.liquida),t.liquida===null?'—':'após tarifas'),
    cartao('Despesas',brl(t.despesas),t.despesas===null?'nenhuma lançada':'lançadas no painel'),
    cartao('Resultado',brl(t.resultado),t.margem===null?'precisa de receita e despesas':'margem '+pct(t.margem)),
    cartao('Em atraso',brl(ok?f.atrasado:null),ok?f.cobrancas_atrasadas+' cobrança(s)':'—'));
}
function grafico(){
  if(!temHistorico())return h('div',{class:'card'},h('h3',{},'Receita × despesas · 12 meses'),h('p',{class:'note'},'Histórico ainda não disponível. Aparece depois que a leitura do FluX for atualizada no servidor.'));
  const d=C.meses(hoje(),12).map(m=>({m,r:C.receitaDoMes(dados.flux,m).bruto,d:(dados.despesas||[]).filter(x=>x.data.startsWith(m)).reduce((a,x)=>a+Number(x.valor),0)}));
  const max=Math.max(10,...d.map(x=>Math.max(x.r,x.d))),passo=Math.pow(10,Math.floor(Math.log10(max))),topo=Math.ceil(max/passo*2)/2*passo;
  const x0=54,y0=218,alt=200,cw=(720-x0-6)/12,bw=Math.min(18,cw/2-5);
  const svg=s('svg',{class:'chart',viewBox:'0 0 720 244',role:'img','aria-label':'Receita e despesas por mês',style:'min-width:520px'});
  for(let i=0;i<=4;i++){const y=y0-alt*i/4;svg.append(s('line',{class:'grid-l',x1:x0,x2:720,y1:y,y2:y}),s('text',{x:x0-8,y:y+4,'text-anchor':'end'},oculto?'••':(topo*i/4).toLocaleString('pt-BR',{maximumFractionDigits:0})))}
  d.forEach((x,k)=>{
    const c=x0+cw*k+cw/2,rotulo=NOMES_MES[Number(x.m.slice(5))-1];
    const tip=rotulo+' '+x.m.slice(0,4)+'\nReceita '+brl(x.r)+'\nDespesas '+(dados.despesas?brl(x.d):'sem dados');
    for(const [px,v,cor] of [[c-bw-1,x.r,'rec'],[c+1,x.d,'des']]){
      const a=v/topo*alt,r=Math.min(4,a);
      svg.append(s('path',{class:'bar',style:'--i:'+k,fill:'var(--'+cor+')',d:`M${px} ${y0}V${y0-a+r}q0-${r} ${r}-${r}h${bw-2*r}q${r} 0 ${r} ${r}V${y0}Z`,'data-tip':tip}));
    }
    svg.append(s('text',{x:c,y:236,'text-anchor':'middle'},rotulo));
  });
  const marca=(cor,t)=>h('span',{},h('i',{style:'background:var(--'+cor+')'}),t);
  return h('div',{class:'card'},h('h3',{},'Receita × despesas · 12 meses'),h('div',{class:'legend'},marca('rec','Receita'),marca('des','Despesas lançadas')),h('div',{class:'scroll'},svg));
}
function cartaoSaude(t){
  const x=C.saude(dados.flux,t);
  return h('div',{class:'card',style:'margin-bottom:14px'},h('h3',{},'Saúde financeira · LKZ FluX'),
    h('div',{class:'health','aria-hidden':'true'},h('i',{style:'flex:1;background:var(--'+x.c+')'})),h('div',{class:'hl'},h('span',{},selo(x.c,x.s),' '+x.p)));
}
function alertas(){
  const l=C.atencao(clientes(),hoje());
  return h('div',{class:'card'},h('h3',{},'Precisa da sua atenção'),
    l.length?l.map(a=>h('button',{class:'alert',type:'button',onclick:()=>ficha(a.indice)},selo('warn',a.rotulo),
      h('span',{},h('b',{},a.c.nome||a.c.email||'Sem e-mail'),h('br'),a.dias===undefined?'Venceu em '+dataBR(a.c.valido_ate)+'.':'Vence em '+a.dias+' dia(s).')))
    :h('p',{class:'note'},dados.flux?'Nada pendente.':'Sem dados.'));
}
const FILTROS={todos:['Todos',()=>true],pagantes:['Pagantes',c=>c.assinatura!=='cortesia'&&c.situacao==='ativo'],cortesias:['Cortesias',c=>c.assinatura==='cortesia'],
  vencidos:['Vencidos',c=>c.situacao==='vencido'],bloqueados:['Bloqueados',c=>c.situacao==='bloqueado']};
function visiveis(){
  const termos=semAcento(filtro).split(/\s+/).filter(Boolean);
  return clientes().map((c,i)=>[c,i]).filter(([c])=>{const alvo=semAcento([c.nome,c.email,c.telefone,PLANOS[c.assinatura],SITUACOES[c.situacao]?.[1]].join(' '));
    return FILTROS[chip][1](c)&&termos.every(t=>alvo.includes(t))});
}
function exportar(){
  // Aspas em tudo e apóstrofo no início de fórmula: a planilha não executa o que veio de um cadastro.
  const cel=v=>{let t=String(v??'');if(/^[=+\-@\t\r]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"'};
  const linhas=[['Nome','E-mail','Telefone','Assinatura','Válido até','Situação'],...visiveis().map(([c])=>[c.nome,c.email,c.telefone,PLANOS[c.assinatura]||c.assinatura,dataBR(c.valido_ate),SITUACOES[c.situacao]?.[1]||c.situacao])];
  const url=URL.createObjectURL(new Blob(['\ufeff'+linhas.map(l=>l.map(cel).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  h('a',{href:url,download:'clientes-flux-'+hoje()+'.csv'}).click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function tabelaClientes(){
  const l=visiveis();
  return h('tbody',{id:'tb'},l.length?l.map(([c,i])=>{
    const sit=SITUACOES[c.situacao]||['nd',c.situacao];
    return h('tr',{'data-cli':i,onclick:()=>ficha(i)},h('td',{},h('button',{class:'linkb',type:'button'},c.nome||c.email||'Sem e-mail'),h('br'),h('span',{class:'note'},c.email||'')),
      h('td',{},PLANOS[c.assinatura]||c.assinatura),h('td',{class:'n'},dataBR(c.valido_ate)),h('td',{},selo(sit[0],sit[1])));
  }):h('tr',{},h('td',{colSpan:4},dados.flux?'Nenhum cliente encontrado.':'Sem dados.')));
}
function quadroClientes(){
  const chips=h('div',{class:'seg chips',role:'group','aria-label':'Filtro rápido'},Object.entries(FILTROS).map(([k,[r]])=>h('button',{type:'button','aria-pressed':String(chip===k),onclick:()=>{chip=k;desenhar()}},r)));
  const busca=h('input',{class:'campo',type:'search',placeholder:'Nome, e-mail, telefone ou plano',value:filtro,autocomplete:'off','aria-label':'Filtrar clientes',
    oninput:e=>{filtro=e.target.value;$('tb').replaceWith(tabelaClientes())}});
  return h('div',{class:'card'},h('div',{class:'bar-cli'},busca,h('button',{class:'btn',type:'button',onclick:exportar},'Exportar CSV'),h('button',{class:'prim',type:'button',onclick:()=>formulario()},'+ Cadastrar cliente')),chips,
    h('div',{class:'scroll'},h('table',{class:'esq',style:'min-width:560px'},
      h('thead',{},h('tr',{},h('th',{},'Cliente'),h('th',{},'Assinatura'),h('th',{class:'n'},'Válido até'),h('th',{},'Situação'))),tabelaClientes())));
}
function telaClientes(){
  const l=clientes(),n=f=>dados.flux?String(l.filter(f).length):'sem dados';
  return [h('div',{class:'grid kpis'},cartao('Clientes',n(()=>true),dados.flux?dados.flux.contas+' conta(s) criada(s)':'—'),
    cartao('Pagantes ativos',n(c=>c.situacao==='ativo'&&c.assinatura!=='cortesia'),'assinatura em dia'),
    cartao('Cortesias',n(c=>c.assinatura==='cortesia'),'sem cobrança'),cartao('Vencidos',n(c=>c.situacao==='vencido'),'precisam renovar')),quadroClientes()];
}
function tabelaDre(){
  const t=C.dre(dados.flux,dados.despesas,lista());
  const linhas=[['Receita bruta',t.bruta],['(-) Tarifas de pagamento',t.taxas],['Receita líquida',t.liquida,1],['(-) Impostos',t.imposto],['(-) Custos do serviço',t.custo],
    ['(-) Despesas operacionais',t.operacional],['(-) Marketing',t.marketing],['Resultado',t.resultado,1]];
  return h('div',{class:'card'},h('h3',{},'DRE gerencial · LKZ FluX'),h('div',{class:'scroll'},h('table',{},h('tbody',{},linhas.map(([n,v,tot])=>h('tr',{class:tot?'tot':''},h('td',{},n),h('td',{},brl(v))))))),
    h('p',{class:'note'},'Regime de caixa. Visão de gestão, não substitui a contabilidade.'));
}
function telaDespesas(){
  if(!dados.despesas)return [h('div',{class:'card'},h('h3',{},'Despesas'),h('p',{class:'note'},dados.erroDespesas||'Consultando…'))];
  const data=h('input',{class:'campo',type:'date',required:true,value:hoje(),max:hoje(),'aria-label':'Data'});
  const cat=h('select',{class:'campo','aria-label':'Categoria'},Object.entries(C.CATEGORIAS).map(([v,t])=>h('option',{value:v},t)));
  const desc=h('input',{class:'campo',required:true,minLength:2,maxLength:120,placeholder:'Descrição (ex.: Cloudflare)','aria-label':'Descrição'});
  const valor=h('input',{class:'campo',type:'number',required:true,min:'0.01',max:'9999999',step:'0.01',placeholder:'Valor (R$)','aria-label':'Valor'});
  const aviso=h('p',{class:'down',role:'alert'}),botao=h('button',{class:'prim'},'Lançar');
  const form=h('form',{class:'lanca',autocomplete:'off',onsubmit:async e=>{
    e.preventDefault();botao.disabled=true;aviso.textContent='';
    const {error}=await sb.from('central_despesas').insert({data:data.value,categoria:cat.value,descricao:desc.value.trim(),valor:Number(valor.value)});
    if(error){aviso.textContent='Não foi possível lançar. Atualize antes de repetir.';botao.disabled=false;return}
    await carregar();
  }},data,cat,desc,valor,botao);
  const excluir=async d=>{
    if(!window.confirm('Excluir a despesa "'+d.descricao+'"?'))return;
    const {error}=await sb.from('central_despesas').update({excluida_em:new Date().toISOString()}).eq('id',d.id);
    if(error)window.alert('Não foi possível excluir.');else await carregar();
  };
  return [h('div',{class:'card'},h('h3',{},'Despesas dos últimos 12 meses'),form,aviso,h('div',{class:'scroll'},h('table',{class:'esq',style:'min-width:620px'},
    h('thead',{},h('tr',{},h('th',{},'Data'),h('th',{},'Categoria'),h('th',{},'Descrição'),h('th',{class:'n'},'Valor'),h('th',{class:'nao-imprime'},''))),
    h('tbody',{},dados.despesas.length?dados.despesas.map(d=>h('tr',{},h('td',{},dataBR(d.data)),h('td',{},C.CATEGORIAS[d.categoria]||d.categoria),h('td',{},d.descricao),h('td',{class:'n'},brl(d.valor)),
      h('td',{class:'nao-imprime'},h('button',{class:'btn',type:'button',onclick:()=>excluir(d)},'Excluir')))):h('tr',{},h('td',{colSpan:5},'Nenhuma despesa lançada.'))))))];
}
const atalho=(destino,titulo,texto)=>h('button',{class:'op',type:'button',onclick:()=>ir(destino)},h('strong',{},titulo),h('small',{},texto));
function telaFontes(){
  const f=dados.flux?.financeiro;
  const linhas=[['Clientes e validade','Banco do FluX, pelo servidor',dados.flux?'Ligado':'Falhou'],['Recebimentos do mês','Asaas (somente leitura)',f?.estado==='ok'?'Ligado':'Indisponível'],
    ['Histórico de 12 meses','Asaas (somente leitura)',temHistorico()?'Ligado':'Aguarda atualização do servidor'],['Despesas e impostos','Lançamento neste painel',dados.despesas?'Ligado':'Aguarda ativação'],['Telefone e observações','Banco do LKZ ADM',dados.fichas?'Ligado':'Aguarda ativação']];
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
function contato(c){
  if(!c.email)return null;
  if(!dados.fichas)return h('p',{class:'note'},'Telefone e observações ficam disponíveis depois da ativação no banco.');
  const nome=h('input',{class:'campo',maxLength:120,value:c.nome||'',autocomplete:'off'});
  const tel=h('input',{class:'campo',type:'tel',maxLength:32,pattern:'[+0-9\\(\\). \\-]*',value:c.telefone,autocomplete:'off'});
  const obs=h('textarea',{class:'campo',maxLength:1000,rows:3,value:c.observacao});
  const aviso=h('span',{class:'note',role:'status'}),salvar=h('button',{class:'btn'},'Salvar contato');
  return h('form',{onsubmit:async e=>{
    e.preventDefault();salvar.disabled=true;aviso.textContent='Salvando…';
    const {error}=await sb.from('central_fichas').upsert({email:c.email.toLowerCase(),nome:nome.value.trim()||null,telefone:tel.value.trim()||null,observacao:obs.value.trim()||null,atualizado_por:user.id,atualizado_em:new Date().toISOString()});
    salvar.disabled=false;
    if(error){aviso.textContent='Não foi possível salvar.';return}
    aviso.textContent='Salvo.';await carregar();
  }},h('div',{class:'f2'},h('label',{},'Nome',nome),h('label',{},'Telefone (com DDD)',tel)),h('label',{},'Observações',obs),h('div',{class:'acoes'},aviso,salvar));
}
function validade(c){
  if(c.assinatura!=='cortesia'||!c.email||c.situacao!=='ativo')return null;
  const fim=h('input',{class:'campo',type:'date',min:hoje(),max:'2099-12-31',value:c.valido_ate?.startsWith('2099')?'':c.valido_ate||'','aria-label':'Nova validade'});
  return h('div',{class:'bar-cli'},fim,h('button',{class:'btn',type:'button',onclick:e=>{
    const ate=fim.value||null;
    if(window.confirm('Alterar a cortesia de '+c.email+(ate?' para até '+dataBR(ate):' para sem prazo')+'? O cliente recebe um novo e-mail de acesso.'))
      void agir({acao:'cortesia',nome:(c.nome&&c.nome.length>=3)?c.nome:c.email,email:c.email,ate},c.nome||c.email,'Validade atualizada.',e.target);
  }},'Alterar validade'));
}
function ficha(i){
  const c=clientes()[i];if(!c)return;
  const sit=SITUACOES[c.situacao]||['nd',c.situacao],cortesia=c.assinatura==='cortesia',bloqueado=c.situacao==='bloqueado';
  const linha=(r,v)=>h('tr',{},h('th',{},r),h('td',{},v));
  const acoes=[btnFechar()];
  const fone=c.telefone.replace(/\D/g,'');
  if(fone.length>=10)acoes.push(h('a',{class:'btn',href:'https://wa.me/'+(fone.length<=11?'55':'')+fone,target:'_blank',rel:'noopener noreferrer'},'WhatsApp'));
  if(c.email)acoes.push(h('a',{class:'btn',href:'mailto:'+encodeURIComponent(c.email)},'E-mail'));
  if(c.email&&!bloqueado)acoes.push(h('button',{class:'btn',type:'button',onclick:e=>{if(window.confirm('Enviar um novo link de senha para '+c.email+'?'))void agir({acao:'reenviar',email:c.email},c.nome||c.email,'Feito.',e.target)}},'Reenviar link de senha'));
  if(!cortesia&&c.situacao==='vencido')acoes.push(h('button',{class:'btn',type:'button',onclick:e=>copiar(e.target)},'Copiar link de assinatura'));
  if(c.email&&cortesia)acoes.push(h('button',{class:'prim',type:'button',onclick:e=>{
    if(bloqueado||c.situacao==='vencido'){formulario(c);return}
    if(window.confirm('Bloquear a cortesia de '+c.email+'? Os dados do cliente não são apagados.'))void agir({acao:'revogar',email:c.email},c.nome||c.email,'Cortesia bloqueada.',e.target);
  }},bloqueado||c.situacao==='vencido'?'Liberar acesso':'Bloquear acesso'));
  abrirDlg(h('h2',{},c.nome||c.email||'Cliente'),h('p',{class:'note'},c.email||''),h('div',{class:'scroll'},h('table',{class:'esq'},h('tbody',{},
    linha('Produto','LKZ FluX'),linha('Assinatura',PLANOS[c.assinatura]||c.assinatura),linha('Válido até',dataBR(c.valido_ate)),linha('Situação',selo(sit[0],sit[1]))))),
    validade(c),h('h3',{},'Pagamentos'),historico(c),h('h3',{},'Contato'),contato(c),
    bloqueado||cortesia?null:h('p',{class:'note'},'Assinatura paga: o bloqueio não é feito por aqui.'),h('div',{class:'acoes'},acoes));
}
function formulario(c){
  const atual=c&&c.email?c:null;
  const tipo=h('select',{class:'campo','aria-label':'Tipo de acesso'},h('option',{value:'cortesia'},'Cortesia (sem cobrança)'),h('option',{value:'pago'},'Assinatura paga'));
  const nome=h('input',{class:'campo',required:true,maxLength:120,autocomplete:'off',value:atual?.nome||''});
  const email=h('input',{class:'campo',type:'email',required:true,maxLength:200,autocomplete:'off',value:atual?.email||'',readOnly:Boolean(atual)});
  const prazo=h('select',{class:'campo'},h('option',{value:''},'Sem prazo'),h('option',{value:'30'},'30 dias'),h('option',{value:'365'},'1 ano'));
  const cortesia=h('div',{},h('div',{class:'f2'},h('label',{},'Nome do cliente',nome),h('label',{},'E-mail (será o usuário)',email),h('label',{},'Validade',prazo)),
    h('p',{class:'aviso'},'O cliente recebe um e-mail com o link e cria a própria senha.'));
  const link=h('input',{class:'campo',readOnly:true,value:URL_ASSINAR,'aria-label':'Link de assinatura'});
  const pago=h('div',{hidden:true},h('p',{class:'aviso'},'Mensal R$ 9,90 ou anual R$ 99,00, por Pix. Envie o link: o acesso libera sozinho após o pagamento.'),link,
    h('div',{class:'acoes'},h('button',{class:'prim',type:'button',onclick:e=>copiar(e.target)},'Copiar link')));
  const salvar=h('button',{class:'prim'},'Liberar acesso');
  tipo.onchange=()=>{const p=tipo.value==='pago';pago.hidden=!p;cortesia.hidden=p;salvar.hidden=p;nome.required=email.required=!p};
  abrirDlg(h('h2',{},'Cadastrar cliente · LKZ FluX'),h('form',{onsubmit:e=>{
    e.preventDefault();
    if(tipo.value!=='cortesia')return;
    const ate=prazo.value?new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date(Date.now()+Number(prazo.value)*86400000)):null;
    const quem=email.value.trim();
    if(!window.confirm('Liberar o LKZ FluX como cortesia para '+quem+(ate?' até '+dataBR(ate):' sem prazo')+'?'))return;
    void agir({acao:'cortesia',nome:nome.value.trim(),email:quem,ate},quem,'Acesso liberado.',salvar);
  }},tipo,cortesia,pago,h('div',{class:'acoes'},h('button',{class:'btn',type:'button',onclick:fechar},'Cancelar'),salvar)));
}

/* ---------- navegação e desenho ---------- */
function ir(destino){rota=destino;fecharBusca();desenhar();window.scrollTo(0,0)}
let anterior='';
function desenhar(){
  if(!user)return;
  const x=C.saude(dados.flux,C.dre(dados.flux,dados.despesas,lista()));
  const item=(id,dot)=>h('button',{type:'button','aria-current':rota===id?'page':false,onclick:()=>ir(id)},dot?h('span',{class:'dot '+dot}):null,TELAS[id]);
  $('nav').replaceChildren(...['geral','clientes','dre','despesas','rel','fontes'].map(id=>item(id)),h('h2',{},'Operações'),item('flux',x.c));
  $('title').textContent=TELAS[rota];
  $('sub').textContent=dados.erro||(dados.flux?'Atualizado em '+new Date(dados.flux.atualizado_em).toLocaleString('pt-BR'):'Consultando…');
  const t=C.dre(dados.flux,dados.despesas,lista());
  let v;
  if(rota==='geral')v=[indicadores(t),cartaoSaude(t),h('div',{class:'grid two'},grafico(),alertas())];
  else if(rota==='clientes')v=telaClientes();
  else if(rota==='dre')v=[tabelaDre()];
  else if(rota==='despesas')v=telaDespesas();
  else if(rota==='rel')v=[h('div',{class:'grid ops'},atalho('dre','DRE gerencial','Receita, despesas e resultado.'),atalho('geral','Resumo executivo','Indicadores, saúde e alertas.'),atalho('clientes','Clientes','Assinaturas e validade.'),atalho('despesas','Despesas','Lançamentos de 12 meses.'))];
  else if(rota==='fontes')v=[telaFontes()];
  else v=[cartaoSaude(t),indicadores(t),h('div',{class:'grid two'},grafico(),tabelaDre()),quadroClientes()];
  if(['geral','clientes','dre','despesas','flux'].includes(rota))v.push(h('button',{class:'btn nao-imprime',type:'button',onclick:()=>window.print()},'Imprimir ou salvar PDF'));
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
})();
