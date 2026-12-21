"use strict";
(() => {
  const keys=["kick","dawr","aqsaq"];
  const periods={kick:8,dawr:7,aqsaq:9};
  const accents={kick:new Set([0,2,4,6]),dawr:new Set([0,1,2,3,5]),aqsaq:new Set([0,2,4,6,8])};
  const offsetInCycle={kick:0,dawr:1,aqsaq:1};
  const secondsPerEighth=30/136;
  const duration=933882/44100;
  const root=document.getElementById("mixer-console");
  if (!root) return;
  const playButton=document.getElementById("mix-play"), playLabel=document.getElementById("mix-play-label"), playIcon=document.getElementById("mix-play-icon");
  const restart=document.getElementById("mix-restart"), range=document.getElementById("mix-seek"), volume=document.getElementById("mix-volume");
  const status=document.getElementById("mix-status"), timeLabel=document.getElementById("mix-time");
  const modeButtons=[...root.querySelectorAll("[data-mix-mode]")], trackButtons=[...root.querySelectorAll("[data-mix-track]")], presets=[...root.querySelectorAll("[data-mix-preset]")];
  const nativeAudio=[...document.querySelectorAll("audio")];
  const AudioContextClass=window.AudioContext||window.webkitAudioContext;
  let ctx=null, master=null, mode="stimmen", enabled={kick:true,dawr:true,aqsaq:true}, cache=new Map();
  let activeNodes={}, position=0, startClock=0, playing=false, loading=false, request=0, frame=0, scrubbing=false, lastTick=-1;
  let gainValue=Number(volume.value);
  const patterns={};
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  function setStatus(msg){status.textContent=msg;}
  for(const key of keys){
    const row=document.getElementById("mix-cells-"+key);
    row.style.gridTemplateColumns="repeat("+periods[key]+",minmax(0,1fr))";
    patterns[key]=[];
    for(let i=0;i<periods[key];i++){
      const cell=document.createElement("span");
      cell.className="mix-cell"+(accents[key].has(i)?" accent":"")+(i===0?" downbeat":"");
      cell.textContent=String(i+1);
      cell.title="Croche "+(i+1)+(accents[key].has(i)?" · accent principal":" · position intermédiaire");
      row.appendChild(cell);patterns[key].push(cell);
    }
  }
  function positionNow(){
    if(!playing||!ctx)return position;
    return clamp(position+Math.max(0,ctx.currentTime-startClock),0,duration);
  }
  function showPosition(t,force=false){
    const safe=clamp(t,0,duration);
    timeLabel.textContent=(safe>=duration-.002?96:Math.min(96,Math.floor(safe/secondsPerEighth+1e-6)))+" / 96 croches";
    if(!scrubbing)range.value=String(safe);
    const tick=Math.min(95,Math.floor(safe/secondsPerEighth+1e-8));
    if(tick!==lastTick||force){
      for(const key of keys){
        const p=periods[key],j=((tick-offsetInCycle[key])%p+p)%p;
        patterns[key].forEach((el,i)=>el.classList.toggle("current",i===j));
        document.getElementById("mix-pos-"+key).textContent=(j+1)+" / "+p;
      }
      lastTick=tick;
    }
  }
  function updateButtons(){
    modeButtons.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.mixMode===mode)));
    for(const b of trackButtons){
      const on=enabled[b.dataset.mixTrack];
      b.setAttribute("aria-pressed",String(on));
      b.querySelector(".track-toggle").textContent=on?"Actif":"Muet";
    }
    const pattern=keys.map(k=>enabled[k]?"1":"0").join("");
    presets.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.mixPreset===pattern)));
    for(const key of keys)root.querySelector('[data-pattern-track="'+key+'"]').classList.toggle("muted",!enabled[key]);
    playButton.disabled=loading;
    playButton.setAttribute("aria-label",loading?"Chargement audio":playing?"Mettre en pause":"Lancer la lecture");
    playLabel.textContent=loading?"Chargement…":playing?"Pause":"Lecture";
    playIcon.setAttribute("d",playing?"M6 5h4v14H6z M14 5h4v14h-4z":"M8 5v14l11-7z");
  }
  function disconnectSources(){
    for(const node of Object.values(activeNodes)){
      try{node.source.stop();}catch(e){}
      try{node.source.disconnect();node.gain.disconnect();}catch(e){}
    }
    activeNodes={};
  }
  function stopAt(t,display=true){
    position=clamp(t,0,duration);playing=false;loading=false;++request;
    cancelAnimationFrame(frame);frame=0;disconnectSources();
    if(display){updateButtons();showPosition(position,true);}
  }
  function pause(message="Lecture en pause."){
    if(!playing&&!loading)return;
    const t=positionNow();
    stopAt(t);
    setStatus(message);
  }
  async function getContext(){
    if(!AudioContextClass)throw new Error("Ce navigateur ne prend pas en charge l’écoute interactive.");
    if (!ctx){
      ctx=new AudioContextClass();
      master=ctx.createGain();master.gain.value=gainValue;master.connect(ctx.destination);
    }
    if(ctx.state==="suspended")await ctx.resume();
    return ctx;
  }
  function loadBuffers(which){
    if(cache.has(which))return cache.get(which);
    const promise=Promise.all(keys.map(async key=>{
      const response=await fetch("audio/mixer/"+which+"-"+key+".wav",{cache:"force-cache"});
      if(!response.ok)throw new Error("Son indisponible : "+key);
      const bytes=await response.arrayBuffer();
      return [key,await ctx.decodeAudioData(bytes)];
    })).then(entries=>Object.fromEntries(entries)).catch(e=>{cache.delete(which);throw e;});
    cache.set(which,promise);return promise;
  }
  async function start(){
    if(playing||loading)return;
    if(position>=duration-.02)position=0;
    const token=++request,which=mode;
    window.dispatchEvent(new CustomEvent("stimmen-audio-start",{detail:"laboratoire"}));
    loading=true;updateButtons();setStatus("Chargement audio…");
    nativeAudio.forEach(audio=>audio.pause());
    try{
      await getContext();
      if(token!==request)return;
      const buffers=await loadBuffers(which);
      if(token!==request||which!==mode)return;
      if(keys.some(key=>Math.abs(buffers[key].duration-duration)>.015))throw new Error("Durées audio incompatibles.");
      const t=ctx.currentTime+.06;
      // All sources use one AudioContext clock and identical offsets. Muting
      // affects gain alone; no source is restarted during selection changes.
      for(const key of keys){
        const source=ctx.createBufferSource(), gain=ctx.createGain();
        source.buffer=buffers[key];gain.gain.value=enabled[key]?1:0;
        source.connect(gain);gain.connect(master);
        activeNodes[key]={source,gain};
        source.start(t,position);
      }
      startClock=t;playing=true;loading=false;updateButtons();
      setStatus("Lecture synchronisée.");
      function render(){
        const now=positionNow();
        if(now>=duration-.002){
          stopAt(duration);
          setStatus("Fin de l’extrait.");
          return;
        }
        if(!scrubbing)showPosition(now);
        frame=requestAnimationFrame(render);
      }
      frame=requestAnimationFrame(render);
    }catch(error){
      if(token!==request)return;
      stopAt(position);
      console.warn("Mixer playback:",error);
      setStatus("Lecture indisponible. Les autres exemples sonores restent accessibles.");
    }
  }
  function applySelection(){
    if(ctx&&playing){
      for(const key of keys){
        const param=activeNodes[key]?.gain.gain;
        if(param){
          const t=ctx.currentTime;param.cancelScheduledValues(t);
          param.setTargetAtTime(enabled[key]?1:0,t,.012);
        }
      }
    }
    updateButtons();
    if(!keys.some(k=>enabled[k]))setStatus("Toutes les voix sont silencieuses.");
    else if(playing)setStatus("Lecture synchronisée.");
    else if(!loading)setStatus("Sélection prête à écouter.");
  }
  playButton.addEventListener("click",()=>{if(playing)pause();else start();});
  restart.addEventListener("click",()=>{
    const wasPlaying=playing||loading;stopAt(0);setStatus("Retour au début de l’extrait.");if(wasPlaying)start();
  });
  for(const b of trackButtons)b.addEventListener("click",()=>{const key=b.dataset.mixTrack;enabled[key]=!enabled[key];applySelection();});
  for(const b of presets)b.addEventListener("click",()=>{keys.forEach((key,i)=>enabled[key]=b.dataset.mixPreset[i]==="1");applySelection();});
  for(const b of modeButtons)b.addEventListener("click",()=>{
    const next=b.dataset.mixMode;
    if(next===mode)return;
    const wasPlaying=playing||loading,t=positionNow();
    stopAt(t,false);mode=next;updateButtons();showPosition(position,true);
    setStatus("Source modifiée.");
    if(wasPlaying)start();
  });
  range.addEventListener("input",()=>{
    scrubbing=true;showPosition(Number(range.value),true);
  });
  range.addEventListener("change",()=>{
    const t=Number(range.value),wasPlaying=playing||loading;
    scrubbing=false;stopAt(t);if(wasPlaying&&t<duration-.02)start();
  });
  volume.addEventListener("input",()=>{
    gainValue=Number(volume.value);if(master&&ctx)master.gain.setTargetAtTime(gainValue,ctx.currentTime,.015);
  });
  for(const audio of nativeAudio) audio.addEventListener("play",()=>pause("Lecture en pause."));
  window.addEventListener("stimmen-audio-start",e=>{if(e.detail!=="laboratoire")pause();});
  window.addEventListener("pagehide",()=>pause());
  updateButtons();showPosition(0,true);
  if(!AudioContextClass)setStatus("Ce navigateur ne prend pas en charge l’écoute interactive. Les autres exemples sonores restent accessibles.");
})();

