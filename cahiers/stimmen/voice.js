"use strict";
(()=>{
 const data=window.STIMMEN_VOICE_DATA, root=document.querySelector("#voice-console");
 if(!data||!root)return;
 const $=s=>document.querySelector(s), keys=["voix","synthese","ensemble"];
 const play=$("#voice-play"),reset=$("#voice-reset"),loopBtn=$("#voice-loop"),seek=$("#voice-seek"),volume=$("#voice-volume"),time=$("#voice-time"),status=$("#voice-status");
 const modes=[...root.querySelectorAll("[data-voice-mode]")],passages=[...root.querySelectorAll("[data-voice-passage]")];
 const envelope=$("#voice-envelope"),spectrum=$("#voice-spectrum"),spectrogram=$("#voice-spectrogram");
 const panels={spectrogram:$("#voice-spectrogram-panel"),envelope:$("#voice-envelope-panel")};
 const viewButtons=[...root.querySelectorAll("[data-voice-view]")], spectroImages={};
 let view="spectrogram";
 for(const p of ["apparition","effacement"]){
   spectroImages[p]={};
   for(const k of ["voix","synthese"]){
     const img=new Image();
     img.addEventListener("load",()=>{if(p===passage&&view==="spectrogram")drawSpectrogram(now())});
     img.src="figures/spectrogramme-"+p+"-"+k+".png";
     spectroImages[p][k]=img;
   }
 }
 const AudioCtx=window.AudioContext||window.webkitAudioContext;
 let passage="apparition",mode="deux",ctx=null,master=null,nodes={},cache=new Map(),position=0,clock=0,active=false,loading=false,loop=false,token=0,frame=0,scrubbing=false;
 const duration=()=>data[passage].duration, bounds=t=>Math.max(0,Math.min(duration(),t));
 const fmt=t=>Math.floor(t/60)+":"+String(Math.floor(t%60)).padStart(2,"0");
 const css=k=>getComputedStyle(document.documentElement).getPropertyValue(k).trim();
 const enabled=k=>mode==="ensemble"?k==="ensemble":mode==="deux"?k!=="ensemble":k===mode;
 function canvasContext(canvas){
   const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight),d=Math.min(window.devicePixelRatio||1,2);
   if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)}
   const c=canvas.getContext("2d");c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);return {c,w,h};
 }
 function drawSpectrum(){
   const {c,w,h}=canvasContext(spectrum), left=12,right=w-12,plot=right-left;
   const freqs=data.spectre.frequencies, x=f=>left+(f-80)/1370*plot, center=x(520), height=64;
   c.font='12px '+css("--sans");c.textAlign="center";c.fillStyle=css("--muted");
   c.fillText("≈ 520 Hz",center,14);
   c.fillStyle=css("--dawr-soft");c.fillRect(x(495),21,x(550)-x(495),h-48);
   c.strokeStyle=css("--line-strong");c.setLineDash([3,3]);c.beginPath();c.moveTo(center,21);c.lineTo(center,h-27);c.stroke();c.setLineDash([]);
   [["voix","Voix",css("--dawr-deep"),28],["synthese","Synthèse",css("--accent"),112]].forEach(([key,label,col,top])=>{
     const base=top+height;
     c.textAlign="left";c.fillStyle=col;c.font='500 13px '+css("--sans");c.fillText(label,left,top+10);
     c.beginPath();c.strokeStyle=css("--line");c.moveTo(left,base);c.lineTo(right,base);c.stroke();
     c.beginPath();c.lineWidth=1.6;c.strokeStyle=col;
     data.spectre[key].forEach((v,i)=>{const xx=x(freqs[i]),yy=base-(v+45)/45*(height-15);i===0?c.moveTo(xx,yy):c.lineTo(xx,yy)});c.stroke();
   });
   c.textAlign="center";c.font='11px '+css("--mono");c.fillStyle=css("--muted");
   [200,520,1000,1250].forEach(f=>c.fillText(f===520?"":String(f),x(f),h-9));
   c.textAlign="right";c.fillText("Hz",right,h-9);
 }
 function drawEnvelope(t=position){
   const {c,w,h}=canvasContext(envelope),left=8,right=w-8,span=right-left, rowH=(h-4)/2, curves=data[passage];
   [["voix","Voix",css("--dawr-deep"),0],["synthese","Synthèse",css("--accent"),rowH+4]].forEach(([key,label,col,top])=>{
     const base=top+rowH-5,peak=rowH-26;
     c.globalAlpha=mode==="ensemble"||enabled(key)?1:.34;
     c.fillStyle=col;c.font='500 13px '+css("--sans");c.textAlign="left";c.fillText(label,left,top+15);
     const arr=curves[key];c.beginPath();c.moveTo(left,base);arr.forEach((v,i)=>c.lineTo(left+i/(arr.length-1)*span,base-v*peak));c.lineTo(right,base);c.closePath();
     c.globalAlpha*=.25;c.fill();c.globalAlpha=mode==="ensemble"||enabled(key)?1:.34;
     c.beginPath();arr.forEach((v,i)=>{const xx=left+i/(arr.length-1)*span,yy=base-v*peak;i?c.lineTo(xx,yy):c.moveTo(xx,yy)});c.strokeStyle=col;c.lineWidth=1.6;c.stroke();c.globalAlpha=1;
     c.beginPath();c.moveTo(left,base);c.lineTo(right,base);c.strokeStyle=css("--line");c.lineWidth=1;c.stroke();
   });
   const cx=left+bounds(t)/duration()*span;
   c.strokeStyle=css("--ink");c.lineWidth=1.3;c.beginPath();c.moveTo(cx,22);c.lineTo(cx,h-5);c.stroke();
 }
 function drawSpectrogram(t=position){
   if(view!=="spectrogram"||!spectrogram)return;
   const {c,w,h}=canvasContext(spectrogram),left=w<430?44:49,right=w-12,plot=Math.max(1,right-left);
   const upper=22,lower=26,gap=32,rowH=(h-upper-lower-gap)/2;
   if(rowH<5)return;
   const mono=css("--mono"),sans=css("--sans"),ink=css("--ink"),muted=css("--muted");
   c.font='11px '+mono;
   for(const [i,key,label] of [[0,"voix","Voix"],[1,"synthese","Synthèse"]]){
     const top=upper+i*(rowH+gap),base=top+rowH,fy=f=>base-f/1600*rowH;
     const img=spectroImages[passage][key];
     c.font='500 13px '+sans;c.fillStyle=ink;c.textAlign="left";c.fillText(label,left,top-6);
     c.fillStyle="#131922";c.fillRect(left,top,plot,rowH);
     if(img.complete&&img.naturalWidth)c.drawImage(img,left,top,plot,rowH);
     else{c.fillStyle="#f3edda";c.textAlign="center";c.font='12px '+sans;c.fillText("Chargement…",left+plot/2,top+rowH/2)}
     c.textAlign="right";c.font='11px '+mono;c.fillStyle=muted;
     for(const f of [0,520,1000,1600]){
       const y=fy(f);
       c.fillStyle=f===520?css("--accent"):muted;
       c.fillText(String(f),left-5,y+4);
       if(f===520){
         c.save();c.setLineDash([5,4]);c.strokeStyle="rgba(17,21,30,.8)";c.lineWidth=2.4;c.beginPath();c.moveTo(left,y);c.lineTo(right,y);c.stroke();
         c.strokeStyle="#f3edda";c.lineWidth=1;c.beginPath();c.moveTo(left,y);c.lineTo(right,y);c.stroke();c.restore();
       }
     }
     const x=left+bounds(t)/duration()*plot;
     c.strokeStyle="#131922";c.lineWidth=3;c.beginPath();c.moveTo(x,top);c.lineTo(x,base);c.stroke();
     c.strokeStyle="#fff";c.lineWidth=1.2;c.beginPath();c.moveTo(x,top);c.lineTo(x,base);c.stroke();
   }
   c.fillStyle=muted;c.font='11px '+mono;c.textAlign="left";c.fillText("Hz",1,12);
   const ticks=w<430?[0,10,20,34]:[0,5,10,15,20,25,30,34];
   for(const tick of ticks){
     c.textAlign=tick===0?"left":tick===34?"right":"center";
     c.fillText(tick+" s",left+tick/34*plot,h-5);
   }
 }
 function drawCurrent(t=position){if(view==="spectrogram")drawSpectrogram(t);else drawEnvelope(t)}
 viewButtons.forEach(b=>b.addEventListener("click",()=>{
   view=b.dataset.voiceView;
   for(const k of Object.keys(panels))panels[k].hidden=k!==view;
   viewButtons.forEach(x=>x.setAttribute("aria-pressed",String(x.dataset.voiceView===view)));
   drawCurrent(now());
 }));
 function now(){if(!active||!ctx)return position;let p=position+Math.max(0,ctx.currentTime-clock);return loop?p%duration():bounds(p);}
 function render(t){time.textContent=fmt(t)+" / "+fmt(duration());if(!scrubbing)seek.value=t;drawCurrent(t);}
 function update(){
   play.textContent=loading?"Chargement…":active?"Pause":"Lecture";play.disabled=loading;
   play.setAttribute("aria-label",active?"Mettre en pause":loading?"Chargement audio":"Lancer la lecture");
   modes.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.voiceMode===mode)));
   passages.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.voicePassage===passage)));
   loopBtn.setAttribute("aria-pressed",String(loop));
 }
 function stopAt(t){++token;position=bounds(t);active=false;loading=false;cancelAnimationFrame(frame);frame=0;Object.values(nodes).forEach(({src,gain})=>{try{src.stop();}catch{};src.disconnect();gain.disconnect()});nodes={};update();render(position);}
 function pause(){if(active||loading){stopAt(now());status.textContent="Lecture en pause."}}
 async function start(){
   if(active||loading)return;
   if(!AudioCtx){status.textContent="L’écoute interactive n’est pas disponible dans ce navigateur.";return}
   if(position>=duration()-.04)position=0;
   let req=++token,p=passage;loading=true;update();status.textContent="Chargement audio…";
   window.dispatchEvent(new CustomEvent("stimmen-audio-start",{detail:"voix"}));
   document.querySelectorAll("audio").forEach(a=>a.pause());
   try{
    if(!ctx){ctx=new AudioCtx();master=ctx.createGain();master.gain.value=Number(volume.value);master.connect(ctx.destination)}
    if(ctx.state==="suspended")await ctx.resume();
    if(req!==token)return;
    if(!cache.has(p))cache.set(p,Promise.all(keys.map(async k=>{
     let res=await fetch("audio/voix/"+p+"-"+k+".mp3");if(!res.ok)throw Error("Fichier indisponible");return [k,await ctx.decodeAudioData(await res.arrayBuffer())];
    })).then(Object.fromEntries).catch(e=>{cache.delete(p);throw e}));
    let buffers=await cache.get(p);if(req!==token)return;
    if(keys.some(k=>Math.abs(buffers[k].duration-duration())>.08))throw Error("Durées audio incompatibles");
    clock=ctx.currentTime+.06;
    for(const k of keys){
      const src=ctx.createBufferSource(),gain=ctx.createGain();src.buffer=buffers[k];src.loop=loop;src.loopEnd=Math.min(duration(),src.buffer.duration);gain.gain.value=enabled(k)?1:0;src.connect(gain);gain.connect(master);nodes[k]={src,gain};src.start(clock,Math.min(position,src.buffer.duration-.01));
    }
    active=true;loading=false;update();status.textContent="";
    function tick(){let t=now();if(!loop&&t>=duration()-.025){stopAt(duration());status.textContent="Fin de l’extrait.";return}if(!scrubbing)render(t);frame=requestAnimationFrame(tick)}
    frame=requestAnimationFrame(tick);
   }catch(e){if(req!==token)return;stopAt(position);status.textContent="Impossible de charger l’extrait. La lecture peut être relancée."}
 }
 play.addEventListener("click",()=>active?pause():start());
 reset.addEventListener("click",()=>{const was=active||loading;stopAt(0);status.textContent="";if(was)start()});
 passages.forEach(b=>b.addEventListener("click",()=>{if(passage===b.dataset.voicePassage)return;let was=active||loading;stopAt(0);passage=b.dataset.voicePassage;seek.max=duration();update();render(0);status.textContent="";if(was)start()}));
 modes.forEach(b=>b.addEventListener("click",()=>{mode=b.dataset.voiceMode;update();Object.entries(nodes).forEach(([k,n])=>n.gain.gain.setTargetAtTime(enabled(k)?1:0,ctx.currentTime,.018));drawCurrent(now())}));
 seek.addEventListener("input",()=>{scrubbing=true;render(Number(seek.value))});
 seek.addEventListener("change",()=>{let target=Number(seek.value),was=active||loading;scrubbing=false;stopAt(target);if(was)start()});
 loopBtn.addEventListener("click",()=>{let pos=now(),was=active||loading;stopAt(pos);loop=!loop;update();if(was)start()});
 volume.addEventListener("input",()=>{if(master)master.gain.setTargetAtTime(Number(volume.value),ctx.currentTime,.02)});
 window.addEventListener("stimmen-audio-start",e=>{if(e.detail!=="voix")pause()});document.querySelectorAll("audio").forEach(a=>a.addEventListener("play",pause));
 new ResizeObserver(()=>{drawCurrent(now());drawSpectrum()}).observe(root);
 new MutationObserver(()=>{drawCurrent(now());drawSpectrum()}).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
 drawSpectrum();render(0);update();
})();
