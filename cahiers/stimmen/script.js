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
  const rings=[
    {key:"dawr",n:7,r:156,col:"var(--dawr-deep)"},
    {key:"kick",n:8,r:116,col:"var(--kick-deep)"},
    {key:"aqsaq",n:9,r:76,col:"var(--aqsaq-deep)"}
  ];
  const pt=(r,j,n)=>[center+r*Math.sin(2*Math.PI*j/n),center-r*Math.cos(2*Math.PI*j/n)];
  s(svg,"title",{},"Réalignement des cycles de sept, huit et neuf croches");
  s(svg,"desc",{},"Les points tournent à une vitesse différente sur trois anneaux. Ils se retrouvent simultanément au sommet après 504 croches.");
  const axis=line(svg,200,23,200,126,{stroke:"var(--muted)","stroke-width":1.5,"stroke-dasharray":"3 5"});
  txt(svg,200,13,"DÉBUT DE CYCLE",{"font-size":11,"font-weight":600,"letter-spacing":2,"text-anchor":"middle",fill:"var(--muted)"});
  rings.forEach(r=>{
    r.track=s(svg,"circle",{cx:center,cy:center,r:r.r,fill:"none",stroke:r.col,"stroke-width":2,opacity:.45});
    r.flash=s(svg,"circle",{cx:center,cy:center,r:r.r,fill:"none",stroke:r.col,"stroke-width":8,opacity:0});
    for(let i=0;i<r.n;i++){
      const [x,y]=pt(r.r,i,r.n);
      s(svg,"circle",{cx:x,cy:y,r:i===0?5.5:3.3,fill:i===0?r.col:"var(--surface)",stroke:r.col,"stroke-width":1.5});
    }
    const [x,y]=pt(r.r,0,r.n);
    r.halo=s(svg,"circle",{cx:x,cy:y,r:13,fill:r.col,opacity:.14});
    r.marker=s(svg,"circle",{cx:x,cy:y,r:7.5,fill:r.col,stroke:"var(--surface)","stroke-width":2.5});
  });
  const numeral=txt(svg,200,200,"0",{"font-family":"EB Garamond, Georgia, serif","font-size":48,"letter-spacing":-1.6,"text-anchor":"middle",fill:"var(--ink)"});
  txt(svg,200,225,"/ 504 CROCHES",{"font-size":10,"letter-spacing":1,"text-anchor":"middle",fill:"var(--muted)"});
  const $=id=>document.getElementById(id);
  const position=$("cycle-position"), output=$("cycle-output"), state=$("cycle-state"), play=$("cycle-play"), speed=$("cycle-speed");
  let value=0, playing=false, frame=0, lastTime=0, previousStep=-1;
  function show(t,force=false){
    value=Math.max(0,Math.min(total,t));
    const step=Math.min(total,Math.floor(value+1e-8));
    // One point per eighth-note position, with a continuous motion while playing.
    for(const ring of rings){
      const [x,y]=pt(ring.r,value%ring.n,ring.n);
      for(const node of [ring.marker,ring.halo]){node.setAttribute("cx",x);node.setAttribute("cy",y);}
      const phase=value%ring.n;
      const light=Math.max(0,1-phase/.75);
      ring.flash.setAttribute("opacity",String(light*.28));
      ring.track.setAttribute("opacity",String(.45+light*.43));
      ring.track.setAttribute("stroke-width",String(2+light*1.1));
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
  function stop(){
    playing=false;cancelAnimationFrame(frame);frame=0;lastTime=0;
    play.textContent=value>=total?"Relecture":"Lecture";
    play.setAttribute("aria-pressed","false");
  }
  function tick(now){
    if(!playing)return;
    if(lastTime)show(value+(now-lastTime)/1000*(tempo/30)*Number(speed.value));
    lastTime=now;
    if(value>=total){stop();show(total,true);return;}
    frame=requestAnimationFrame(tick);
  }
  play.addEventListener("click",()=>{
    if(playing){stop();show(Math.floor(value),true);return;}
    if(value>=total)show(0,true);
    playing=true;lastTime=0;
    play.textContent="Pause";play.setAttribute("aria-pressed","true");
    frame=requestAnimationFrame(tick);
  });
  function seek(t){stop();show(t,true);play.textContent=value>=total?"Relecture":"Lecture";}
  position.addEventListener("input",()=>seek(Number(position.value)));
  $("cycle-reset").addEventListener("click",()=>seek(0));
  $("cycle-prev").addEventListener("click",()=>seek(Math.floor(value)-1));
  $("cycle-next").addEventListener("click",()=>seek(Math.floor(value)+1));
  $("cycle-jump").addEventListener("click",()=>seek(496));
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&playing){stop();show(Math.floor(value),true);}});
  show(0,true);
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
