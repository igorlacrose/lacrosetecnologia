// All values from emails and proposal files are displayed as text, never HTML.
const statusLabels={awaiting_review:'Aguardando revisão',approved:'Aprovado · lead registrado',rejected:'Rejeitado'};
const route='oca/review-queue';
export async function buildOcaEmailQueue({api,element,card,form,message,isCurrent}) {
  const body=element('div',undefined,'records');
  body.append(element('p','Piloto supervisionado. Importa propostas de teste; não monitora caixa de entrada nem envia mensagens.'));
  const list=element('div',undefined,'records');
  const controls=element('div');
  const refresh=element('button','Atualizar fila');
  refresh.type='button';
  const nextButton=element('button','Próxima página');
  nextButton.type='button'; nextButton.hidden=true;
  controls.append(refresh,nextButton);
  const upload=element('form');
  const field=element('label','Proposta JSON gerada pelo extrator OCA');
  const input=element('input'); input.type='file'; input.accept='.json,application/json'; input.required=true;
  field.append(input);
  const submit=element('button','Importar para revisão'); submit.type='submit';
  upload.append(field,submit); upload.hidden=true;
  body.append(upload,controls,list);
  let next=null,loading=false;
  async function load(after) {
    if(!isCurrent()||loading)return;
    loading=true; refresh.disabled=true; nextButton.disabled=true;
    try {
      const result=await api(route,undefined,after?{after}:{});
      if(!isCurrent())return;
      upload.hidden=false;
      list.replaceChildren();
      if(!result.items.length)list.append(element('p','Nenhuma proposta nesta página.'));
      for(const item of result.items){
        const details=element('div');
        details.append(element('p',item.email),element('p',statusLabels[item.status]??'Estado desconhecido'),
          element('p','Referência: '+item.id));
        if(item.status==='awaiting_review'&&result.canReview){
          details.append(element('p','Confira a mensagem original, a identidade e a base legal. Aprovar registra um lead, não um cliente.'));
          const review=form([['decision','Decisão','select',{rejected:'Rejeitar',approved:'Aprovar cadastro de lead'}],
            ['reviewRef','Referência interna da revisão (sem dados pessoais)']], 'Registrar decisão',async(data)=>{
            if(!isCurrent())return;
            if(!/^[A-Za-z0-9_-]{8,100}$/.test(data.reviewRef))throw new Error('Use uma referência interna de 8 a 100 caracteres.');
            await api(route+'/'+encodeURIComponent(item.id),data);
            if(!isCurrent())return;
            message('Decisão registrada.');
            await load();
          });
          details.append(review);
        }
        list.append(card(item.name,details));
      }
      next=result.next;nextButton.hidden=!next;
    }catch{
      if(isCurrent()){
        upload.hidden=true;nextButton.hidden=true;next=null;
        list.replaceChildren(element('p','Fila indisponível ou sem permissão. Confira a migração e a sessão de homologação.'));
      }
    }finally{loading=false;refresh.disabled=false;nextButton.disabled=false;}
  }
  refresh.onclick=()=>load();
  nextButton.onclick=()=>{if(next)void load(next);};
  upload.addEventListener('submit',async event=>{
    event.preventDefault();
    if(!isCurrent()||submit.disabled)return;
    submit.disabled=true;
    try{
      const file=input.files?.[0];
      if(!file||file.size>8192)throw new Error('Selecione uma proposta JSON de até 8 KB.');
      const proposal=JSON.parse(await file.text());
      if(!isCurrent())return;
      await api(route,proposal);
      if(!isCurrent())return;
      input.value='';
      message('Proposta importada. Nenhum lead é criado antes da aprovação.');
      await load();
    }catch(error){if(isCurrent())message(error instanceof SyntaxError?'Arquivo JSON inválido.':error.message,true);}
    finally{submit.disabled=false;}
  });
  await load();
  return card('OCA Administrativo — fila de revisão',body);
}
