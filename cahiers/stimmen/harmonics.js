"use strict";
(() => {
  const root = document.querySelector("#melodie-interieure");
  if (!root) return;
  const $ = sel => root.querySelector(sel);
  const modes = [...root.querySelectorAll("[data-harmonic-mode]")];
  const bars = [...root.querySelectorAll("[data-harmonic-rank]")];
  const stepLabels = [...root.querySelectorAll("[data-harmonic-step]")];
  const choices = [...root.querySelectorAll("[data-harmonic-choice]")];
  const play = $("#harmonic-play"), reset = $("#harmonic-reset"), volume = $("#harmonic-volume");
  const current = $("#harmonic-current"), progress = $("#harmonic-progress"), time = $("#harmonic-time");
  const status = $("#harmonic-status");
  const AudioCtx = window.AudioContext || window.webkitAudioContext;

  // Nine fixed frequencies. The sequence changes gain, not pitch.
  const fundamental = 58.27047, base = [.105,.060,.040,.027,.018,.013,.011,.009,.007];
  const emphasis = .19, stepDuration = 4, duration = stepDuration * choices.length;
  const sequence = choices.map(el => Number(el.value));
  let mode = "libre", freeRank = 3, pos = 0, anchor = 0;
  let ctx, master, voices = [], active = false, loading = false;
  let token = 0, frame = 0, timer = 0, nextStep = 0;
  let paintedRank = -1, paintedStep = -2, paintedMode = "";
  const normalMessage = "Sélection libre des partiels, ou succession de quatre résonances.";
  const rankGain = (n, rank) => base[n-1] + (n === rank ? emphasis : 0);
  const fmtHz = f => f.toFixed(1).replace(".", ",") + " Hz";
  const fmt = t => "0:" + String(Math.floor(Math.max(0, t))).padStart(2, "0");
  const elapsed = () => mode === "sequence" ? (active ? Math.max(0,ctx.currentTime-anchor)%duration : pos) : 0;
  const stepAt = t => Math.min(sequence.length-1, Math.floor(t/stepDuration));
  const rankAt = t => mode === "sequence" ? sequence[stepAt(t)] : freeRank;
  const stateText = () => active ? (mode === "sequence" ? "Séquence en boucle." : "Son stable, partiels sélectionnables.") : normalMessage;

  function paint() {
    const t = elapsed(), step = mode === "sequence" ? stepAt(t) : -1;
    const rank = rankAt(t);
    if (rank !== paintedRank || mode !== paintedMode) {
      current.textContent = rank + " · " + fmtHz(rank * fundamental);
      for (const b of bars) {
        const n = Number(b.dataset.harmonicRank);
        b.setAttribute("aria-pressed", String(n === rank));
        b.querySelector("i").style.setProperty("--level", Math.round(rankGain(n,rank)/.32*100) + "%");
      }
      paintedRank = rank;
    }
    if (step !== paintedStep || mode !== paintedMode) {
      for (const label of stepLabels) {
        label.dataset.active = String(Number(label.dataset.harmonicStep) === step);
      }
      paintedStep = step;
    }
    if (mode !== paintedMode) {
      modes.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.harmonicMode === mode)));
      reset.hidden = mode === "libre";
      paintedMode = mode;
    }
    progress.style.width = (mode === "sequence" ? 100*t/duration : 0) + "%";
    time.textContent = mode === "sequence" ? "Étape " + (step+1) + " / " + sequence.length + " · " + fmt(t) + " / " + fmt(duration) : "Exploration libre";
    play.textContent = loading ? "Chargement…" : active ? "Pause" : "Écouter";
    play.disabled = loading;
    play.setAttribute("aria-label", loading ? "Préparation du son" : active ? "Mettre la mélodie intérieure en pause" : "Écouter la mélodie intérieure");
  }

  // AudioParam scheduling is driven by the audio clock; the animation is only a display.
  function hold(param, t) {
    if (typeof param.cancelAndHoldAtTime === "function") param.cancelAndHoldAtTime(t);
    else {const v = param.value; param.cancelScheduledValues(t); param.setValueAtTime(v,t);}
  }
  function accent(rank,t) {
    voices.forEach(({gain},i) => gain.gain.setTargetAtTime(rankGain(i+1,rank),t,.085));
  }
  function extend() {
    if (!active || mode !== "sequence") return;
    const t = ctx.currentTime;
    const actualStep = Math.max(0, Math.floor((t-anchor)/stepDuration));
    if (nextStep <= actualStep) {
      // Recover timing after a long browser suspension without accumulating missed notes.
      voices.forEach(({gain}) => hold(gain.gain,t));
      accent(sequence[actualStep%sequence.length],t);
      nextStep = actualStep+1;
    }
    // Pre-schedule several transitions so looping is not dependent on animation frames.
    while (anchor + nextStep*stepDuration <= t+24) {
      accent(sequence[nextStep%sequence.length],anchor+nextStep*stepDuration);
      nextStep++;
    }
  }
  function updateSound() {
    if (!active) return;
    const t = ctx.currentTime;
    voices.forEach(({gain}) => hold(gain.gain,t));
    if (mode === "sequence") {
      const index = Math.max(0,Math.floor((t-anchor)/stepDuration));
      accent(sequence[index%sequence.length],t);
      nextStep = index+1;
      extend();
    } else accent(freeRank,t);
  }
  function setMode(next) {
    if (next !== mode) {
      mode = next;
      pos = 0;
      if (active) anchor = ctx.currentTime;
    }
    updateSound();
    paint();
    status.textContent = stateText();
  }

  function stop(message) {
    ++token;
    pos = elapsed();
    active = loading = false;
    cancelAnimationFrame(frame);
    clearInterval(timer);
    const oldMaster = master, old = voices;
    master = null; voices = [];
    if (ctx && oldMaster) {
      const t = ctx.currentTime, end = t+.085;
      hold(oldMaster.gain,t);
      oldMaster.gain.linearRampToValueAtTime(0,end);
      old.forEach(({osc,gain}) => {
        hold(gain.gain,t);
        try {osc.stop(end+.005);} catch (_) {}
      });
      window.setTimeout(() => {
        old.forEach(({osc,gain}) => {try {osc.disconnect();gain.disconnect();} catch (_) {}});
        try {oldMaster.disconnect();} catch (_) {}
      },150);
    }
    paint(); status.textContent = message || normalMessage;
  }
  function pause() {if (active || loading) stop("Écoute en pause.");}
  async function start() {
    if (active || loading) return;
    if (!AudioCtx) {status.textContent = "L’écoute interactive n’est pas disponible dans ce navigateur."; return;}
    const req = ++token;
    loading = true; paint(); status.textContent = "Préparation du son…";
    window.dispatchEvent(new CustomEvent("stimmen-audio-start",{detail:"melodie"}));
    document.querySelectorAll("audio").forEach(a => a.pause());
    try {
      if (!ctx) ctx = new AudioCtx();
      if (ctx.state !== "running") await ctx.resume();
      if (req !== token) return;
      if (ctx.state !== "running") throw Error("Audio suspendu");
      const t = ctx.currentTime, begin = t+.04;
      const rank = rankAt(pos);
      master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
      master.gain.setValueAtTime(0,begin);
      master.gain.linearRampToValueAtTime(Number(volume.value),begin+.12);
      for (let i=0;i<base.length;i++) {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = "sine"; osc.frequency.value = fundamental*(i+1);
        gain.gain.value = rankGain(i+1,rank);
        osc.connect(gain); gain.connect(master); osc.start(begin);
        voices.push({osc,gain});
      }
      anchor = begin-pos;
      active = true; loading = false;
      updateSound();
      timer = window.setInterval(extend,500);
      const tick = () => {if (active && req === token) {paint(); frame = requestAnimationFrame(tick);}};
      frame = requestAnimationFrame(tick); paint();
      status.textContent = stateText();
    } catch (e) {if (req === token) stop("Impossible de démarrer la synthèse. La lecture peut être relancée.");}
  }

  modes.forEach(b => b.addEventListener("click", () => setMode(b.dataset.harmonicMode)));
  bars.forEach(b => b.addEventListener("click", () => {
    freeRank = Number(b.dataset.harmonicRank); setMode("libre");
  }));
  choices.forEach((select,i) => select.addEventListener("change", () => {
    sequence[i] = Math.max(1,Math.min(base.length,Number(select.value)));
    setMode("sequence");
  }));
  play.addEventListener("click", () => active ? pause() : start());
  reset.addEventListener("click", () => {
    pos = 0;
    if (active) {anchor = ctx.currentTime; updateSound();}
    paint(); status.textContent = stateText();
  });
  volume.addEventListener("input", () => {if (master) {const t=ctx.currentTime;hold(master.gain,t);master.gain.setTargetAtTime(Number(volume.value),t,.025);}});
  window.addEventListener("stimmen-audio-start", e => {if (e.detail !== "melodie") pause();});
  document.querySelectorAll("audio").forEach(a => a.addEventListener("play",pause));
  window.addEventListener("pagehide",pause);
  paint();
})();
