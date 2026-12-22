"use strict";
(() => {
  const root = document.querySelector("#melodie-interieure");
  if (!root) return;
  const $ = sel => root.querySelector(sel);
  const all = sel => [...root.querySelectorAll(sel)];
  const modes = all("[data-harmonic-mode]"), textures = all("[data-harmonic-texture]");
  const mixes = all("[data-harmonic-mix]"), pairs = all("[data-harmonic-pair]");
  const polyOnly = all("[data-poly-only]");
  const play = $("#harmonic-play"), reset = $("#harmonic-reset"), volume = $("#harmonic-volume");
  const progress = $("#harmonic-progress"), time = $("#harmonic-time"), status = $("#harmonic-status");
  const pairStatus = $("#harmonic-pair-status");
  const sequencePanel = $("#harmonic-sequence-panel"), columns = all("[data-harmonic-column]");
  const AudioCtx = window.AudioContext || window.webkitAudioContext;

  // Pure fifth: 3:2, so the common partials have exactly the same frequencies.
  const fundamental = 58.27047, base = [.105,.060,.040,.027,.018,.013,.011,.009,.007];
  const emphasis = .19, stepDuration = 4, duration = 16;
  const voices = all("[data-harmonic-voice]").map((el,i) => {
    const row = $(`[data-harmonic-sequence-voice="${i}"]`);
    const choices = [...row.querySelectorAll("[data-harmonic-choice]")];
    return {el, frequency:fundamental*(i===0?1:1.5),
      bars:[...el.querySelectorAll("[data-harmonic-rank]")],
      steps:[...row.querySelectorAll("[data-harmonic-step]")],
      choices, sequence:choices.map(el=>Number(el.value)), free:i===0?3:2,
      output:el.querySelector("output"), paintedRank:-1, paintedStep:-2};
  });
  let texture = "mono", mix = "both", mode = "libre", pos = 0, anchor = 0;
  let ctx, master, banks = [], active = false, loading = false;
  let token = 0, frame = 0, timer = 0, nextStep = 0, paintedControls = "", paintedPair = "", paintedColumn=-2;
  const normalMessage = "Les partiels peuvent être sélectionnés librement.";
  const rankGain = (n,rank) => base[n-1] + (n===rank?emphasis:0);
  const fmtHz = f => f.toFixed(1).replace(".",",") + " Hz";
  const fmt = t => "0:" + String(Math.floor(Math.max(0,t))).padStart(2,"0");
  const elapsed = () => mode==="sequence" ? (active?Math.max(0,ctx.currentTime-anchor)%duration:pos):0;
  const stepAt = t => Math.min(3,Math.floor(t/stepDuration));
  const rankAt = (v,t) => mode==="sequence"?v.sequence[stepAt(t)]:v.free;
  const audible = i => texture==="mono"?i===0:mix==="both"||(i===0?mix==="bb":mix==="fa");
  // Two voices share headroom, with smoothed gain changes when switching solo/mix.
  const mixGain = i => audible(i)?(texture==="poly"&&mix==="both"?.72:1):0;
  const stateText = () => mode==="sequence" ? (active?"Séquence en boucle.":"Séquence prête pour la lecture.") : (active?"Son stable, partiels sélectionnables.":normalMessage);

  function paint() {
    const t=elapsed(), step=mode==="sequence"?stepAt(t):-1;
    const ranks=voices.map(v=>rankAt(v,t));
    const controls=[texture,mix,mode].join("/");
    if (controls!==paintedControls) {
      polyOnly.forEach(e=>e.hidden=texture!=="poly");
      root.dataset.texture=texture;
      modes.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.harmonicMode===mode)));
      textures.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.harmonicTexture===texture)));
      mixes.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.harmonicMix===mix)));
      voices.forEach((v,i)=>v.el.dataset.audible=String(audible(i)));
      reset.hidden=mode==="libre";
      sequencePanel.hidden=mode==="libre";
      paintedControls=controls;
    }
    voices.forEach((v,i)=>{
      const rank=ranks[i];
      if(rank!==v.paintedRank) {
        v.output.textContent=rank+" · "+fmtHz(rank*v.frequency);
        for(const b of v.bars) {
          const n=Number(b.dataset.harmonicRank);
          b.setAttribute("aria-pressed",String(n===rank));
          b.querySelector("i").style.setProperty("--level",Math.round(rankGain(n,rank)/.32*100)+"%");
        }
        v.paintedRank=rank;
      }
      if(step!==v.paintedStep) {
        v.steps.forEach(e=>e.dataset.active=String(Number(e.dataset.harmonicStep)===step));
        v.paintedStep=step;
      }
    });
    const pair = ranks[0]%3===0 && ranks[1]*3===ranks[0]*2 ? ranks[0]/3:0;
    const pairKey=[pair,mix,texture].join("/");
    if(pairKey!==paintedPair) {
      pairs.forEach(b=>b.setAttribute("aria-pressed",String(Number(b.dataset.harmonicPair)===pair)));
      pairStatus.textContent=mix!=="both"?"Écoute d’une seule voix. Les paires restent sélectionnables.":
        pair?"Les deux partiels mis en relief coïncident à "+fmtHz(pair*3*fundamental)+".":
        "Les partiels mis en relief diffèrent ; des fréquences communes restent présentes dans les deux sons.";
      paintedPair=pairKey;
    }
    if(step!==paintedColumn){columns.forEach(e=>e.dataset.active=String(Number(e.dataset.harmonicColumn)===step));paintedColumn=step;}
    progress.style.width=(mode==="sequence"?100*t/duration:0)+"%";
    time.textContent=mode==="sequence"?fmt(t)+" / "+fmt(duration):"Exploration libre";
    play.textContent=loading?"Chargement…":active?"Pause":"Écouter";
    play.disabled=loading;
    play.setAttribute("aria-label",loading?"Préparation du son":active?"Mettre la mélodie intérieure en pause":"Écouter la mélodie intérieure");
  }

  function hold(param,t) {
    if(typeof param.cancelAndHoldAtTime==="function") {
      try {param.cancelAndHoldAtTime(t);return;} catch(_) {}
    }
    const v=param.value;param.cancelScheduledValues(t);param.setValueAtTime(v,t);
  }
  function accent(ranks,t) {
    banks.forEach((bank,i)=>bank.nodes.forEach(({gain},j)=>gain.gain.setTargetAtTime(rankGain(j+1,ranks[i]),t,.085)));
  }
  const sequenceRanks = index => voices.map(v=>v.sequence[index%4]);
  function holdPartials(t) {banks.forEach(bank=>bank.nodes.forEach(({gain})=>hold(gain.gain,t)));}
  function extend() {
    if(!active||mode!=="sequence") return;
    const t=ctx.currentTime, actual=Math.max(0,Math.floor((t-anchor)/stepDuration));
    if(nextStep<=actual) {holdPartials(t);accent(sequenceRanks(actual),t);nextStep=actual+1;}
    while(anchor+nextStep*stepDuration<=t+24) {
      accent(sequenceRanks(nextStep),anchor+nextStep*stepDuration);
      nextStep++;
    }
  }
  function updateSound() {
    if(!active) return;
    const t=ctx.currentTime;
    holdPartials(t);
    if(mode==="sequence") {
      const index=Math.max(0,Math.floor((t-anchor)/stepDuration));
      accent(sequenceRanks(index),t);nextStep=index+1;extend();
    } else accent(voices.map(v=>v.free),t);
  }
  function updateMix() {
    if(!active) return;
    const t=ctx.currentTime;
    banks.forEach((bank,i)=>{hold(bank.bus.gain,t);bank.bus.gain.setTargetAtTime(mixGain(i),t,.055);});
  }
  function setMode(next) {
    if(next!==mode) {
      // Preserve the currently heard ranks when moving from a sequence to free exploration.
      if(next==="libre") {const t=elapsed();voices.forEach(v=>v.free=rankAt(v,t));}
      mode=next;pos=0;if(active)anchor=ctx.currentTime;
    }
    updateSound();paint();status.textContent=stateText();
  }
  function chooseFree(indices) {
    if(mode==="sequence") {
      const t=elapsed();voices.forEach(v=>v.free=rankAt(v,t));
      mode="libre";pos=0;if(active)anchor=ctx.currentTime;
    }
    indices.forEach(([i,rank])=>voices[i].free=rank);
    updateSound();paint();status.textContent=stateText();
  }

  function stop(message) {
    ++token;
    pos=elapsed();active=loading=false;
    cancelAnimationFrame(frame);clearInterval(timer);
    const oldMaster=master, old=banks;
    master=null;banks=[];
    if(ctx&&oldMaster) {
      const t=ctx.currentTime,end=t+.085;
      hold(oldMaster.gain,t);oldMaster.gain.linearRampToValueAtTime(0,end);
      old.forEach(bank=>bank.nodes.forEach(({osc,gain})=>{
        hold(gain.gain,t);try {osc.stop(end+.005);}catch(_){}
      }));
      window.setTimeout(()=>{
        old.forEach(bank=>{bank.nodes.forEach(({osc,gain})=>{try {osc.disconnect();gain.disconnect();}catch(_){}});try{bank.bus.disconnect();}catch(_){}});
        try{oldMaster.disconnect();}catch(_){}
      },150);
    }
    paint();status.textContent=message||stateText();
  }
  function pause() {if(active||loading)stop("Écoute en pause.");}
  async function start() {
    if(active||loading)return;
    if(!AudioCtx){status.textContent="L’écoute interactive n’est pas disponible dans ce navigateur.";return;}
    const req=++token;
    loading=true;paint();status.textContent="Préparation du son…";
    window.dispatchEvent(new CustomEvent("stimmen-audio-start",{detail:"melodie"}));
    document.querySelectorAll("audio").forEach(a=>a.pause());
    try {
      if(!ctx)ctx=new AudioCtx();
      if(ctx.state!=="running")await ctx.resume();
      if(req!==token)return;
      if(ctx.state!=="running")throw Error("Audio suspendu");
      const t=ctx.currentTime,begin=t+.04;
      master=ctx.createGain();master.gain.value=0;master.connect(ctx.destination);
      master.gain.setValueAtTime(0,begin);
      master.gain.linearRampToValueAtTime(Number(volume.value),begin+.12);
      // Both banks start on the same audio-clock tick. Muted voices keep their phase.
      voices.forEach((v,i)=>{
        const bus=ctx.createGain();bus.gain.value=mixGain(i);bus.connect(master);
        const bank={bus,nodes:[]};banks.push(bank);
        const rank=rankAt(v,pos);
        for(let j=0;j<base.length;j++){
          const osc=ctx.createOscillator(),gain=ctx.createGain();
          osc.type="sine";osc.frequency.value=v.frequency*(j+1);
          gain.gain.value=rankGain(j+1,rank);
          osc.connect(gain);gain.connect(bus);
          bank.nodes.push({osc,gain});osc.start(begin);
        }
      });
      anchor=begin-pos;active=true;loading=false;
      updateSound();timer=window.setInterval(extend,500);
      const tick=()=>{if(active&&req===token){paint();frame=requestAnimationFrame(tick);}};
      frame=requestAnimationFrame(tick);paint();status.textContent=stateText();
    }catch(e){if(req===token)stop("Impossible de démarrer la synthèse. La lecture peut être relancée.");}
  }

  modes.forEach(b=>b.addEventListener("click",()=>setMode(b.dataset.harmonicMode)));
  textures.forEach(b=>b.addEventListener("click",()=>{
    texture=b.dataset.harmonicTexture;updateMix();paint();
  }));
  mixes.forEach(b=>b.addEventListener("click",()=>{
    mix=b.dataset.harmonicMix;updateMix();paint();
  }));
  voices.forEach((v,i)=>{
    v.bars.forEach(b=>b.addEventListener("click",()=>chooseFree([[i,Number(b.dataset.harmonicRank)]])));
    v.choices.forEach((select,j)=>select.addEventListener("change",()=>{
      v.sequence[j]=Math.max(1,Math.min(base.length,Number(select.value)));setMode("sequence");
    }));
  });
  pairs.forEach(b=>b.addEventListener("click",()=>{
    const n=Number(b.dataset.harmonicPair);
    mix="both";updateMix();chooseFree([[0,n*3],[1,n*2]]);
  }));
  play.addEventListener("click",()=>active?pause():start());
  reset.addEventListener("click",()=>{pos=0;if(active){anchor=ctx.currentTime;updateSound();}paint();status.textContent=stateText();});
  volume.addEventListener("input",()=>{if(master){const t=ctx.currentTime;hold(master.gain,t);master.gain.setTargetAtTime(Number(volume.value),t,.025);}});
  window.addEventListener("stimmen-audio-start",e=>{if(e.detail!=="melodie")pause();});
  document.querySelectorAll("audio").forEach(a=>a.addEventListener("play",pause));
  window.addEventListener("pagehide",pause);
  paint();
})();
