/* LKZ ADM · Centro de comando: busca no menu, ocultar valores e visão consolidada.
 * Só mostra números que vieram de uma fonte real; o que não está ligado aparece como "sem dados". */
(function(){
'use strict';
const CHAVE_OCULTAR='lkz-adm-ocultar-valores';
const VALOR=/R\$[\s\u00a0]*-?\d[\d.]*(?:,\d+)?/g;
const MASCARA='R$ ••••';
// Operações cadastradas. "fonte" só existe quando há leitura real ligada.
const OPERACOES=[
  {id:'flux',nome:'LKZ FluX',ramo:'Assinatura · finanças pessoais',fonte:'flux'},
  {id:'serv',nome:'Serviços Lacrose',ramo:'Projetos e consultoria'},
  {id:'liberty',nome:'LibertyOS',ramo:'Gestão de estética'},
  {id:'barber',nome:'BarbarOS',ramo:'Gestão de barbearias'},
  {id:'escala',nome:'LKZ Escala',ramo:'Escalas de trabalho'},
  {id:'nexos',nome:'Bahia Nexos',ramo:'Provedor de internet'},
  {id:'fuel',nome:'LKZ Fuel',ramo:'Postos de combustível'}
];
const APELIDOS={
  dre:'resultado lucro prejuizo margem despesas impostos receita demonstrativo',
  relatorios:'exportar pdf imprimir documentos resumo',
  assinantes:'clientes assinatura plano vencimento acesso produto cadastro',
  fontes:'integracoes asaas kiwify banco ofx configuracao',
  op_serv:'consultoria projetos sites redes',op_nexos:'provedor internet fibra telecom',op_liberty:'clinicas estetica agenda',
  op_barber:'barbearia salao',op_escala:'escalas turnos trabalho kiwify',op_fuel:'postos combustivel',
  consolidado:'inicio visao geral consolidada resumo saude financeira dre receita lucro relatorio painel comando',
  overview:'central prioridades pendencias hoje',
  systems:'produtos liberty barbaros aplicativos',
  flux:'assinantes pagamentos recebimentos pix asaas cobranca atraso mensalidade',
  finance:'dinheiro minutas propostas contratos',
  crm:'pipeline funil vendas negociacao',
  oca:'agente automacao tarefas',
  conversations:'mensagens whatsapp chat conversas',
  leads:'leads prospectos negocios',
  clients:'cadastro contatos empresas pessoas',
  followups:'retorno ligacao lembrete calendario',
  approvals:'aprovar excecoes pendentes',
  settings:'senha mfa seguranca usuarios acesso permissoes'
};
const semAcento=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function node(tag,cls,value){
  const n=document.createElement(tag);if(cls)n.className=cls;
  if(value!==undefined)n.textContent=String(value);return n;
}
const dinheiro=v=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v);

/* ---------- ocultar valores em todas as telas ---------- */
const originais=new Map();
let oculto=false;
try{oculto=localStorage.getItem(CHAVE_OCULTAR)==='1'}catch{/* preferência opcional */}
function mascarar(no){
  if(!oculto)return;
  if(no.nodeType===3){
    const texto=no.nodeValue,novo=texto.replace(VALOR,MASCARA);
    if(novo!==texto){originais.set(no,texto);no.nodeValue=novo}
    return;
  }
  if(no.nodeType!==1||no.tagName==='SCRIPT'||no.tagName==='STYLE')return;
  for(const filho of no.childNodes)mascarar(filho);
}
function definirOculto(valor){
  oculto=Boolean(valor);
  try{localStorage.setItem(CHAVE_OCULTAR,oculto?'1':'0')}catch{/* preferência opcional */}
  if(oculto)mascarar(document.body);
  else{for(const [no,texto] of originais)if(no.isConnected)no.nodeValue=texto;originais.clear()}
  const botao=document.getElementById('olho');
  if(botao){botao.textContent=oculto?'Mostrar valores':'Ocultar valores';botao.setAttribute('aria-pressed',String(oculto))}
}
new MutationObserver(lista=>{
  for(const no of originais.keys())if(!no.isConnected)originais.delete(no);
  if(!oculto)return;
  for(const m of lista){
    if(m.type==='characterData')mascarar(m.target);
    else for(const no of m.addedNodes)mascarar(no);
  }
}).observe(document.body,{subtree:true,childList:true,characterData:true});
const olho=document.getElementById('olho');
if(olho)olho.onclick=()=>definirOculto(!oculto);
definirOculto(oculto);

/* ---------- busca no menu ---------- */
function procurar(itens,consulta){
  const termos=semAcento(consulta).split(/\s+/).filter(Boolean);
  if(!termos.length)return [];
  return itens.filter(i=>{const alvo=semAcento(i.titulo+' '+i.grupo+' '+i.apelidos);return termos.every(t=>alvo.includes(t))})
    .sort((a,b)=>Number(semAcento(b.titulo).includes(termos[0]))-Number(semAcento(a.titulo).includes(termos[0])));
}
const campo=document.getElementById('menuBusca'),lista=document.getElementById('menuRes');
if(campo&&lista){
  const itens=[...document.querySelectorAll('.sidebar [data-view]')].map(b=>({
    botao:b,titulo:b.textContent.trim(),
    grupo:b.closest('.nav-group')?.querySelector('small')?.textContent.trim()||'',
    apelidos:APELIDOS[b.dataset.view]||''
  }));
  let achados=[],ativo=0;
  const fechar=()=>{lista.hidden=true;lista.replaceChildren();campo.setAttribute('aria-expanded','false');campo.removeAttribute('aria-activedescendant')};
  const abrir=item=>{campo.value='';fechar();campo.blur();item.botao.click()};
  const marcar=()=>{
    [...lista.children].forEach((o,i)=>{o.classList.toggle('on',i===ativo);o.setAttribute('aria-selected',String(i===ativo))});
    if(achados.length)campo.setAttribute('aria-activedescendant','res-'+ativo);
  };
  const desenhar=()=>{
    if(!campo.value.trim())return fechar();
    achados=procurar(itens,campo.value);ativo=0;
    lista.replaceChildren(...achados.map((item,i)=>{
      const o=node('button','res');o.type='button';o.id='res-'+i;o.setAttribute('role','option');
      o.append(node('strong','',item.titulo),node('small','',item.grupo));
      o.onmousedown=e=>e.preventDefault();o.onclick=()=>abrir(item);return o;
    }));
    if(!achados.length)lista.append(node('p','res-vazio','Nada encontrado no menu.'));
    lista.hidden=false;campo.setAttribute('aria-expanded','true');marcar();
  };
  campo.oninput=desenhar;campo.onfocus=desenhar;campo.onblur=fechar;
  campo.onkeydown=e=>{
    if(e.key==='Escape'){campo.value='';fechar();return}
    if(!achados.length||lista.hidden)return;
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();ativo=(ativo+(e.key==='ArrowDown'?1:-1)+achados.length)%achados.length;marcar()}
    else if(e.key==='Enter'){e.preventDefault();abrir(achados[ativo])}
  };
  document.addEventListener('keydown',e=>{
    if(e.key!=='/'||e.ctrlKey||e.metaKey||document.getElementById('app').hidden)return;
    if(e.target.closest?.('input,textarea,select,[contenteditable]'))return;
    e.preventDefault();campo.focus();
  });
}

/* ---------- visão consolidada ---------- */
function cartao(classe,titulo,valor,nota,ordem){
  const a=node('article',classe);a.style.setProperty('--i',ordem);
  a.append(node('span','',titulo),node('strong','',valor),node('small','',nota));return a;
}
function situacao(flux){
  if(!flux)return ['nd','Sem dados'];
  if(flux.financeiro?.estado!=='ok')return ['warn','Financeiro indisponível'];
  return flux.financeiro.atrasado>0?['warn','Com atraso']:['ok','Sem atrasos'];
}
const assinantes=d=>d.clientes.filter(c=>c.situacao==='ativo'&&c.assinatura!=='cortesia').length;
function desenharConsolidado(alvo,{crm,flux,erro,abrir}){
  const ok=flux?.financeiro?.estado==='ok',f=ok?flux.financeiro:null;
  const motivo=erro||(flux&&!ok?'O Asaas não respondeu':'Consultando…');
  const ligadas=flux?1:0,cobertura=ligadas+' de '+OPERACOES.length+' operações conectadas';
  const aviso=node('p','cc-aviso');
  aviso.textContent=erro?erro:'Os totais abaixo somam apenas o que está ligado: '+cobertura+'. Nenhum número é estimado.';
  if(erro)aviso.classList.add('cc-erro');
  const kpis=node('div','cc-kpis');
  kpis.append(
    cartao('cc-kpi','Recebido no mês',ok?dinheiro(f.recebido_bruto):'sem dados',ok?cobertura:motivo,0),
    cartao('cc-kpi','Líquido no mês',ok?dinheiro(f.recebido_liquido):'sem dados',ok?'após tarifas do Asaas':motivo,1),
    cartao('cc-kpi','Em atraso',ok?dinheiro(f.atrasado):'sem dados',ok?f.cobrancas_atrasadas+' cobrança(s)':motivo,2),
    cartao('cc-kpi','Assinantes pagantes',flux?assinantes(flux):'sem dados',flux?flux.clientes.filter(c=>c.assinatura==='cortesia').length+' cortesia(s) à parte':motivo,3),
    cartao('cc-kpi','Despesas','sem dados','lançamento ainda não implantado',4),
    cartao('cc-kpi','Resultado (DRE)','sem dados','depende das despesas',5));
  const ops=node('div','cc-ops');
  OPERACOES.forEach((op,i)=>{
    const dados=op.fonte==='flux'?flux:null;
    const [cor,texto]=op.fonte?situacao(dados):['nd','Não conectado'];
    const c=node('button','cc-op'+(op.fonte?' cc-ativa':' cc-off'));
    c.style.setProperty('--i',6+i);
    const topo=node('span','cc-topo');topo.append(node('strong','',op.nome),node('span','cc-selo '+cor,texto));
    const valor=dados&&dados.financeiro?.estado==='ok'?dinheiro(dados.financeiro.recebido_bruto):'sem dados';
    c.append(topo,node('small','',op.ramo),node('b','',valor),
      node('small','',dados?assinantes(dados)+' assinante(s) pagante(s) · abrir':op.fonte?motivo:'aguardando ligação'));
    c.type='button';c.onclick=()=>abrir(op.fonte?op.id:'op_'+op.id);
    ops.append(c);
  });
  const comercial=node('div','cc-kpis cc-crm');
  [['Oportunidades abertas',crm.abertas,'leads'],['Retornos atrasados',crm.atrasados,'followups'],
   ['Retornos hoje',crm.hoje,'followups'],['Aprovações pendentes',crm.aprovacoes,'approvals'],
   ['Atendimentos na caixa',crm.atendimentos,'conversations'],['Clientes cadastrados',crm.clientes,'clients']]
  .forEach(([titulo,valor,destino],i)=>{
    const c=node('button','cc-kpi');c.type='button';c.style.setProperty('--i',i);
    c.append(node('span','',titulo),node('strong','',valor),node('small','',crm.parcial&&destino!=='clients'?'só registros carregados · abrir':'abrir'));
    c.onclick=()=>abrir(destino);comercial.append(c);
  });
  alvo.replaceChildren(aviso,node('h2','cc-titulo','Financeiro do mês'),kpis,
    node('h2','cc-titulo','Operações'),ops,node('h2','cc-titulo','Comercial · CRM da Lacrose'),
    ...(crm.parcial?[node('p','cc-aviso cc-erro','Carga parcial: o limite de registros foi atingido. Os números do comercial podem ser maiores que os mostrados.')]:[]),comercial);
}
async function montarConsolidado({target,sb,crm,abrir}){
  const raiz=node('div','cc');target.replaceChildren(raiz);
  desenharConsolidado(raiz,{crm,abrir});
  let flux=null,erro='';
  try{
    if(!window.LKZPainelFlux)throw new Error('Leitura do FluX indisponível. Atualize a página.');
    flux=await window.LKZPainelFlux.buscar({sb});
  }catch(e){erro=e.message}
  if(!raiz.isConnected)return; // o usuário já trocou de tela
  raiz.classList.add('cc-pronto');
  desenharConsolidado(raiz,{crm,abrir,flux,erro});
}
/* ---------- demais telas ---------- */
const TITULOS={
  dre:['DRE gerencial','Visão de gestão do mês atual. Não substitui a contabilidade.'],
  relatorios:['Relatórios','Resumos prontos para consultar, imprimir ou salvar em PDF.'],
  assinantes:['Clientes por produto','Assinantes das operações ligadas e liberação de acesso.'],
  fontes:['Fontes de dados','O que está ligado ao painel e o que ainda falta.']
};
for(const op of OPERACOES)if(!op.fonte)TITULOS['op_'+op.id]=[op.nome,op.ramo];
const PLANOS={mensal:'Mensal',anual:'Anual',cortesia:'Cortesia'};
const SITUACOES={ativo:'Ativo',vencido:'Vencido',bloqueado:'Bloqueado'};
const dataBR=d=>!d?'—':d.startsWith('2099')?'sem prazo':d.split('-').reverse().join('/');
function tabela(cabecalho,linhas,vazio){
  const caixa=node('div','cc-tabela'),t=node('table'),h=node('tr'),corpo=node('tbody'),topo=node('thead');
  for(const x of cabecalho)h.append(node('th','',x));
  topo.append(h);
  for(const l of linhas){const tr=node('tr',l.classe||'');(l.celulas||l).forEach((x,i)=>{const td=node('td');td.dataset.rotulo=cabecalho[i];if(x&&x.nodeType)td.append(x);else td.textContent=String(x);tr.append(td)});corpo.append(tr)}
  if(!linhas.length){const tr=node('tr'),td=node('td','',vazio);td.colSpan=cabecalho.length;tr.append(td);corpo.append(tr)}
  t.append(topo,corpo);caixa.append(t);return caixa;
}
function linhasDre(flux){
  const f=flux?.financeiro?.estado==='ok'?flux.financeiro:null;
  const v=x=>f?dinheiro(x):'sem dados';
  const real={'Receita bruta recebida':v(f?.recebido_bruto),'(-) Tarifas de pagamento':v(f?f.recebido_bruto-f.recebido_liquido:0),'Receita líquida recebida':v(f?.recebido_liquido)};
  return ['Receita bruta recebida','(-) Tarifas de pagamento','Receita líquida recebida','(-) Impostos','(-) Custos do serviço','(-) Despesas operacionais','Resultado operacional'].map(nome=>{
    const valor=real[nome]??'sem dados';
    return {classe:nome.startsWith('(-)')?'':'cc-total',celulas:[nome,valor,real[nome]&&f?valor+' (parcial)':'sem dados']};
  });
}
function atalho(titulo,texto,destino,abrir,ordem){
  const b=node('button','cc-op cc-ativa');b.type='button';b.style.setProperty('--i',ordem);
  b.append(node('strong','',titulo),node('small','',texto));b.onclick=()=>abrir(destino);return b;
}
function fontes(flux,erro){
  const asaas=flux?.financeiro?.estado==='ok'?'Ligado · somente leitura':erro?'Falhou nesta consulta':'Indisponível nesta consulta';
  return tabela(['Dado','Fonte','Situação'],[
    ['Assinantes do LKZ FluX','Banco do FluX, pelo servidor',flux?'Ligado · somente leitura':'Falhou nesta consulta'],
    ['Recebimentos do LKZ FluX','Asaas',asaas],
    ['Funil, retornos e clientes','Banco do LKZ ADM','Ligado'],
    ['Vendas do LKZ Escala','Kiwify','Não ligado'],
    ['Demais produtos','Banco de cada produto','Não ligado'],
    ['Serviços Lacrose','Cobranças e contratos','Não ligado'],
    ['Despesas e impostos','Lançamento no ADM ou extrato OFX','Ainda não implantado'],
    ['Histórico de 12 meses (gráficos)','Asaas','Ainda não implantado']
  ],'');
}
function telaAssinantes(flux,acesso){
  const caixa=node('div'),filtro=node('input','cc-filtro');
  filtro.type='search';filtro.placeholder='Filtrar por nome, e-mail, produto, plano ou situação';filtro.setAttribute('aria-label','Filtrar clientes');filtro.autocomplete='off';
  const linhas=flux.clientes.map(c=>[c.nome||c.email||'Sem e-mail',c.email||'—','LKZ FluX',PLANOS[c.assinatura]||c.assinatura,dataBR(c.valido_ate),SITUACOES[c.situacao]||c.situacao,...(acesso?[window.LKZAcessos.acoes(c,acesso)]:[])]);
  let lista=node('div');
  const desenhar=()=>{
    const termos=semAcento(filtro.value).split(/\s+/).filter(Boolean);
    const nova=tabela(['Cliente','E-mail','Produto','Assinatura','Válido até','Situação',...(acesso?['Ações']:[])],
      linhas.filter(l=>{const alvo=semAcento(l.slice(0,6).join(' '));return termos.every(t=>alvo.includes(t))}),'Nenhum cliente encontrado.');
      nova.classList.add('cc-pilha');
    lista.replaceWith(nova);lista=nova;
  };
  filtro.oninput=desenhar;
    if(acesso){
      caixa.append(window.LKZAcessos.barra(acesso));
    }
    caixa.append(filtro,lista);desenhar();
  caixa.append(node('p','cc-nota','O valor por assinante ainda não vem da fonte. Liberação de acesso: só LKZ FluX por enquanto. Os cadastros comerciais continuam em CRM › Clientes.'));
  return caixa;
}
function desenharTela(raiz,tela,flux,erro,abrir,carregando,acesso,recado){
  const partes=[];
  if(erro)partes.push(node('p','cc-aviso cc-erro',erro));
  if(carregando)partes.push(node('p','cc-aviso','Consultando…'));
    // O resultado da ação aparece mesmo se a lista não puder ser recarregada.
    if(recado){const r=node('p','cc-aviso',recado);r.setAttribute('role','status');partes.push(r)}
  if(tela==='dre'){
    partes.push(tabela(['Linha','LKZ FluX','Consolidado'],linhasDre(flux),''),
      node('p','cc-nota','Regime de caixa, mês atual, só o FluX. Impostos, custos e despesas ainda não são lançados, por isso não há resultado.'));
  }else if(tela==='relatorios'){
    const g=node('div','cc-ops');
    g.append(atalho('Resumo executivo','Indicadores, operações e comercial.','consolidado',abrir,0),
      atalho('DRE gerencial','Receita recebida e o que ainda falta.','dre',abrir,1),
      atalho('Clientes por produto','Assinantes e validade.','assinantes',abrir,2),
      atalho('Situação das fontes','O que está ligado.','fontes',abrir,3));
    partes.push(g,node('p','cc-nota','Abra um relatório e use "Imprimir ou salvar PDF".'));
  }else if(tela==='assinantes'){
    if(flux)partes.push(telaAssinantes(flux,acesso));else if(!carregando)partes.push(node('p','cc-nota','Sem dados.'));
  }else if(tela==='fontes'){
    if(!carregando)partes.push(fontes(flux,erro));
  }else{
    const vazio=node('article','cc-op cc-off');
    vazio.append(node('span','cc-selo nd','Não conectado'),node('b','','sem dados'),node('small','','Nenhuma fonte de receita ou despesa ligada. O painel não estima saúde financeira.'));
    const b=node('button','cta','Ver fontes de dados');b.type='button';b.onclick=()=>abrir('fontes');
    partes.push(vazio,b);
  }
  if(['dre','assinantes','fontes'].includes(tela)){
    const p=node('button','cc-imprimir','Imprimir ou salvar PDF');p.type='button';p.onclick=()=>window.print();partes.push(p);
  }
  raiz.replaceChildren(...partes);
}
async function montarTela({target,sb,tela,abrir,recado}){
  const raiz=node('div','cc');target.replaceChildren(raiz);
  const precisa=['dre','assinantes','fontes'].includes(tela);
  desenharTela(raiz,tela,null,'',abrir,precisa,null,recado);
  if(!precisa)return;
  let flux=null,erro='';
  try{flux=await window.LKZPainelFlux.buscar({sb})}catch(e){erro=e.message}
  if(!raiz.isConnected)return;
  // Depois de cadastrar, recarrega a lista do servidor e mostra o resultado.
    const acesso=window.LKZAcessos?{sb,recarregar:texto=>{if(raiz.isConnected)montarTela({target,sb,tela,abrir,recado:texto})}}:null;
    desenharTela(raiz,tela,flux,erro,abrir,false,acesso,recado);
}
window.LKZComando={montarConsolidado,montarTela,procurar,titulos:TITULOS,tem:v=>Object.hasOwn(TITULOS,v),linhasDre};
})();
