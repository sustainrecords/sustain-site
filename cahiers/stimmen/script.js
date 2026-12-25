"use strict";
const NS = "http://www.w3.org/2000/svg";
const colors = {ink:"var(--ink)", muted:"var(--muted)", line:"var(--line-solid)", weak:"var(--weak)", teal:"var(--aqsaq)", start:"var(--aqsaq-deep)", kick:"var(--kick)", amber:"var(--dawr)"};
function s(parent, tag, attrs={}, content=null) {
  const node=document.createElementNS(NS,tag);
  Object.entries(attrs).forEach(([key,value])=>node.setAttribute(key,String(value)));
  if(content!==null) node.textContent=content;
  parent.appendChild(node);
  return node;
}
function txt(svg,x,y,content,options={}) {
  return s(svg,"text",{x,y,"font-family":"Space Grotesk, system-ui, sans-serif","font-size":14,fill:colors.ink,...options},content);
}
function line(svg,x1,y1,x2,y2,options={}) {
  return s(svg,"line",{x1,y1,x2,y2,stroke:colors.line,"stroke-width":1,...options});
}
function block(svg,x,y,width,height,fill,more={}) {
  return s(svg,"rect",{x,y,width,height,rx:4,fill,...more});
}
function drawWheel() {
  const svg=document.getElementById("cycle-wheel");
  const center=200, total=504, tempo=60;
  // Positions des frappes principales, identiques aux diagrammes et à la partition.
  const rings=[
    {key:"dawr",n:7,r:156,col:"var(--dawr-deep)",attacks:[0,1,2,3,5]},
    {key:"kick",n:8,r:116,col:"var(--kick-deep)",attacks:[0,2,4,6]},
    {key:"aqsaq",n:9,r:76,col:"var(--aqsaq-deep)",attacks:[0,2,4,6,8]}
  ];
  const pt=(r,j,n)=>[center+r*Math.sin(2*Math.PI*j/n),center-r*Math.cos(2*Math.PI*j/n)];
  const $=id=>document.getElementById(id);
  const position=$("cycle-position"), output=$("cycle-output"), state=$("cycle-state"), play=$("cycle-play"), speed=$("cycle-speed"), status=$("cycle-audio-status");
  const buttons=[...document.querySelectorAll("[data-cycle-voice]")];
  const audible=new Set(rings.map(r=>r.key));
  let value=0, playing=false, loading=false, frame=0, timer=0, request=0, previousStep=-1;
  let startTime=0,startValue=0,nextStep=0,interval=.5,audioClock=false;
  const AudioContextClass=window.AudioContext||window.webkitAudioContext;
  let ctx=null, master=null, bank=null, samplesPromise=null;
  const active=new Set(), buses=new Map();
  const clock=()=>audioClock?ctx.currentTime:performance.now()/1000;

  s(svg,"title",{},"Géométrie et réalignement des cycles de sept, huit et neuf croches");
  s(svg,"desc",{},"Les sommets des figures marquent les frappes principales, les points creux les autres croches. Des marqueurs tournent à des vitesses différentes et rejoignent le sommet après 504 croches.");
  const axis=line(svg,200,23,200,126,{stroke:"var(--muted)","stroke-width":1.5,"stroke-dasharray":"3 5"});
  txt(svg,200,13,"DÉBUT DE CYCLE",{"font-size":11,"font-weight":600,"letter-spacing":2,"text-anchor":"middle",fill:"var(--muted)"});
  // Les orbites puis les polygones puis les marqueurs : les sommets restent lisibles.
  rings.forEach(r=>{
    r.track=s(svg,"circle",{cx:center,cy:center,r:r.r,fill:"none",stroke:r.col,"stroke-width":1.3,opacity:.32});
    r.flash=s(svg,"circle",{cx:center,cy:center,r:r.r,fill:"none",stroke:r.col,"stroke-width":7,opacity:0});
  });
  rings.forEach(r=>{
    r.shape=s(svg,"polygon",{"data-wheel-figure":r.key,points:r.attacks.map(j=>pt(r.r,j,r.n).join(",")).join(" "),fill:"none",stroke:r.col,"stroke-width":2.25,"stroke-linejoin":"round",opacity:.83});
  });
  rings.forEach(r=>{
    r.vertices=[];
    for(let i=0;i<r.n;i++){
      const [x,y]=pt(r.r,i,r.n),attack=r.attacks.includes(i);
      r.vertices.push(s(svg,"circle",{"data-wheel-step":r.key+"-"+i,"data-attack":String(attack),cx:x,cy:y,r:attack?5:2.8,fill:attack?r.col:"var(--surface)",stroke:attack?"var(--surface)":r.col,"stroke-width":attack?1:1,opacity:attack?1:.7}));
    }
    const [x,y]=pt(r.r,0,r.n);
    r.pulse=s(svg,"circle",{"data-wheel-pulse":r.key,cx:x,cy:y,r:11,fill:r.col,opacity:0});
    r.halo=s(svg,"circle",{cx:x,cy:y,r:11,fill:r.col,opacity:.12});
    r.marker=s(svg,"circle",{"data-wheel-marker":r.key,cx:x,cy:y,r:6.5,fill:"var(--surface)",stroke:r.col,"stroke-width":2.2});
  });
  const numeral=txt(svg,200,200,"0",{"font-family":"EB Garamond, Georgia, serif","font-size":48,"letter-spacing":-1.6,"text-anchor":"middle",fill:"var(--ink)"});
  txt(svg,200,225,"/ 504 CROCHES",{"font-size":10,"letter-spacing":1,"text-anchor":"middle",fill:"var(--muted)"});

  function say(message){status.textContent=message;}
  function show(t,force=false){
    value=Math.max(0,Math.min(total,t));
    const step=Math.min(total,Math.floor(value+1e-8)), frac=Math.max(0,value-step);
    for(const ring of rings){
      const phase=value%ring.n, current=step%ring.n, enabled=audible.has(ring.key);
      const [x,y]=pt(ring.r,phase,ring.n);
      for(const node of [ring.marker,ring.halo]){node.setAttribute("cx",x);node.setAttribute("cy",y);}
      const light=Math.max(0,1-phase/.75);
      ring.flash.setAttribute("opacity",String(light*.30));
      ring.track.setAttribute("opacity",String(.32+light*.40));
      ring.shape.setAttribute("opacity",enabled?".83":".35");
      ring.marker.setAttribute("opacity",enabled?"1":".57");
      const hit=ring.attacks.includes(current), pulse=hit?Math.max(0,1-frac/.82):0;
      const [px,py]=pt(ring.r,current,ring.n);
      ring.pulse.setAttribute("cx",px);ring.pulse.setAttribute("cy",py);
      ring.pulse.setAttribute("r",String(8+5*(1-pulse)));
      ring.pulse.setAttribute("opacity",String(pulse*(enabled ? .28 : .12)));
      ring.vertices.forEach((v,i)=>{
        const attack=ring.attacks.includes(i);
        v.setAttribute("r",String(attack?(i===current?5+1.6*pulse:5):2.8));
        v.setAttribute("opacity",String(attack?(enabled?1:.55):.55));
      });
    }
    if(step===previousStep&&!force)return;
    previousStep=step;
    numeral.textContent=String(step);
    position.value=String(step);
    position.setAttribute("aria-valuetext",step+" croches écoulées sur 504");
    output.textContent=step+" / 504";
    for(const r of rings){
      $(`cycle-${r.key}-count`).textContent=String(Math.floor(step/r.n));
      $(`cycle-${r.key}-phase`).textContent="Croche "+(step%r.n+1)+" / "+r.n;
    }
    const aligned=step===0||step===total;
    state.dataset.aligned=String(aligned);
    state.textContent=step===total?"Réalignement commun":step===0?"Départ commun":"Cycles décalés";
    axis.setAttribute("opacity",aligned?"1":".45");
    $("cycle-prev").disabled=step===0;
    $("cycle-next").disabled=step===total;
  }

  function updateButtons(){
    play.disabled=false;
    play.textContent=loading?"Annuler":playing?"Pause":value>=total?"Relecture":"Lecture";
    play.setAttribute("aria-pressed",String(playing));
    for(const b of buttons){
      const on=audible.has(b.dataset.cycleVoice);
      b.setAttribute("aria-pressed",String(on));
      b.querySelector(".score-voice-state").textContent=on?"Actif":"Muet";
    }
  }
  async function prepareAudio(){
    if(!AudioContextClass)throw new Error("Audio interactif indisponible");
    if(!ctx){
      ctx=new AudioContextClass();
      master=ctx.createGain();master.gain.value=.72;master.connect(ctx.destination);
      for(const ring of rings){
        const bus=ctx.createGain();bus.gain.value=audible.has(ring.key)?1:0;
        bus.connect(master);buses.set(ring.key,bus);
      }
    }
    if(ctx.state!=="running")await ctx.resume();
    if(ctx.state!=="running")throw new Error("Audio suspendu");
    if(!samplesPromise){
      samplesPromise=Promise.all(rings.map(async r=>{
        const res=await fetch("audio/wheel/"+r.key+".wav",{cache:"force-cache"});
        if(!res.ok)throw new Error("Son indisponible : "+r.key);
        const b=await ctx.decodeAudioData(await res.arrayBuffer());
        if(!b.duration||!b.length)throw new Error("Échantillon vide");
        return [r.key,b];
      })).then(pairs=>Object.fromEntries(pairs)).catch(error=>{samplesPromise=null;throw error;});
    }
    bank=await samplesPromise;
  }
  function stopSources(){
    clearInterval(timer);timer=0;cancelAnimationFrame(frame);frame=0;
    for(const node of active){
      try{node.source.stop();}catch{}
      try{node.source.disconnect();node.env.disconnect();}catch{}
    }
    active.clear();
  }
  function voiceHit(r,step,when){
    const sample=bank[r.key], local=step%r.n, i=r.attacks.indexOf(local);
    if(i<0||!sample)return;
    const next=r.attacks[(i+1)%r.attacks.length]+(i===r.attacks.length-1?r.n:0);
    // À grande vitesse, les fins sont raccourcies avec un fondu, sans transposer les timbres.
    const length=Math.min(sample.duration,(next-local)*interval*.96);
    const src=ctx.createBufferSource(), env=ctx.createGain(), fade=Math.min(.012,length*.35);
    src.buffer=sample;
    env.gain.setValueAtTime(1,when);
    env.gain.setValueAtTime(1,when+length-fade);
    env.gain.linearRampToValueAtTime(0,when+length);
    src.connect(env);env.connect(buses.get(r.key));
    const node={source:src,env};active.add(node);
    src.onended=()=>{active.delete(node);try{src.disconnect();env.disconnect();}catch{}};
    src.start(when,0,length);
  }
  function currentValue(){
    return playing?Math.min(total,startValue+Math.max(0,clock()-startTime)/interval):value;
  }
  function schedule(){
    if(!playing||!audioClock||!bank)return;
    const now=ctx.currentTime,horizon=now+.10;
    while(nextStep<=total&&startTime+(nextStep-startValue)*interval<=horizon){
      const when=startTime+(nextStep-startValue)*interval;
      if(when>=now-.014){
        const at=Math.max(now+.002,when);
        for(const ring of rings)if(ring.attacks.includes(nextStep%ring.n))voiceHit(ring,nextStep,at);
      }
      nextStep++;
    }
  }
  function animate(){
    if(!playing)return;
    const now=clock(),v=currentValue();show(v);
    const finish=startTime+(total-startValue)*interval+(audioClock?Math.min(.46,2*interval)+.03:0);
    if(v>=total&&now>=finish){
      playing=false;stopSources();show(total,true);updateButtons();say(audioClock?"Réalignement commun.":"Réalignement commun · animation sans son.");return;
    }
    frame=requestAnimationFrame(animate);
  }
  function runFrom(t,skipCurrent=false){
    stopSources();
    startValue=t;
    interval=30/(tempo*Number(speed.value));
    startTime=clock()+(audioClock ? .065 : 0);
    nextStep=Math.ceil(startValue-1e-8);
    if(skipCurrent&&Math.abs(nextStep-startValue)<1e-7)nextStep++;
    playing=true;loading=false;show(t,true);updateButtons();
    if(audioClock){schedule();timer=setInterval(schedule,22);}
    frame=requestAnimationFrame(animate);
  }
  async function begin(){
    if(playing||loading)return;
    if(value>=total)show(0,true);
    const myRequest=++request;
    loading=true;updateButtons();say("Chargement des sons de Stimmen…");
    window.dispatchEvent(new CustomEvent("stimmen-audio-start",{detail:"roue"}));
    document.querySelectorAll("audio").forEach(a=>a.pause());
    try{await prepareAudio();if(myRequest!==request)return;audioClock=true;
      say(audible.size?"Sons de Stimmen · lecture synchronisée.":"Animation sans son · toutes les couches sont muettes.");
    }catch(error){if(myRequest!==request)return;audioClock=false;console.warn("Roue polymétrique :",error);say("Son indisponible sur ce navigateur. L’animation reste accessible.");}
    if(myRequest!==request)return;
    runFrom(value);
  }
  function pause(announce=true){
    if(!playing&&!loading)return;
    const t=Math.floor(currentValue()+1e-8);
    ++request;playing=false;loading=false;stopSources();show(t,true);updateButtons();
    if(announce)say("Lecture en pause.");
  }
  function seek(t){pause(false);show(t,true);updateButtons();say("");}
  play.addEventListener("click",()=>{if(playing||loading)pause();else begin();});
  position.addEventListener("input",()=>seek(Number(position.value)));
  $("cycle-reset").addEventListener("click",()=>seek(0));
  $("cycle-prev").addEventListener("click",()=>seek(Math.floor(value)-1));
  $("cycle-next").addEventListener("click",()=>seek(Math.floor(value)+1));
  $("cycle-jump").addEventListener("click",()=>seek(496));
  speed.addEventListener("change",()=>{
    if(playing){const t=currentValue();if(t>=total){pause(false);show(total,true);updateButtons();}else runFrom(t,true);}
  });
  for(const b of buttons)b.addEventListener("click",()=>{
    const key=b.dataset.cycleVoice;
    if(audible.has(key))audible.delete(key);else audible.add(key);
    if(ctx&&buses.has(key)){
      const param=buses.get(key).gain, now=ctx.currentTime;
      param.cancelScheduledValues(now);param.setTargetAtTime(audible.has(key)?1:0,now,.008);
    }
    updateButtons();show(value,true);
    if(!loading) say(!audible.size?"Toutes les couches sont muettes.":playing?(audioClock?"Sons de Stimmen · lecture synchronisée.":"Son indisponible · animation seule."):"");
  });
  document.addEventListener("visibilitychange",()=>{if(document.hidden)pause(false);});
  window.addEventListener("pagehide",()=>pause(false));
  window.addEventListener("stimmen-audio-start",e=>{if(e.detail!=="roue")pause(false);});
  document.querySelectorAll("audio").forEach(a=>a.addEventListener("play",()=>pause(false)));
  updateButtons();show(0,true);
}
function drawPattern() {
  const root=document.getElementById("aqsaq-pattern");
  const groups=document.createElement("div");groups.className="pattern-groups";
  [2,2,2,3].forEach(count=>{const el=document.createElement("span");el.textContent=count;el.style.gridColumn="span "+count;groups.append(el);});
  const row=document.createElement("div");row.className="pattern-row";
  ["D","–","T","–","D","–","T","–","T"].forEach((mark,i)=>{
    const cell=document.createElement("div");cell.className="pattern-cell "+(mark==="D"?"dum":mark==="T"?"hat":"quiet");
    cell.textContent=mark;cell.setAttribute("aria-label","Croche "+(i+1)+" : "+(mark==="D"?"doum":mark==="T"?"tak":"silence ou ornement"));row.append(cell);
  });
  const pos=document.createElement("div");pos.className="pattern-positions";
  for(let i=1;i<=9;i++){const el=document.createElement("span");el.textContent=i;pos.append(el);}
  root.append(groups,row,pos);
}
function drawDawrPattern(){
  const root=document.getElementById("dawr-pattern");
  const groups=document.createElement("div");groups.className="pattern-groups";
  [3,2,2].forEach(count=>{const el=document.createElement("span");el.textContent=count;el.style.gridColumn="span "+count;groups.append(el);});
  const row=document.createElement("div");row.className="pattern-row";
  ["D","T","T","D","–","T","–"].forEach((mark,i)=>{
    const cell=document.createElement("div");cell.className="pattern-cell "+(mark==="D"?"dum":mark==="T"?"hat":"quiet");
    cell.textContent=mark;cell.setAttribute("aria-label","Croche "+(i+1)+" : "+(mark==="D"?"doum":mark==="T"?"tak":"silence ou ornement"));row.append(cell);
  });
  const pos=document.createElement("div");pos.className="pattern-positions";
  for(let i=1;i<=7;i++){const el=document.createElement("span");el.textContent=i;pos.append(el);}
  root.append(groups,row,pos);
}

drawWheel();drawPattern();drawDawrPattern();
