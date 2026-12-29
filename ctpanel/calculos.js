/* LKZ ADM · Central: contas puras. Número sem fonte é null ("sem dados"), nunca estimado. */
(function(){
'use strict';
const CATEGORIAS={imposto:'Impostos',custo:'Custos do serviço',operacional:'Despesas operacionais',marketing:'Marketing'};
const centavos=v=>Math.round(v*100)/100;
// Os últimos n meses terminando no mês de "hoje" (AAAA-MM-DD), do mais antigo ao atual.
function meses(hoje,n){
  let a=Number(hoje.slice(0,4)),m=Number(hoje.slice(5,7));
  const l=[];
  for(let i=0;i<n;i++){l.unshift(a+'-'+String(m).padStart(2,'0'));if(--m===0){m=12;a--}}
  return l;
}
function receitaDoMes(flux,mes){
  const f=flux&&flux.financeiro;
  if(!f||f.estado!=='ok')return null;
  if(Array.isArray(f.historico))return f.historico.find(h=>h.mes===mes)||{mes,bruto:0,liquido:0,pagamentos:0};
  return f.mes===mes?{mes,bruto:f.recebido_bruto,liquido:f.recebido_liquido,pagamentos:f.pagamentos}:null;
}
// DRE de caixa dos meses pedidos. despesas=null quando o lançamento não está disponível.
function dre(flux,despesas,lista){
  const receitas=lista.map(m=>receitaDoMes(flux,m));
  const temReceita=receitas.length>0&&receitas.every(Boolean);
  const bruta=temReceita?centavos(receitas.reduce((a,r)=>a+r.bruto,0)):null;
  const liquida=temReceita?centavos(receitas.reduce((a,r)=>a+r.liquido,0)):null;
  const doPeriodo=despesas?despesas.filter(d=>lista.includes(String(d.data).slice(0,7))):[];
  const lancado=doPeriodo.length>0;
  const por={};
  for(const k of Object.keys(CATEGORIAS))por[k]=lancado?centavos(doPeriodo.filter(d=>d.categoria===k).reduce((a,d)=>a+Number(d.valor),0)):null;
  const total=lancado?centavos(Object.values(por).reduce((a,v)=>a+v,0)):null;
  const resultado=temReceita&&lancado?centavos(liquida-total):null;
  return {bruta,taxas:temReceita?centavos(bruta-liquida):null,liquida,...por,despesas:total,resultado,
    margem:resultado!==null&&bruta>0?resultado/bruta:null};
}
function saude(flux,t){
  const f=flux&&flux.financeiro;
  if(!f||f.estado!=='ok')return{c:'nd',s:'Sem dados',p:'O financeiro do Asaas não está disponível.'};
  if(t.resultado!==null&&t.resultado<0)return{c:'err',s:'Crítico',p:'Despesas maiores que a receita líquida no período.'};
  if(f.atrasado>0)return{c:'warn',s:'Atenção',p:f.cobrancas_atrasadas+' cobrança(s) em atraso.'};
  if(t.resultado===null)return{c:'nd',s:'Parcial',p:'Sem atrasos. Lance as despesas para ver o resultado.'};
  if(t.margem!==null&&t.margem<0.15)return{c:'warn',s:'Atenção',p:'Margem abaixo de 15%.'};
  return{c:'ok',s:'Saudável',p:'Resultado positivo e sem atrasos.'};
}
const diasAte=(data,hoje)=>Math.round((Date.parse(data)-Date.parse(hoje))/864e5);
// Quem precisa de ação: vencidos e quem vence em até 7 dias.
function atencao(clientes,hoje){
  return clientes.map((c,indice)=>{
    if(c.situacao==='vencido')return{indice,c,rotulo:'Vencido'};
    const d=c.situacao==='ativo'&&c.valido_ate?diasAte(c.valido_ate,hoje):99;
    return d<=7?{indice,c,rotulo:'Vence logo',dias:d}:null;
  }).filter(Boolean);
}
window.LKZCalculos={CATEGORIAS,meses,receitaDoMes,dre,saude,atencao};
})();
