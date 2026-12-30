/* LKZ ADM · Financeiro > Bancos: saldos, cartões e extrato lidos no servidor. Só consulta.
 * Fica separado dos lançamentos para não contar a mesma despesa duas vezes. */
(function(){
'use strict';
const MOTIVOS={sem_configuracao:'Falta cadastrar as chaves da Pluggy no servidor.',chave_recusada:'A Pluggy recusou a chave. Confira o Client ID e o Secret (o Secret vence a cada 180 dias).',
  indisponivel:'A Pluggy não respondeu agora. Tente de novo em instantes.'};
const somaDe=l=>l.reduce((a,x)=>a+(x.centavos||0),0);
// Um valor que o banco não informou torna o total desconhecido, nunca zero.
const completo=(l,campo)=>l.some(x=>x[campo]===null||x[campo]===undefined)?null:l.reduce((a,x)=>a+x[campo],0);
// O banco nem sempre classifica o pagamento de fatura, e ele entrava como gasto além das compras.
// Reconhece o par: saída de uma conta e crédito de pagamento, de mesmo valor, num cartão, com até 3 dias.
function pagamentosDeFatura(l){
  const creditos=l.filter(x=>x.cartao&&x.tipo==='entrada'&&/pag|pgto|payment/i.test(x.descricao+' '+x.categoria));
  const pares=new Set(),dia=x=>Date.parse(x.data+'T00:00:00Z')/864e5;
  for(const saida of l.filter(x=>!x.cartao&&x.tipo==='saida').sort((a,b)=>a.data.localeCompare(b.data))){
    const par=creditos.filter(c=>!pares.has(c.id)&&c.centavos===saida.centavos&&Math.abs(dia(c)-dia(saida))<=3)
      .sort((a,b)=>Math.abs(dia(a)-dia(saida))-Math.abs(dia(b)-dia(saida)))[0];
    if(par){pares.add(par.id);pares.add(saida.id)}
  }
  return pares;
}
// Aceita um mês (AAAA-MM) ou uma lista de meses do período escolhido.
function totais(dados,mes){
  const meses=[].concat(mes),pagos=pagamentosDeFatura(dados.lancamentos);
  const doMes=dados.lancamentos.filter(x=>meses.includes(x.data.slice(0,7))).map(x=>pagos.has(x.id)?{...x,interno:true}:x),validos=doMes.filter(x=>!x.interno);
  const contas=dados.contas.filter(c=>c.tipo==='conta'),cartoes=dados.contas.filter(c=>c.tipo==='cartao');
  return{doMes,saldo:completo(contas,'saldo'),usado:completo(cartoes,'saldo'),livre:completo(cartoes,'disponivel'),
    entrou:somaDe(validos.filter(x=>x.tipo==='entrada'&&!x.cartao)),
    // Compra no cartão é gasto; estorno no cartão abate do gasto.
    saiu:somaDe(validos.filter(x=>x.tipo==='saida'))-somaDe(validos.filter(x=>x.tipo==='entrada'&&x.cartao))};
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
  const tab=(titulos,linhas,vazio)=>h('div',{class:'scroll'},h('table',{class:'esq',style:'min-width:640px'},h('thead',{},h('tr',{},titulos.map(([t,n])=>h('th',{class:n?'n':''},t)))),
    h('tbody',{},linhas.length?linhas:h('tr',{},h('td',{colSpan:titulos.length},vazio)))));
  const atualizar=()=>h('button',{class:'btn nao-imprime',type:'button',onclick:()=>{dados=null;erro='';u.desenhar()}},'Atualizar bancos');
  function tela(mes){
    if(!dados&&!erro){void carregar();return[h('div',{class:'card'},h('h3',{},'Bancos'),h('p',{class:'note',role:'status'},'Consultando os bancos…'))]}
    if(!dados)return[h('div',{class:'card'},h('h3',{},'Bancos'),h('p',{class:'note',role:'status'},erro),atualizar())];
    const t=totais(dados,mes),avisos=dados.conexoes.filter(c=>c.estado!=='ok').map(c=>c.banco+(c.estado==='atualizar'?': renove a autorização no Pluggy Passport.':': não foi possível ler agora.'));
    if(mes<dados.desde.slice(0,7))avisos.push('O extrato dos bancos cobre só os últimos 12 meses.');
    if(dados.truncado)avisos.push('Há mais movimentações do que o painel carrega; os totais podem estar incompletos.');
    return[
      h('div',{class:'grid kpis'},u.cartao('Saldo em contas',din(t.saldo),'hoje'),u.cartao('Usado nos cartões',din(t.usado),'inclui parcelas'),u.cartao('Limite livre',din(t.livre),'nos cartões'),
        u.cartao('Entrou nas contas',din(t.entrou),'no mês escolhido'),u.cartao('Gastos no mês',din(t.saiu),'contas e cartões')),
      h('div',{class:'card'},h('h3',{},'Contas e cartões'),avisos.map(a=>h('p',{class:'down',role:'alert'},a)),
        tab([['Banco'],['Saldo / usado',1],['Limite livre',1],['Última fatura']],dados.contas.map(c=>h('tr',{},
          h('td',{},c.banco,h('br'),h('span',{class:'note'},(c.tipo==='cartao'?'Cartão':'Conta')+' · '+c.nome)),h('td',{class:'n'},din(c.saldo)),h('td',{class:'n'},c.tipo==='cartao'?din(c.disponivel):'—'),
          h('td',{},c.fatura?[u.dataBR(c.fatura.vencimento)+' · '+din(c.fatura.total),h('br'),h('span',{class:'note'},'mínimo '+din(c.fatura.minimo))]:'—'))),'Nenhuma conta encontrada.'),
        atualizar()),
      h('div',{class:'card'},h('h3',{},'Movimentações dos bancos'),
        tab([['Data'],['Descrição'],['Valor',1]],t.doMes.slice(0,aberta?300:CURTA).map(x=>h('tr',{},h('td',{},u.dataBR(x.data)),
          h('td',{},x.descricao,h('br'),h('span',{class:'note'},x.banco+(x.cartao?' · cartão':'')+' · '+x.categoria+(x.pendente?' · pendente':'')+(x.interno?' · fora dos totais':''))),
          h('td',{class:'n'},(x.tipo==='entrada'?'+ ':'− ')+din(x.centavos)))),'Nenhuma movimentação neste mês.'),
        t.doMes.length>CURTA?h('button',{class:'btn nao-imprime',type:'button','aria-expanded':String(aberta),onclick:()=>{aberta=!aberta;u.desenhar()}},
          aberta?'Encolher movimentações':'Ver todas ('+t.doMes.length+')'):null,
        aberta&&t.doMes.length>300?h('p',{class:'note'},'Mostrando as 300 mais recentes; os totais consideram todas.'):null,
        h('p',{class:'note'},'Não somam com os seus lançamentos, para não contar em dobro. Transferências entre suas contas, aplicações e pagamento de fatura ficam fora dos totais. O banco atualiza cerca de uma vez por dia.'))];
  }
  // Resumo na Visão consolidada: os mesmos totais, sem misturar com o resultado da empresa.
  function geral(meses){
    const titulo=h('h3',{},'Meu dinheiro nos bancos');
    if(!dados&&!erro){void carregar();return h('div',{class:'card',style:'margin-bottom:14px'},titulo,h('p',{class:'note',role:'status'},'Consultando os bancos…'))}
    if(!dados)return h('div',{class:'card',style:'margin-bottom:14px'},titulo,h('p',{class:'note',role:'status'},erro),atualizar());
    const t=totais(dados,meses),periodo=meses.length>1?'em '+meses.length+' meses':'no mês',ruins=dados.conexoes.filter(c=>c.estado!=='ok').map(c=>c.banco);
    return h('div',{style:'margin-bottom:14px'},h('div',{class:'grid kpis'},u.cartao('Saldo nos bancos',din(t.saldo),'contas, hoje'),u.cartao('Usado nos cartões',din(t.usado),'inclui parcelas'),
      u.cartao('Limite livre',din(t.livre),'nos cartões'),u.cartao('Entrou '+periodo,din(t.entrou),'nas contas'),u.cartao('Gastos '+periodo,din(t.saiu),'contas e cartões')),
      ruins.length?h('p',{class:'down',role:'alert'},'Os totais podem estar desatualizados ou incompletos. Falha na leitura ou autorização a renovar: '+ruins.join(', ')+'.'):null,
      dados.truncado?h('p',{class:'down',role:'alert'},'Há mais movimentações do que o painel carrega; os totais podem estar incompletos.'):null);
  }
  return{tela,geral,limpar(){vez++;dados=null;erro='';consultando=false}};
}
window.LKZBancos={criar,totais};
})();
