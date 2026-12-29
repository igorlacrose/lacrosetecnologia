/* LKZ ADM · LKZ FluX (somente leitura). Os dados vêm da função painel-resumo, que exige MFA.
 * Nada é guardado no navegador além da preferência de ocultar valores. */
(function(){
'use strict';
const URL_RESUMO='https://yfhzzqtojoldvjrztqxz.supabase.co/functions/v1/painel-resumo';
const CHAVE_OCULTAR='lkz-adm-ocultar-valores';
const situacoes={ativo:'Ativo',vencido:'Vencido',bloqueado:'Bloqueado'};
const planos={mensal:'Mensal',anual:'Anual',cortesia:'Cortesia'};

function node(tag,cls,value){
  const n=document.createElement(tag);
  if(cls)n.className=cls;
  if(value!==undefined)n.textContent=String(value);
  return n;
}
const data=d=>!d?'—':d.startsWith('2099')?'sem prazo':d.split('-').reverse().join('/');
const semAcento=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function dinheiro(v,oculto){
  if(oculto)return 'R$ ••••';
  return new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v);
}
function lerOculto(){try{return localStorage.getItem(CHAVE_OCULTAR)==='1'}catch{return false}}
function guardarOculto(v){try{localStorage.setItem(CHAVE_OCULTAR,v?'1':'0')}catch{/* preferência opcional */}}

function cartao(titulo,valor,nota){
  const a=node('article','kpi');
  a.append(node('span','',titulo),node('strong','',valor),node('small','',nota));
  return a;
}
function cartoes(d,oculto){
  const f=d.financeiro||{};
  const ok=f.estado==='ok';
  const motivo=f.estado==='falha'?'O Asaas não respondeu':'Chave de leitura do Asaas não configurada';
  const grade=node('div','flux-kpis');
  grade.append(
    cartao('Assinantes ativos',d.clientes.filter(c=>c.situacao==='ativo'&&c.assinatura!=='cortesia').length,
      d.clientes.filter(c=>c.assinatura==='cortesia').length+' cortesia(s) · '+d.contas+' conta(s) criada(s)'),
    cartao('Recebido no mês',ok?dinheiro(f.recebido_bruto,oculto):'sem dados',ok?f.pagamentos+' pagamento(s) · Asaas':motivo),
    cartao('Líquido no mês',ok?dinheiro(f.recebido_liquido,oculto):'sem dados',ok?'após tarifas · Asaas':motivo),
    cartao('Em atraso',ok?dinheiro(f.atrasado,oculto):'sem dados',ok?f.cobrancas_atrasadas+' cobrança(s) · Asaas':motivo));
  return grade;
}
function tabela(clientes){
  const caixa=node('div','flux-tabela');
  if(!clientes.length){caixa.append(node('p','empty','Nenhum assinante encontrado.'));return caixa}
  const t=node('table'),head=node('tr'),corpo=node('tbody'),thead=node('thead');
  for(const h of ['Cliente','Assinatura','Válido até','Situação'])head.append(node('th','',h));
  thead.append(head);
  for(const c of clientes){
    const tr=node('tr'),quem=node('td');
    quem.append(node('strong','',c.nome||c.email||'Sem e-mail'));
    if(c.nome&&c.email)quem.append(node('small','',c.email));
    const sit=node('td');sit.append(node('span','flux-selo '+(situacoes[c.situacao]?c.situacao:''),situacoes[c.situacao]||c.situacao));
    tr.append(quem,node('td','',planos[c.assinatura]||c.assinatura),node('td','',data(c.valido_ate)),sit);
    corpo.append(tr);
  }
  t.append(thead,corpo);caixa.append(t);return caixa;
}

async function buscar(sb,fetcher){
  const {data:{session}}=await sb.auth.getSession();
  if(!session?.access_token)throw new Error('Sessão encerrada. Entre novamente.');
  let r;
  try{
    r=await fetcher(URL_RESUMO,{method:'POST',headers:{authorization:'Bearer '+session.access_token},
      cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000)});
  }catch{throw new Error('Não foi possível falar com o FluX. Verifique a conexão e tente de novo.')}
  if(r.status===401)throw new Error('Acesso negado: o FluX não reconheceu seu usuário com MFA.');
  if(!r.ok)throw new Error('O FluX não conseguiu montar o resumo agora. Nenhum número foi estimado.');
  return r.json();
}

async function mount({target,sb,fetcher=window.fetch.bind(window)}){
  const painel=node('section','panel flux-painel');
  target.replaceChildren(painel);
  painel.append(node('h2','','LKZ FluX'));
  const status=node('p','support-note','Consultando…');status.setAttribute('role','status');
  painel.append(status);
  let d;
  try{d=await buscar(sb,fetcher)}
  catch(erro){
    if(!painel.isConnected)return;
    status.textContent=erro.message;status.classList.add('flux-erro');
    const de_novo=node('button','','Tentar de novo');de_novo.type='button';
    de_novo.onclick=()=>mount({target,sb,fetcher});
    painel.append(de_novo);return;
  }
  if(!painel.isConnected)return; // o usuário já trocou de tela
  let oculto=lerOculto();
  status.textContent='Somente leitura · atualizado em '+new Date(d.atualizado_em).toLocaleString('pt-BR')+' · fonte: FluX e Asaas';
  const ferramentas=node('div','flux-ferramentas');
  const filtro=node('input');filtro.type='search';filtro.placeholder='Filtrar por nome, e-mail, plano ou situação';
  filtro.setAttribute('aria-label','Filtrar assinantes');filtro.autocomplete='off';
  const olho=node('button');olho.type='button';
  ferramentas.append(filtro,olho);
  let grade=node('div'),lista=node('div');
  painel.append(ferramentas,grade,lista);
  const desenharValores=()=>{
    olho.textContent=oculto?'Mostrar valores':'Ocultar valores';olho.setAttribute('aria-pressed',String(oculto));
    const nova=cartoes(d,oculto);grade.replaceWith(nova);grade=nova;
  };
  const desenharLista=()=>{
    const termos=semAcento(filtro.value).split(/\s+/).filter(Boolean);
    const achados=d.clientes.filter(c=>{
      const alvo=semAcento([c.nome,c.email,planos[c.assinatura],situacoes[c.situacao]].join(' '));
      return termos.every(t=>alvo.includes(t));
    });
    const nova=tabela(achados);lista.replaceWith(nova);lista=nova;
  };
  olho.onclick=()=>{oculto=!oculto;guardarOculto(oculto);desenharValores()};
  filtro.oninput=desenharLista;
  desenharValores();desenharLista();
}
window.LKZPainelFlux={mount};
})();
