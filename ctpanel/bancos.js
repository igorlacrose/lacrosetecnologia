/* LKZ ADM · Financeiro > Bancos: saldos, cartões e extrato lidos no servidor. Só consulta.
 * Fica separado dos lançamentos para não contar a mesma despesa duas vezes. */
(function(){
'use strict';
const MOTIVOS={sem_configuracao:'Falta cadastrar as chaves da Pluggy no servidor.',chave_recusada:'A Pluggy recusou a chave. Confira o Client ID e o Secret (o Secret vence a cada 180 dias).',
  indisponivel:'A Pluggy não respondeu agora. Tente de novo em instantes.'};
const somaDe=l=>l.reduce((a,x)=>a+(x.centavos||0),0);
// Um valor que o banco não informou torna o total desconhecido, nunca zero.
const completo=(l,campo)=>l.some(x=>x[campo]===null||x[campo]===undefined)?null:l.reduce((a,x)=>a+x[campo],0);
// O banco classifica mal vários movimentos e o mesmo dinheiro aparecia duas vezes. Estas regras marcam o
// que não é gasto nem receita. Olham todos os lançamentos, para valer também na virada do mês.
const PAGOU_FATURA=/pagamento (de )?fatura|pagamento recebido|pgto\.? ?boleto/i;   // crédito dentro do cartão
const SAIDA_FATURA=/^pagamento (de )?(fatura|cart[aã]o de cr[eé]dito)/i;                                      // débito na conta
const SALDO_ANTERIOR=/total da fatura anterior|saldo (da fatura )?anterior/i;
const CREDITO_DO_CARTAO=/cr[eé]dito para pix via cart|valor adicionado (na conta )?por cart/i;
const PAGO_NO_CREDITO=/^pix cr[eé]dito |- boleto no cr[eé]dito$/i;
const DEVOLUCAO=/devolu[cç]|estorno/i;
const DEVOLVI=/^devolu[cç][aã]o (de )?pix/i;                                     // devolvi o que recebi a mais
const dia=x=>Date.parse(x.data+'T00:00:00Z')/864e5;
function foraDosTotais(l){
  const fora=new Set(),comCartao=new Set(l.filter(x=>x.cartao).map(x=>x.banco));
  const ordem=[...l].sort((a,b)=>a.data.localeCompare(b.data));
  const contas=ordem.filter(x=>!x.cartao),saidas=contas.filter(x=>x.tipo==='saida'),entradas=contas.filter(x=>x.tipo==='entrada');
  // O parceiro mais próximo no tempo que ainda não foi usado.
  const par=(lista,x,dias,usados)=>lista.filter(y=>!usados.has(y.id)&&y.centavos===x.centavos&&Math.abs(dia(y)-dia(x))<=dias)
    .sort((a,b)=>Math.abs(dia(a)-dia(x))-Math.abs(dia(b)-dia(x)))[0];
  for(const x of ordem){
    if(x.cartao&&x.tipo==='entrada'&&PAGOU_FATURA.test(x.descricao))fora.add(x.id);      // senão abatia dos gastos
    if(x.cartao&&x.tipo==='saida'&&SALDO_ANTERIOR.test(x.descricao))fora.add(x.id);
    if(!x.cartao&&x.tipo==='entrada'&&/empr[eé]stimo recebido/i.test(x.descricao))fora.add(x.id); // é dívida, não receita
  }
  // Pix e boleto no crédito: a despesa fica no cartão (com juros e parcelas); as duas pontas na conta saem.
  for(const x of contas){
    if(!comCartao.has(x.banco))continue;                                                 // sem o cartão, a conta é a única prova
    if(x.tipo==='saida'&&(PAGO_NO_CREDITO.test(x.descricao)||SAIDA_FATURA.test(x.descricao)))fora.add(x.id);
    if(x.tipo==='entrada'&&(CREDITO_DO_CARTAO.test(x.descricao)||PAGO_NO_CREDITO.test(x.descricao)))fora.add(x.id);
  }
  // Nubank: o crédito entra na conta e o Pix sai em seguida, com o mesmo valor.
  const usadas=new Set();
  for(const c of entradas.filter(x=>fora.has(x.id)&&/valor adicionado/i.test(x.descricao))){
    const s=par(saidas.filter(y=>y.banco===c.banco&&!fora.has(y.id)),c,1,usadas);
    if(s){usadas.add(s.id);fora.add(s.id)}
  }
  // Fatura paga sem a palavra "fatura" (boleto ou Pix): casa com o crédito no cartão, até 3 dias.
  // As que dizem "fatura" escolhem primeiro, para outra saída de mesmo valor não tomar o lugar delas.
  const creditos=ordem.filter(x=>x.cartao&&x.tipo==='entrada'&&PAGOU_FATURA.test(x.descricao)),quitados=new Set();
  // Entre várias candidatas vence o par mais próximo no tempo, depois o do mesmo banco.
  const pares=[];
  for(const s of saidas.filter(x=>!x.interno))for(const c of creditos){
    const distancia=Math.abs(dia(c)-dia(s));
    if(c.centavos===s.centavos&&distancia<=3)pares.push({s,c,ordem:[SAIDA_FATURA.test(s.descricao)?0:1,distancia,s.banco===c.banco?0:1]});
  }
  const pagas=new Set();
  for(const {s,c} of pares.sort((a,b)=>a.ordem[0]-b.ordem[0]||a.ordem[1]-b.ordem[1]||a.ordem[2]-b.ordem[2])){
    if(!pagas.has(s.id)&&!quitados.has(c.id)){pagas.add(s.id);quitados.add(c.id);fora.add(s.id)}
  }
  // Dinheiro devolvido ou compra estornada na própria conta: as duas pontas se anulam.
  const anuladas=new Set();
  for(const x of contas.filter(y=>DEVOLUCAO.test(y.descricao)&&!fora.has(y.id))){
    const o=par(contas.filter(y=>y.conta===x.conta&&y.tipo!==x.tipo&&!fora.has(y.id)&&!y.interno),x,2,anuladas);
    if(o){anuladas.add(o.id);fora.add(o.id);fora.add(x.id)}
  }
  return fora;
}
// Avisa antes de os números ficarem velhos sem ninguém perceber.
function alertas(conexoes,agora){
  const dias=t=>(Date.parse(t)-agora)/864e5;
  return conexoes.flatMap(c=>[
    c.atualizado_em&&dias(c.atualizado_em)<-3?c.banco+': sem atualização há '+Math.floor(-dias(c.atualizado_em))+' dias.':null,
    c.consentimento_ate&&dias(c.consentimento_ate)<30?c.banco+': a autorização vence em '+Math.max(0,Math.floor(dias(c.consentimento_ate)))+' dias. Renove no Pluggy Passport.':null,
  ]).filter(Boolean);
}
// As marcas valem para o extrato inteiro: calcula uma vez por leitura, não a cada mês do gráfico.
const marcas=new WeakMap();
const foraDe=l=>marcas.get(l)||marcas.set(l,foraDosTotais(l)).get(l);
// Aceita um mês (AAAA-MM) ou uma lista de meses do período escolhido.
function totais(dados,mes){
  const meses=[].concat(mes),fora=foraDe(dados.lancamentos);
  const doMes=dados.lancamentos.filter(x=>meses.includes(x.data.slice(0,7))).map(x=>fora.has(x.id)?{...x,interno:true}:x),validos=doMes.filter(x=>!x.interno);
  // Devolução que sobrou sem par (valor diferente do recebido) não é gasto: diminui o que entrou.
  const devolvido=somaDe(validos.filter(x=>x.tipo==='saida'&&!x.cartao&&DEVOLVI.test(x.descricao)));
  const contas=dados.contas.filter(c=>c.tipo==='conta'),cartoes=dados.contas.filter(c=>c.tipo==='cartao');
  return{doMes,saldo:completo(contas,'saldo'),usado:completo(cartoes,'saldo'),livre:completo(cartoes,'disponivel'),
    entrou:somaDe(validos.filter(x=>x.tipo==='entrada'&&!x.cartao))-devolvido,
    // Compra no cartão é gasto; estorno no cartão abate do gasto.
    saiu:somaDe(validos.filter(x=>x.tipo==='saida'))-devolvido-somaDe(validos.filter(x=>x.tipo==='entrada'&&x.cartao))};
}
function criar(u){
  const {h}=u;
  let dados=null,erro='',consultando=false,vez=0,aberta=false;
  const CURTA=8;
  async function carregar(){
    if(consultando)return;
    const minha=++vez;consultando=true;erro='';
    try{
      const {data,error}=await u.sb().functions.invoke('bancos-resumo',{body:{}});
      if(minha!==vez)return;
      if(error)throw error;
      if(data?.estado!=='ok'){dados=null;erro=MOTIVOS[data?.estado]||'Os bancos não puderam ser lidos agora.'}else dados=data;
    }catch{if(minha!==vez)return;dados=null;erro='A leitura dos bancos ainda não está ativa no servidor, ou falhou agora.'}
    consultando=false;u.desenhar();
  }
  const din=c=>c===null||c===undefined?'—':u.brl(c/100);
  const tab=(titulos,linhas,vazio,tipo='')=>h('div',{class:'scroll'},h('table',{class:'esq'+tipo,style:'min-width:640px'},h('thead',{},h('tr',{},titulos.map(([t,n])=>h('th',{class:n?'n':''},t)))),
    h('tbody',{},linhas.length?linhas:h('tr',{},h('td',{colSpan:titulos.length},vazio)))));
  const atualizar=()=>h('button',{class:'btn nao-imprime',type:'button',onclick:()=>{dados=null;erro='';u.desenhar()}},'Atualizar bancos');
  function tela(mes){
    if(!dados&&!erro){void carregar();return[h('div',{class:'card'},h('h3',{},'Bancos'),h('p',{class:'note',role:'status'},'Consultando os bancos…'))]}
    if(!dados)return[h('div',{class:'card'},h('h3',{},'Bancos'),h('p',{class:'note',role:'status'},erro),atualizar())];
    const t=totais(dados,mes),avisos=dados.conexoes.filter(c=>c.estado!=='ok').map(c=>c.banco+(c.estado==='atualizar'?': renove a autorização no Pluggy Passport.':c.estado==='parcial'?': o banco não atualizou todos os dados; saldo, limite ou movimentações podem estar atrasados.':': não foi possível ler agora.'));
    avisos.push(...alertas(dados.conexoes,Date.now()));
    if(mes<dados.desde.slice(0,7))avisos.push('O extrato dos bancos cobre só os últimos 12 meses.');
    if(dados.truncado)avisos.push('Há mais movimentações do que o painel carrega; os totais podem estar incompletos.');
    return[
      h('div',{class:'grid kpis'},u.cartao('Saldo em contas',din(t.saldo),'hoje'),u.cartao('Usado nos cartões',din(t.usado),'inclui parcelas'),u.cartao('Limite livre',din(t.livre),'nos cartões'),
        u.cartao('Entrou nas contas',din(t.entrou),'no mês escolhido'),u.cartao('Gastos no mês',din(t.saiu),'contas e cartões')),
      grafico(),
      h('div',{class:'card'},h('h3',{},'Contas e cartões'),avisos.map(a=>h('p',{class:'down',role:'alert'},a)),
        tab([['Banco'],['Saldo / usado',1],['Limite livre',1],['Última fatura']],dados.contas.map(c=>h('tr',{},
          h('td',{},c.banco,h('br'),h('span',{class:'note'},(c.tipo==='cartao'?'Cartão':'Conta')+' · '+c.nome)),h('td',{class:'n','data-l':c.tipo==='cartao'?'Usado':'Saldo'},din(c.saldo)),h('td',{class:'n'},c.tipo==='cartao'?din(c.disponivel):'—'),
          h('td',{},c.fatura?[u.dataBR(c.fatura.vencimento)+' · '+din(c.fatura.total),h('br'),h('span',{class:'note'},'mínimo '+din(c.fatura.minimo))]:'—'))),'Nenhuma conta encontrada.'),
        atualizar()),
      h('div',{class:'card'},h('h3',{},'Movimentações dos bancos'),
        tab([['Data'],['Descrição'],['Valor',1]],t.doMes.slice(0,aberta?300:CURTA).map(x=>h('tr',{},h('td',{},u.dataBR(x.data)),
          h('td',{},x.descricao,h('br'),h('span',{class:'note'},x.banco+(x.cartao?' · cartão':'')+' · '+x.categoria+(x.pendente?' · pendente':'')+(x.interno?' · fora dos totais':!x.cartao&&x.tipo==='saida'&&DEVOLVI.test(x.descricao)?' · abate das entradas':''))),
          h('td',{class:'n'},(x.tipo==='entrada'?'+ ':'− ')+din(x.centavos)))),'Nenhuma movimentação neste mês.',' mov'),
        t.doMes.length>CURTA?h('button',{class:'btn nao-imprime',type:'button','aria-expanded':String(aberta),onclick:()=>{aberta=!aberta;u.desenhar()}},
          aberta?'Encolher movimentações':'Ver todas ('+t.doMes.length+')'):null,
        aberta&&t.doMes.length>300?h('p',{class:'note'},'Mostrando as 300 mais recentes; os totais consideram todas.'):null,
        h('p',{class:'note'},'Não somam com os seus lançamentos, para não contar em dobro. Transferências entre suas contas, aplicações, pagamento de fatura, devoluções e empréstimo recebido ficam fora dos totais. Valor recebido a mais e devolvido diminui o que entrou. Pix ou boleto no crédito conta uma vez, no cartão. O banco atualiza cerca de uma vez por dia.'))];
  }
  // Doze meses de entradas e gastos, com as mesmas regras dos totais.
  function grafico(){
    const primeiro=dados.desde.slice(0,7);
    const d=u.meses().filter(m=>m>=primeiro).map(m=>{const t=totais(dados,m);return{m,r:Math.max(0,t.entrou)/100,d:Math.max(0,t.saiu)/100}});
    return u.barras('Meu dinheiro nos bancos · 12 meses',['Entrou','Gastos'],d,'Gastos','Pessoal: contas e cartões conectados. Não soma com o resultado da empresa.');
  }
  // Resumo na Visão consolidada: os mesmos totais, sem misturar com o resultado da empresa.
  function geral(meses){
    const titulo=h('h3',{},'Meu dinheiro nos bancos');
    if(!dados&&!erro){void carregar();return h('div',{class:'card',style:'margin-bottom:14px'},titulo,h('p',{class:'note',role:'status'},'Consultando os bancos…'))}
    if(!dados)return h('div',{class:'card',style:'margin-bottom:14px'},titulo,h('p',{class:'note',role:'status'},erro),atualizar());
    const t=totais(dados,meses),periodo=meses.length>1?'em '+meses.length+' meses':'no mês',ruins=dados.conexoes.filter(c=>c.estado!=='ok').map(c=>c.banco);
    return h('div',{style:'margin-bottom:14px'},h('div',{class:'grid kpis'},u.cartao('Saldo nos bancos',din(t.saldo),'contas, hoje'),u.cartao('Usado nos cartões',din(t.usado),'inclui parcelas'),
      u.cartao('Limite livre',din(t.livre),'nos cartões'),u.cartao('Entrou '+periodo,din(t.entrou),'nas contas'),u.cartao('Gastos '+periodo,din(t.saiu),'contas e cartões')),
      ruins.length?h('p',{class:'down',role:'alert'},'Os totais podem estar desatualizados ou incompletos. Confira em Financeiro > Bancos: '+ruins.join(', ')+'.'):null,
      alertas(dados.conexoes,Date.now()).map(a=>h('p',{class:'down',role:'alert'},a)),
      dados.truncado?h('p',{class:'down',role:'alert'},'Há mais movimentações do que o painel carrega; os totais podem estar incompletos.'):null,
      grafico());
  }
  return{tela,geral,limpar(){vez++;dados=null;erro='';consultando=false}};
}
window.LKZBancos={criar,totais,alertas};
})();
