'use strict';
/* Efeito elástico: a tela estica ao passar do início ou do fim da rolagem e volta sozinha. */
(()=>{
  const main=document.querySelector('main');
  const calm=matchMedia('(prefers-reduced-motion: reduce)');
  const MAX=0.07;
  const atTop=()=>scrollY<=1;
  const atEnd=()=>scrollY+innerHeight>=document.documentElement.scrollHeight-2;
  let timer=0,pull=0,touchY=null,anchor=null,touching=false,lastY=scrollY,lastT=0;

  function stretch(amount,edge){ /* edge: 1 = fim, -1 = início */
    if(calm.matches)return;
    const box=main.getBoundingClientRect();
    main.style.transformOrigin='50% '+(edge>0?innerHeight-box.top:-box.top)+'px';
    main.style.transition='transform .08s ease-out';
    main.style.transform='scaleY('+(1+MAX*(1-Math.exp(-amount/260))).toFixed(4)+')';
  }
  function release(){
    pull=0;
    main.style.transition='transform .5s cubic-bezier(.2,1.6,.35,1)';
    main.style.transform='';
  }
  const later=ms=>{clearTimeout(timer);timer=setTimeout(release,ms)};

  addEventListener('wheel',e=>{
    if(e.ctrlKey)return;
    const edge=e.deltaY>0&&atEnd()?1:e.deltaY<0&&atTop()?-1:0;
    if(!edge)return;
    pull=Math.min(900,pull+Math.abs(e.deltaY));
    stretch(pull,edge);later(140);
  },{passive:true});

  addEventListener('touchstart',e=>{touching=true;touchY=e.touches[0].clientY;anchor=null;clearTimeout(timer)},{passive:true});
  addEventListener('touchmove',e=>{
    if(touchY===null||e.touches.length!==1)return;
    const y=e.touches[0].clientY,dy=y-touchY;touchY=y;
    const edge=dy<0&&atEnd()?1:dy>0&&atTop()?-1:0;
    if(!anchor&&edge)anchor={y:y-dy,edge};
    if(!anchor)return;
    const dist=(anchor.y-y)*anchor.edge;
    if(dist<=0){anchor=null;release()}else stretch(dist*2,anchor.edge);
  },{passive:true});
  const end=()=>{touching=false;touchY=null;anchor=null;release()};
  addEventListener('touchend',end,{passive:true});
  addEventListener('touchcancel',end,{passive:true});

  /* Chegada rápida à borda (impulso, teclado ou barra de rolagem): pequeno quique. */
  addEventListener('scroll',()=>{
    const now=performance.now(),dy=scrollY-lastY,fast=now-lastT<80&&Math.abs(dy)>12;
    lastY=scrollY;lastT=now;
    if(touching||pull||!fast)return;
    const edge=dy>0&&atEnd()?1:dy<0&&atTop()?-1:0;
    if(edge){stretch(Math.min(260,Math.abs(dy)*4),edge);later(110)}
  },{passive:true});
  addEventListener('hashchange',()=>{clearTimeout(timer);release()});
})();
