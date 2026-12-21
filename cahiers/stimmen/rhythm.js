"use strict";
(() => {
  // One common subdivision; the notated and audible voices use these same cells.
  const patterns={
    kick:["K","–","K","–","K","–","K","–"],
    dawr:["D","T","T","D","–","T","–"],
    aqsaq:["D","–","T","–","D","–","T","–","T"]
  };
  const names={kick:"Kick",dawr:"Dawr Hindi",aqsaq:"Aqsaq"};
  const colors={kick:"var(--kick-deep)",dawr:"var(--dawr-deep)",aqsaq:"var(--aqsaq-deep)"};
  const configs={
    aqsaq:{voices:["aqsaq"],total:63,loop:true,pattern:"aqsaq-pattern"},
    dawr:{voices:["dawr"],total:63,loop:true,pattern:"dawr-pattern"},
    duo:{voices:["kick","aqsaq"],total:72,loop:true,svg:"score"},
    "dawr-duo":{voices:["kick","dawr"],total:56,loop:true,svg:"dawr-score"},
    trio:{voices:["kick","dawr","aqsaq"],total:504,loop:true,svg:"combined-score"}
  };
  const NS="http://www.w3.org/2000/svg";
  function elem(parent,tag,attrs={},text){
    const e=document.createElementNS(NS,tag);
    for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));
    if(text!==undefined)e.textContent=text;
    parent.append(e);return e;
  }
  const lab=(p,x,y,t,extra={})=>elem(p,"text",{x,y,"font-family":"Space Grotesk, system-ui, sans-serif","font-size":13,fill:"var(--ink)",...extra},t);
  const line=(p,x1,y1,x2,y2,extra={})=>elem(p,"line",{x1,y1,x2,y2,stroke:"var(--ink)","stroke-width":1.25,...extra});
  // Each system spans 24 eighths. The next system is generated from absolute
  // cycle indices, so a phase never jumps when the displayed system scrolls.
  function scoreView(svg,voices,playerKey,total){
    const width=900,origin=116,step=31.5,count=24, height=voices.length===2?238:345;
    const X=j=>origin+j*step, left=X(0)-step/2;
    const header=document.querySelector('[data-score-window="'+playerKey+'"]');
    const scroll=svg.parentElement;
    let previousPage=-1,previousIndex=-1, highlight, cursor, heads=[],pageStart=0;
    svg.setAttribute("viewBox","0 0 "+width+" "+height);
    function draw(page){
      svg.replaceChildren();heads=[];pageStart=page;
      const pageCount=Math.min(count,total-page),right=X(pageCount)-step/2;
      elem(svg,"title",{},"Partition de principe animée");
      highlight=elem(svg,"rect",{x:left,y:15,width:step,height:height-27,fill:"var(--accent)",opacity:0,rx:2});
      const tint="var(--line-solid)";
      for(let j=0;j<=pageCount;j++)line(svg,X(j)-step/2,20,X(j)-step/2,height-10,{stroke:tint,"stroke-width":.6,opacity:j%2===0?.6:.24});
      for(let j=0;j<pageCount;j+=2)lab(svg,X(j),14,String(page+j+1),{"font-size":10,"text-anchor":"middle",fill:"var(--muted)"});
      voices.forEach((v,row)=>{
        const staff=elem(svg,"g",{"data-score-voice":v});
        const y=76+107*row,p=patterns[v],period=p.length,col=colors[v];
        lab(staff,15,y-43,names[v],{"font-size":14,"font-weight":600,fill:col});
        line(staff,15,y,51,y);line(staff,96,y,right,y);
        [30,38].forEach(x=>line(staff,x,y-10,x,y+10,{"stroke-width":3.8}));
        const numerator=v==="kick"?4:period, denominator=v==="kick"?4:8;
        lab(staff,73,y-2,numerator,{"font-family":"EB Garamond, Georgia, serif","font-size":21,"font-weight":700,"text-anchor":"middle"});
        lab(staff,73,y+15,denominator,{"font-family":"EB Garamond, Georgia, serif","font-size":21,"font-weight":700,"text-anchor":"middle"});
        for(let j=0;j<=pageCount;j++)if((page+j)%period===0)line(staff,X(j)-step/2,y-17,X(j)-step/2,y+17,{stroke:col,"stroke-width":1.8});
        // Group contiguous eighth-note attacks only inside their musical grouping.
        const groupSizes=v==="dawr"?[3,2,2]:v==="aqsaq"?[2,2,2,3]:[];
        const groupIndex=pos=>{let base=0;for(let i=0;i<groupSizes.length;i++){base+=groupSizes[i];if(pos<base)return i;}return -1;};
        const sameGroup=(a,b)=>a>=page&&b<page+pageCount&&Math.floor(a/period)===Math.floor(b/period)&&groupIndex(a%period)===groupIndex(b%period)&&p[(a+period)%period]!=="–"&&p[b%period]!=="–";
        for(let j=0;j<pageCount;j++){
          const n=page+j,x=X(j),mark=p[n%period];
          if(v==="kick"){
            if(mark==="–")continue;
            const g=elem(staff,"g",{"data-note-index":j,class:"score-note"});
            elem(g,"ellipse",{cx:x,cy:y,rx:6.4,ry:4.3,transform:"rotate(-18 "+x+" "+y+")",fill:"currentColor"});
            line(g,x+5.4,y-1,x+5.4,y-30,{stroke:"currentColor","stroke-width":1.8});
            heads.push({j,g,col});
            continue;
          }
          if(mark==="–"){
            // Eighth rest: hook/bob and diagonal downstroke; pale so events remain prominent.
            const rest=elem(staff,"g",{class:"score-rest",fill:"none",stroke:"var(--muted)","stroke-width":1.65,"stroke-linecap":"round"});
            elem(rest,"circle",{cx:x-3,cy:y-7,r:2.4,fill:"var(--muted)",stroke:"none"});
            elem(rest,"path",{d:`M ${x-1} ${y-7} Q ${x+4} ${y-7} ${x+5} ${y-10} L ${x-1} ${y+9}`});
            continue;
          }
          const g=elem(staff,"g",{"data-note-index":j,class:"score-note"});
          // Cross heads for the two percussion syllables, labelled underneath.
          elem(g,"path",{d:`M ${x-4.8} ${y-4.8} l 9.6 9.6 m -9.6 0 l 9.6 -9.6`,fill:"none",stroke:"currentColor","stroke-width":2,"stroke-linecap":"round"});
          line(g,x+4.8,y-1,x+4.8,y-29,{stroke:"currentColor","stroke-width":1.7});
          if(!sameGroup(n-1,n)&&!sameGroup(n,n+1))elem(g,"path",{d:`M ${x+4.8} ${y-29} q 12 4 9 14`,stroke:"currentColor","stroke-width":1.6,fill:"none"});
          if(sameGroup(n,n+1))line(staff,x+4.8,y-29,X(j+1)+4.8,y-29,{stroke:"var(--ink)","stroke-width":4});
          lab(g,x,y+24,mark,{"font-size":11,"font-weight":600,"text-anchor":"middle",fill:col});
          heads.push({j,g,col});
        }
      });
      cursor=line(svg,left,20,left,height-10,{stroke:"var(--accent)","stroke-width":2,opacity:0});
    }
    function render(n,active,audible){
      const ended=n===total, page=ended?0:Math.floor(n/count)*count;
      const idx=ended?0:n-page;
      if(page!==previousPage){draw(page);previousPage=page;previousIndex=-1;scroll.scrollLeft=0;}
      svg.querySelectorAll("[data-score-voice]").forEach(staff=>staff.classList.toggle("score-voice-muted",!audible.has(staff.dataset.scoreVoice)));
      header.textContent=ended?"Réalignement · "+total+" croches":"Croches "+(page+1)+"–"+Math.min(page+count,total);
      if(idx!==previousIndex||!active){
        heads.forEach(({j,g,col})=>{g.classList.toggle("on-note",j===idx);g.style.color=j===idx?col:"var(--ink)";});
        highlight.setAttribute("x",X(idx)-step/2);highlight.setAttribute("opacity",active||n>0?.09:.055);
        cursor.setAttribute("x1",X(idx)-step/2);cursor.setAttribute("x2",X(idx)-step/2);cursor.setAttribute("opacity",.88);
        previousIndex=idx;
      }
      if(active && scroll.scrollWidth>scroll.clientWidth){
        const x=(X(idx)/width)*svg.clientWidth;
        if(x>scroll.scrollLeft+scroll.clientWidth-65)scroll.scrollLeft=Math.max(0,x-scroll.clientWidth*.35);
        else if(x<scroll.scrollLeft+20)scroll.scrollLeft=Math.max(0,x-45);
      }
    }
    return render;
  }
  let ctx, samplesPromise;
  const AudioContextClass=window.AudioContext||window.webkitAudioContext;
  async function getContext(){
    if(!AudioContextClass)throw new Error("Audio interactif indisponible");
    if(!ctx)ctx=new AudioContextClass();
    if(ctx.state==="suspended")await ctx.resume();
    return ctx;
  }
  function samples(){
    if(!samplesPromise){
      const ids=["percussion-d","percussion-t","syllable-d","syllable-t","kick"];
      samplesPromise=Promise.all(ids.map(async id=>{
        const res=await fetch("audio/cycles/"+id+".wav",{cache:"force-cache"});
        if(!res.ok)throw new Error("Son indisponible");
        return [id,await ctx.decodeAudioData(await res.arrayBuffer())];
      })).then(pairs=>Object.fromEntries(pairs)).catch(error=>{samplesPromise=null;throw error;});
    }
    return samplesPromise;
  }
  for(const root of document.querySelectorAll("[data-rhythm]")){
    const key=root.dataset.rhythm,cfg=configs[key],q=selector=>root.querySelector(selector);
    const play=q("[data-rhythm-play]"),reset=q("[data-rhythm-reset]"),range=q("[data-rhythm-seek]"),count=q("[data-rhythm-count]"),status=q("[data-rhythm-status]"),tempo=q("[data-rhythm-tempo]"),loop=q("[data-rhythm-loop]"),jump=q("[data-rhythm-jump]");
    const buttons=[...root.querySelectorAll("[data-rhythm-mode]")];
    const voiceButtons=[...root.querySelectorAll("[data-rhythm-voice]")];
    const audible=new Set(cfg.voices), voiceBuses=new Map();
    const cells=cfg.pattern?[...document.querySelectorAll("#"+cfg.pattern+" .pattern-cell")]:null;
    const showScore=cfg.svg?scoreView(document.getElementById(cfg.svg),cfg.voices,key,cfg.total):null;
    let step=0,mode="percussion",repeat=cfg.loop,playing=false,loading=false,token=0,frame=0,timer=0,startTime=0,startStep=0,nextStep=0,endAt=cfg.total,interval=30/96,bank=null,active=new Set(),lastPaint=-1;
    const name=play.getAttribute("aria-label").replace("Lecture ","");
    function paint(n,force=false){
      step=Math.max(0,Math.min(cfg.total,n));
      if(!force&&step===lastPaint)return;
      lastPaint=step;count.textContent=step+" / "+cfg.total+" croches";range.value=String(step);
      range.setAttribute("aria-valuetext",step+" croches écoulées sur "+cfg.total);
      if(cells)cells.forEach((cell,j)=>cell.classList.toggle("rhythm-current",j===step%cells.length));
      if(showScore)showScore(step,playing,audible);
    }
    function update(){
      play.disabled=loading;
      play.textContent=loading?"Chargement…":playing?"Pause":step>=cfg.total?"Relecture":"Lecture";
      play.setAttribute("aria-label",(playing?"Pause ":step>=cfg.total?"Relecture ":"Lecture ")+name);
      play.setAttribute("aria-pressed",String(playing));
      buttons.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.rhythmMode===mode)));
      if(loop)loop.setAttribute("aria-pressed",String(repeat));
      for(const button of voiceButtons){
        const enabled=audible.has(button.dataset.rhythmVoice);
        button.setAttribute("aria-pressed",String(enabled));
        button.querySelector(".score-voice-state").textContent=enabled?"Actif":"Muet";
      }
    }
    function stop(announce=true){
      ++token;playing=false;loading=false;cancelAnimationFrame(frame);clearInterval(timer);
      for(const src of active){try{src.stop();}catch{}}
      active.clear();paint(step,true);update();
      if(announce)status.textContent="Lecture en pause.";
    }
    function voiceBus(v){
      if(!voiceBuses.has(v)){
        const bus=ctx.createGain();
        bus.gain.value=audible.has(v)?1:0;
        bus.connect(ctx.destination);
        voiceBuses.set(v,bus);
      }
      return voiceBuses.get(v);
    }
    function syncVoices(){
      for(const [v,bus] of voiceBuses){
        const now=ctx.currentTime;
        bus.gain.cancelScheduledValues(now);
        bus.gain.setTargetAtTime(audible.has(v)?1:0,now,.008);
      }
      if(showScore)showScore(step,playing,audible);
      update();
      if(audible.size===0)status.textContent="Aucune voix audible.";
      else if(status.textContent==="Aucune voix audible.")status.textContent="";
    }
    function tone(v,mark,when){
      const src=ctx.createBufferSource(), gain=ctx.createGain();
      const id=v==="kick"?"kick":mode+"-"+mark.toLowerCase();
      src.buffer=bank[id];src.playbackRate.value=v==="kick"?1:Math.max(1,src.buffer.duration/(interval*.93))*(mode==="percussion"&&cfg.voices.length>1&&v==="aqsaq"?1.07:1);
      const volume=cfg.voices.length===1?.59:v==="kick"?.32:.31;
      gain.gain.value=volume;
      src.connect(gain);
      let pan=null;
      if(cfg.voices.length===3&&v!=="kick"&&ctx.createStereoPanner){
        pan=ctx.createStereoPanner();pan.pan.value=v==="dawr"?-.62:.62;gain.connect(pan);pan.connect(voiceBus(v));
      }else gain.connect(voiceBus(v));
      active.add(src);
      src.onended=()=>{active.delete(src);src.disconnect();gain.disconnect();if(pan)pan.disconnect();};
      src.start(when);
    }
    function schedule(){
      if(!playing)return;
      const horizon=ctx.currentTime+.14;
      while(startTime+(nextStep-startStep)*interval<=horizon){
        if(!repeat&&nextStep>endAt)break;
        const when=startTime+(nextStep-startStep)*interval;
        // Never stack missed attacks after browser suspension.
        if(when>=ctx.currentTime-.035){
          for(const v of cfg.voices){
            const mark=patterns[v][nextStep%patterns[v].length];
            if(mark!=="–")tone(v,mark,Math.max(ctx.currentTime+.004,when));
          }
        }
        nextStep++;
      }
    }
    function animate(){
      if(!playing)return;
      const elapsed=Math.max(0,ctx.currentTime-startTime);
      const absolute=startStep+Math.floor(elapsed/interval+1e-7);
      if(!repeat&&absolute>=endAt&&elapsed>=(endAt-startStep)*interval+.25){
        paint(cfg.total);stop(false);status.textContent=cfg.svg?"Réalignement commun.":"Fin de la séquence.";return;
      }
      paint(!repeat&&absolute>=endAt?cfg.total:absolute%cfg.total);
      frame=requestAnimationFrame(animate);
    }
    async function begin(){
      if(playing||loading)return;
      if(step===cfg.total)paint(0,true);
      window.dispatchEvent(new CustomEvent("stimmen-audio-start",{detail:key}));
      const request=++token;loading=true;update();status.textContent="Chargement audio…";
      try{
        await getContext();bank=await samples();
        if(request!==token)return;
        interval=30/Number(tempo?.value||96);
        startStep=step;nextStep=step;endAt=cfg.total;startTime=ctx.currentTime+.075;loading=false;playing=true;lastPaint=-1;update();
        status.textContent=audible.size?"":"Aucune voix audible.";schedule();timer=setInterval(schedule,25);frame=requestAnimationFrame(animate);
      }catch(e){if(token!==request)return;stop(false);status.textContent="Écoute indisponible sur ce navigateur.";console.warn(e);}
    }
    play.addEventListener("click",()=>playing?stop():begin());
    reset.addEventListener("click",()=>{const was=playing||loading;stop(false);paint(0,true);update();status.textContent="";if(was)begin();});
    range.addEventListener("input",()=>{const selected=Number(range.value);stop(false);paint(selected,true);update();status.textContent="";});
    buttons.forEach(button=>button.addEventListener("click",()=>{if(mode===button.dataset.rhythmMode)return;const was=playing||loading;stop(false);mode=button.dataset.rhythmMode;update();status.textContent="";if(was)begin();}));
    if(tempo)tempo.addEventListener("change",()=>{const was=playing||loading;stop(false);status.textContent="";if(was)begin();});
    voiceButtons.forEach(button=>button.addEventListener("click",()=>{
      const v=button.dataset.rhythmVoice;
      if(audible.has(v))audible.delete(v);else audible.add(v);
      syncVoices();
    }));
    if(loop)loop.addEventListener("click",()=>{
      repeat=!repeat;
      if(playing&&!repeat){
        const absolute=startStep+Math.floor(Math.max(0,ctx.currentTime-startTime)/interval);
        endAt=(Math.floor(absolute/cfg.total)+1)*cfg.total;
      }
      update();
    });
    if(jump)jump.addEventListener("click",()=>{stop(false);paint(cfg.total-8,true);update();status.textContent="";});
    window.addEventListener("stimmen-audio-start",e=>{if(e.detail!==key&&(playing||loading))stop(false);});
    document.addEventListener("visibilitychange",()=>{if(document.hidden&&(playing||loading))stop(false);});
    window.addEventListener("pagehide",()=>stop(false));
    paint(0,true);update();
  }
})();
