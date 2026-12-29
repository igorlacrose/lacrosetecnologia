/* LKZ ADM · Financeiro: contas a pagar, a receber e extrato, pessoal e empresa.
 * Só registra o que o dono informa. Nada aqui paga, cobra ou transfere dinheiro. */
(function(){
'use strict';
const DRE={imposto:'Impostos',custo:'Custos do serviço',operacional:'Despesas operacionais',marketing:'Marketing'};
const SUGESTOES=['Moradia','Alimentação','Transporte','Saúde','Educação','Lazer','Família','Cartão','Impostos','Fornecedores','Salário','Serviços prestados','Vendas','imposto','custo','operacional','marketing'];
// Soma n meses mantendo o dia; meses curtos usam o último dia.
function somarMeses(iso,n){
  const [a,m,d]=iso.split('-').map(Number),ultimo=new Date(Date.UTC(a,m+n,0)).getUTCDate();
  return new Date(Date.UTC(a,m-1+n,Math.min(d,ultimo))).toISOString().slice(0,10);
}
function centavos(t){
  const v=String(t).trim().replace(/\.(?=\d{3}(\D|$))/g,'').replace(',','.');
  if(!/^\d{1,9}(\.\d{1,2})?$/.test(v)||Number(v)<=0)throw new Error('Valor inválido. Use o formato 1.250,90.');
  return Math.round(Number(v)*100);
}
function resumo(lista,mes,dia){
  const fim=somarMeses(mes+'-01',1),soma=l=>l.reduce((a,x)=>a+Number(x.centavos),0);
  const pagos=lista.filter(x=>x.pago_em&&x.pago_em.startsWith(mes));
  const abertos=lista.filter(x=>!x.pago_em&&x.vencimento<fim);
  const entrou=soma(pagos.filter(x=>x.tipo==='entrada')),saiu=soma(pagos.filter(x=>x.tipo==='saida'));
  const receber=soma(abertos.filter(x=>x.tipo==='entrada')),pagar=soma(abertos.filter(x=>x.tipo==='saida'));
  return{entrou,saiu,receber,pagar,realizado:entrou-saiu,previsto:entrou-saiu+receber-pagar,vencidos:lista.filter(x=>!x.pago_em&&x.vencimento<dia)};
}
// Lê o arquivo de backup do app de controle financeiro (versão 2) e devolve lançamentos já quitados.
function doBackup(texto){
  const b=JSON.parse(texto);
  if(b?.format!=='lacrose-flux-local'||b.version!==2||!Array.isArray(b.transactions)||b.transactions.length>50000)throw new Error('Este arquivo não é um backup reconhecido.');
  return b.transactions.map(x=>{
    if(typeof x?.id!=='string'||!x.id||x.id.length>100||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||!['income','expense'].includes(x.type)||!Number.isSafeInteger(x.cents)||x.cents<=0||x.cents>99999999900)
      throw new Error('O backup contém um lançamento inválido. Nada foi importado.');
    return{escopo:'pessoal',tipo:x.type==='income'?'entrada':'saida',descricao:String(x.description||'').trim().slice(0,200).padEnd(2,'.'),categoria:String(x.category||'').trim().slice(0,80)||'Outros',
      centavos:x.cents,vencimento:x.date,pago_em:x.date,origem:'backup:'+x.id};
  });
}
// Saídas pagas da empresa viram as despesas do DRE.
const despesasDre=lista=>lista===null?null:lista.filter(x=>x.escopo==='empresa'&&x.tipo==='saida'&&x.pago_em)
  .map(x=>({data:x.pago_em,categoria:DRE[x.categoria.toLowerCase()]?x.categoria.toLowerCase():'operacional',valor:Number(x.centavos)/100}));

async function ler(sb){
  const todos=[];
  for(let de=0;;de+=1000){
    const {data,error}=await sb.from('financeiro_lancamentos').select('id,escopo,tipo,descricao,categoria,centavos,vencimento,pago_em')
      .is('excluido_em',null).order('vencimento').order('id').range(de,de+999);
    if(error)throw error;
    todos.push(...data);
    if(data.length<1000)return todos;
  }
}

function criar(u){
  const {h}=u;
  let aba='resumo',escopo='tudo',mes='';
  const din=c=>u.brl(c/100);
  const doEscopo=()=>(u.lista()||[]).filter(x=>escopo==='tudo'||x.escopo===escopo);
  const botoes=(rotulo,opcoes,atual,muda)=>h('div',{class:'seg chips',role:'group','aria-label':rotulo},opcoes.map(([v,t])=>h('button',{type:'button','aria-pressed':String(atual===v),onclick:()=>muda(v)},t)));
  async function mudar(id,campos){
    const {error}=await u.sb().from('financeiro_lancamentos').update({...campos,atualizado_em:new Date().toISOString()}).eq('id',id);
    if(error){window.alert('Não foi possível salvar. Atualize e tente de novo.');return}
    await u.recarregar();
  }
  function editar(x,tipoInicial){
    const campo=extra=>h('input',{class:'campo',autocomplete:'off',...extra});
    const escolha=(opcoes,v)=>{const s=h('select',{class:'campo'},opcoes.map(([k,t])=>h('option',{value:k},t)));s.value=v;return s};
    const tipo=escolha([['saida','Conta a pagar (saída)'],['entrada','Conta a receber (entrada)']],x?.tipo||tipoInicial||'saida');
    const onde=escolha([['pessoal','Pessoal'],['empresa','Empresa']],x?.escopo||(escopo==='empresa'?'empresa':'pessoal'));
    const desc=campo({required:true,minLength:2,maxLength:200,value:x?.descricao||''});
    const cat=campo({required:true,maxLength:80,value:x?.categoria||'',list:'fin-cat'});cat.setAttribute('list','fin-cat');
    const valor=campo({required:true,inputMode:'decimal',maxLength:14,placeholder:'0,00',value:x?(x.centavos/100).toFixed(2).replace('.',','):''});
    const venc=campo({type:'date',required:true,value:x?.vencimento||u.hoje()});
    const pago=campo({type:'date',max:u.hoje(),value:x?.pago_em||''});
    const vezes=campo({type:'number',min:1,max:60,value:1});
    const aviso=h('p',{class:'down',role:'alert'}),salvar=h('button',{class:'prim'},'Salvar');
    // Um identificador por linha: repetir o envio depois de falha de rede não duplica a conta.
    const marca=crypto.randomUUID();
    u.abrirDlg(h('h2',{},x?'Editar lançamento':'Novo lançamento'),h('form',{autocomplete:'off',onsubmit:async e=>{
      e.preventDefault();salvar.disabled=true;aviso.textContent='';
      try{
        const base={tipo:tipo.value,escopo:onde.value,descricao:desc.value.trim(),categoria:cat.value.trim(),centavos:centavos(valor.value)};
        const tabela=u.sb().from('financeiro_lancamentos');
        let r;
        if(x)r=await tabela.update({...base,vencimento:venc.value,pago_em:pago.value||null,atualizado_em:new Date().toISOString()}).eq('id',x.id);
        else{
          const n=Math.min(60,Math.max(1,Number(vezes.value)||1));
          r=await tabela.upsert(Array.from({length:n},(_,i)=>({...base,descricao:n>1?base.descricao.slice(0,188)+' ('+(i+1)+'/'+n+')':base.descricao,
            vencimento:somarMeses(venc.value,i),pago_em:i===0&&pago.value?pago.value:null,origem:'novo:'+marca+':'+i})),{onConflict:'dono,origem',ignoreDuplicates:true});
        }
        if(r.error)throw new Error('Não foi possível salvar (código '+(r.error.code||'sem código')+').');
      }catch(err){aviso.textContent=err.message;salvar.disabled=false;return}
      u.fechar();await u.recarregar();
    }},h('div',{class:'f2'},h('label',{},'Tipo',tipo),h('label',{},'De quem é',onde),h('label',{},'Descrição',desc),h('label',{},'Categoria',cat),h('label',{},'Valor (R$)',valor),
      h('label',{},'Vencimento',venc),h('label',{},'Pago/recebido em (vazio = em aberto)',pago),x?null:h('label',{},'Repetir por quantos meses',vezes)),
      h('datalist',{id:'fin-cat'},SUGESTOES.map(v=>h('option',{value:v}))),
      h('p',{class:'note'},'Na empresa, use imposto, custo, operacional ou marketing para separar no DRE. Outras categorias entram como operacional.'),
      aviso,h('div',{class:'acoes'},h('button',{class:'btn',type:'button',onclick:u.fechar},'Cancelar'),salvar)));
  }
  function tabela(linhas,vazio){
    const dia=u.hoje();
    return h('div',{class:'scroll'},h('table',{class:'esq',style:'min-width:640px'},h('thead',{},h('tr',{},h('th',{},'Data'),h('th',{},'Descrição'),h('th',{class:'n'},'Valor'),h('th',{},'Situação'),h('th',{class:'nao-imprime'},''))),
      h('tbody',{},linhas.length?linhas.map(x=>{
        const entrada=x.tipo==='entrada',situ=x.pago_em?['ok',entrada?'Recebido':'Pago']:x.vencimento<dia?['warn','Vencido']:['nd','Em aberto'];
        return h('tr',{},h('td',{},u.dataBR(x.pago_em||x.vencimento)),h('td',{},x.descricao,h('br'),h('span',{class:'note'},x.categoria+' · '+(x.escopo==='empresa'?'Empresa':'Pessoal'))),
          h('td',{class:'n'},(entrada?'+ ':'− ')+din(x.centavos)),h('td',{},u.selo(situ[0],situ[1])),
          h('td',{class:'nao-imprime acoes-linha'},h('button',{class:'btn',type:'button',onclick:()=>void mudar(x.id,{pago_em:x.pago_em?null:dia})},x.pago_em?'Reabrir':entrada?'Recebi':'Paguei'),
            h('button',{class:'btn',type:'button',onclick:()=>editar(x)},'Editar'),
            h('button',{class:'btn',type:'button',onclick:()=>{if(window.confirm('Excluir "'+x.descricao+'"?'))void mudar(x.id,{excluido_em:new Date().toISOString()})}},'Excluir')));
      }):h('tr',{},h('td',{colSpan:5},vazio)))));
  }
  function exportar(){
    const cel=v=>{let t=String(v??'');if(/^[=+\-@\t\r]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"'};
    const linhas=[['Vencimento','Pago em','Tipo','De quem','Categoria','Descrição','Valor'],...doEscopo().map(x=>[u.dataBR(x.vencimento),x.pago_em?u.dataBR(x.pago_em):'',x.tipo,x.escopo,x.categoria,x.descricao,(x.centavos/100).toFixed(2).replace('.',',')])];
    const url=URL.createObjectURL(new Blob(['\ufeff'+linhas.map(l=>l.map(cel).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    h('a',{href:url,download:'financeiro-'+u.hoje()+'.csv'}).click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function importar(input){
    const arq=input.files?.[0];if(!arq)return;
    try{
      if(arq.size>10*1024*1024)throw new Error('O arquivo passa de 10 MB.');
      const linhas=doBackup(await arq.text());
      if(!window.confirm('Importar '+linhas.length+' lançamento(s) como Pessoal? Os que já foram importados não se repetem.'))return;
      for(let i=0;i<linhas.length;i+=500){
        const {error}=await u.sb().from('financeiro_lancamentos').upsert(linhas.slice(i,i+500),{onConflict:'dono,origem',ignoreDuplicates:true});
        if(error)throw new Error('A importação parou no meio. Importe o mesmo arquivo de novo para completar.');
      }
      window.alert('Importação concluída.');await u.recarregar();
    }catch(e){window.alert(e instanceof SyntaxError?'Este arquivo não é um backup reconhecido.':e.message)}
    finally{input.value=''}
  }
  function categorias(l){
    const m=new Map();
    for(const x of l)if(x.tipo==='saida'&&x.pago_em?.startsWith(mes))m.set(x.categoria,(m.get(x.categoria)||0)+Number(x.centavos));
    const top=[...m].sort((a,b)=>b[1]-a[1]).slice(0,6);
    return h('div',{class:'card'},h('h3',{},'Para onde foi o dinheiro'),top.length?top.map(([c,v])=>h('div',{class:'cat'},h('span',{},c),h('b',{},din(v)),
      u.ocultar()?null:h('i',{style:'width:'+Math.max(2,Math.round(v/top[0][1]*100))+'%'}))):h('p',{class:'note'},'Nenhuma saída paga neste mês.'));
  }
  function tela(){
    if(u.lista()===null)return[h('div',{class:'card'},h('h3',{},'Financeiro'),h('p',{class:'note'},u.consultando()?'Consultando…':'O financeiro ainda não foi ativado no banco, ou não pôde ser lido agora.'))];
    mes=mes||u.hoje().slice(0,7);
    const l=doEscopo(),r=resumo(l,mes,u.hoje()),fim=somarMeses(mes+'-01',1);
    const sel=h('input',{class:'campo mes',type:'month',value:mes,'aria-label':'Mês',onchange:e=>{if(e.target.value){mes=e.target.value;u.desenhar()}}});
    const arquivo=h('input',{type:'file',accept:'.json,application/json',hidden:true,onchange:e=>void importar(e.target)});
    const topo=h('div',{class:'card nao-imprime'},h('div',{class:'bar-cli'},sel,
      h('button',{class:'prim',type:'button',onclick:()=>editar(null,aba==='receber'?'entrada':'saida')},'+ Novo lançamento'),
      h('button',{class:'btn',type:'button',onclick:()=>arquivo.click()},'Importar backup'),h('button',{class:'btn',type:'button',onclick:exportar},'Exportar CSV'),arquivo),
      botoes('Área',[['resumo','Resumo'],['pagar','A pagar'],['receber','A receber'],['extrato','Extrato']],aba,v=>{aba=v;u.desenhar()}),
      botoes('De quem',[['tudo','Tudo'],['pessoal','Pessoal'],['empresa','Empresa']],escopo,v=>{escopo=v;u.desenhar()}));
    const abertos=t=>l.filter(x=>x.tipo===t&&!x.pago_em&&x.vencimento<fim);
    let corpo;
    if(aba==='resumo')corpo=[h('div',{class:'grid kpis'},u.cartao('Resultado do mês',din(r.realizado),'entrou '+din(r.entrou)+' · saiu '+din(r.saiu)),
      u.cartao('A receber',din(r.receber),'até o fim do mês'),u.cartao('A pagar',din(r.pagar),'até o fim do mês'),u.cartao('Previsão do mês',din(r.previsto),'se tudo em aberto se confirmar')),
      h('div',{class:'grid two'},h('div',{class:'card'},h('h3',{},'Vencidos ('+r.vencidos.length+')'),tabela(r.vencidos,'Nada vencido.')),categorias(l))];
    else if(aba==='extrato')corpo=[h('div',{class:'card'},h('h3',{},'Extrato do mês'),tabela(l.filter(x=>x.pago_em?.startsWith(mes)).sort((a,b)=>b.pago_em.localeCompare(a.pago_em)),'Nada pago ou recebido neste mês.'))];
    else{const t=aba==='receber'?'entrada':'saida';corpo=[h('div',{class:'card'},h('h3',{},(aba==='receber'?'Contas a receber':'Contas a pagar')+' · '+din(aba==='receber'?r.receber:r.pagar)),tabela(abertos(t),'Nada em aberto até o fim deste mês.'))]}
    return[topo,...corpo];
  }
  return{tela,limpar(){aba='resumo';escopo='tudo';mes=''},abrir(a){aba=a;mes=''}};
}
window.LKZFinanceiro={criar,ler,resumo,somarMeses,doBackup,despesasDre,centavos};
})();
