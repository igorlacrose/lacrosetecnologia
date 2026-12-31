/* LKZ ADM · saldos, cartões e extrato do dono via Pluggy (Open Finance). Só leitura:
 * as únicas chamadas à Pluggy são o login da aplicação e consultas GET. Nada é gravado. */
const API='https://api.pluggy.ai';
const ORIGENS=['https://lacrosetecnologia.com.br','https://www.lacrosetecnologia.com.br'];
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PAGINAS=30,MAX_CONEXOES=5;

const diaBahia=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bahia'}).format(d);
const BANCOS=[[/nu ?pagamentos|nubank/i,'Nubank'],[/mercado ?pago/i,'Mercado Pago'],[/caixa/i,'Caixa'],[/neon/i,'Neon']];
export const nomeBanco=nomes=>BANCOS.find(([re])=>nomes.some(n=>re.test(n||'')))?.[1]||null;
// Data sem hora (meia-noite UTC) é mantida; com hora, vira o dia local.
export const dataLocal=t=>{
  const s=String(t||'');
  if(!/^\d{4}-\d{2}-\d{2}/.test(s))return null;
  if(s.length===10||s.includes('T00:00:00'))return s.slice(0,10);
  const d=new Date(s);return Number.isNaN(d.getTime())?null:diaBahia(d);
};
const centavos=v=>Number.isFinite(Number(v))&&v!==null&&v!==''?Math.round(Number(v)*100):null;
const texto=(v,n)=>String(v??'').slice(0,n);
// Transferência entre contas próprias, aplicação/resgate e pagamento de fatura não são gasto nem receita.
// Rendimentos, juros e dividendos de investimentos são receita e continuam nos totais.
export const interno=t=>!/proceeds|dividend/i.test(String(t.category||''))&&(/^(03|04)/.test(String(t.categoryId||''))||String(t.categoryId||'')==='05100000'
  ||/same person transfer|credit card payment|^investments/i.test(String(t.category||'')));

function lancamento(t,conta){
  const data=dataLocal(t.date),valor=centavos(t.amountInAccountCurrency??t.amount);
  if(!data||valor===null||!['DEBIT','CREDIT'].includes(t.type))return null;
  return{id:texto(t.id,60),conta:conta.id,banco:conta.banco,cartao:conta.tipo==='cartao',data,descricao:texto(t.description,160),
    categoria:texto(t.category,60)||'Sem categoria',centavos:Math.abs(valor),tipo:t.type==='CREDIT'?'entrada':'saida',pendente:t.status==='PENDING',interno:interno(t)};
}

export function criarHandler({env,fetch,autenticar,agora=()=>new Date()}){
  const cab=origem=>({'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',vary:'Origin',
    ...(ORIGENS.includes(origem)?{'access-control-allow-origin':origem,'access-control-allow-headers':'authorization, apikey, content-type, x-client-info','access-control-allow-methods':'POST, OPTIONS'}:{})});
  return async req=>{
    const origem=req.headers.get('origin')||'';
    const sai=(status,corpo)=>new Response(JSON.stringify(corpo),{status,headers:cab(origem)});
    if(req.method==='OPTIONS')return new Response(null,{status:ORIGENS.includes(origem)?204:403,headers:cab(origem)});
    if(req.method!=='POST')return sai(405,{error:'metodo'});
    if(!ORIGENS.includes(origem))return sai(403,{error:'origem'});
    const token=/^Bearer (\S+)$/.exec(req.headers.get('authorization')||'')?.[1];
    if(!token)return sai(401,{error:'login'});
    let quem=null;
    try{quem=await autenticar(token)}catch{quem=null}
    if(!quem)return sai(401,{error:'login'});
    // Dados bancários pessoais: só o dono, com MFA. Outros administradores não entram.
    if(quem.aal!=='aal2'||!quem.operador||!env.BANCOS_DONO||quem.id!==env.BANCOS_DONO)return sai(403,{error:'sem_permissao'});
    const itens=String(env.PLUGGY_ITEM_IDS||'').split(/[\s,;]+/).filter(x=>UUID.test(x)).slice(0,MAX_CONEXOES);
    if(!env.PLUGGY_CLIENT_ID||!env.PLUGGY_CLIENT_SECRET||!itens.length)return sai(200,{estado:'sem_configuracao'});

    let chave;
    try{
      const r=await fetch(API+'/auth',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({clientId:env.PLUGGY_CLIENT_ID,clientSecret:env.PLUGGY_CLIENT_SECRET}),signal:AbortSignal.timeout(15000)});
      if(!r.ok)return sai(200,{estado:r.status<500?'chave_recusada':'indisponivel'});
      chave=(await r.json()).apiKey;
    }catch{return sai(200,{estado:'indisponivel'})}
    const pegar=async caminho=>{
      const r=await fetch(API+caminho,{method:'GET',headers:{'X-API-KEY':chave},signal:AbortSignal.timeout(20000)});
      if(!r.ok)throw new Error('pluggy '+r.status);
      return r.json();
    };
    const hoje=diaBahia(agora()),[a,m]=hoje.split('-').map(Number);
    const desde=new Date(Date.UTC(a,m-12,1)).toISOString().slice(0,10); // mês atual e os 11 anteriores

    let truncado=false;
    const partes=await Promise.all(itens.map(async(id,i)=>{
      const conexao={banco:'Conexão '+(i+1),estado:'falha',atualizado_em:null,consentimento_ate:null},contas=[],lancamentos=[];
      try{
        const item=await pegar('/items/'+id);
        conexao.banco=texto(item.connector?.name,60)||conexao.banco;
        conexao.atualizado_em=item.lastUpdatedAt||null;
        conexao.consentimento_ate=item.consentExpiresAt||null;
        // O banco pode atualizar só parte dos dados (ex.: limite mensal do Open Finance): o número fica velho.
        // Só contas, movimentações e cartões mudam os números do painel; sem o detalhe, vale o resultado geral.
        const detalhe=item.statusDetail,parcial=detalhe?['accounts','transactions','creditCards'].some(k=>detalhe[k]?.isUpdated===false):item.executionStatus==='PARTIAL_SUCCESS';
        conexao.estado=['LOGIN_ERROR','OUTDATED','WAITING_USER_INPUT'].includes(item.status)?'atualizar':parcial?'parcial':'ok';
        const lidas=((await pegar('/accounts?itemId='+id)).results||[]).filter(c=>UUID.test(c.id));
        // Pelo Meu Pluggy o conector se chama sempre igual: os nomes das contas identificam o banco.
        if(/meu ?pluggy/i.test(conexao.banco)){
          const nomes=lidas.flatMap(c=>[c.marketingName,c.name]);
          conexao.banco=nomeBanco(nomes)||texto(nomes.find(Boolean),40)||'Conexão '+(i+1);
        }
        for(const c of lidas){
          const banco=conexao.banco,cartao=c.type==='CREDIT',conta={id:c.id,banco,tipo:cartao?'cartao':'conta',nome:texto(c.marketingName||c.name,60),
            final:String(c.number||'').replace(/\D/g,'').slice(-3),saldo:centavos(c.balance),limite:centavos(c.creditData?.creditLimit),
            disponivel:centavos(c.creditData?.availableCreditLimit),fatura:null};
          if(cartao){
            try{
              const f=((await pegar('/bills?accountId='+c.id)).results||[]).filter(x=>dataLocal(x.dueDate)).sort((x,y)=>String(y.dueDate).localeCompare(String(x.dueDate)))[0];
              if(f)conta.fatura={vencimento:dataLocal(f.dueDate),total:centavos(f.totalAmount),minimo:centavos(f.minimumPaymentAmount)};
            }catch{/* cartão sem faturas disponíveis continua com saldo e limite */}
          }
          contas.push(conta);
          let consulta='?accountId='+c.id+'&dateFrom='+desde,paginas=0;
          while(consulta){
            if(++paginas>MAX_PAGINAS){truncado=true;break}
            const p=await pegar('/v2/transactions'+consulta);
            for(const t of p.results||[]){const l=lancamento(t,conta);if(l)lancamentos.push(l)}
            consulta=typeof p.next==='string'&&p.next.startsWith('?')?p.next:null;
          }
        }
      }catch(e){conexao.estado='falha';console.error('bancos-resumo: conexão '+(i+1)+': '+(/^pluggy \d+$/.test(e?.message)?e.message:'erro'))}
      return{conexao,contas,lancamentos};
    }));
    return sai(200,{estado:'ok',desde,atualizado_em:agora().toISOString(),truncado,conexoes:partes.map(p=>p.conexao),
      contas:partes.flatMap(p=>p.contas),lancamentos:partes.flatMap(p=>p.lancamentos).sort((x,y)=>y.data.localeCompare(x.data))});
  };
}
