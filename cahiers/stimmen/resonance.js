"use strict";
(() => {
  const root = document.querySelector("#entendre-invisible");
  if (!root) return;
  const $ = sel => root.querySelector(sel);
  const modes = [...root.querySelectorAll("[data-resonance-mode]")];
  const play = $("#resonance-play"), reset = $("#resonance-reset");
  const focus = $("#resonance-range"), focusValue = $("#resonance-focus-value");
  const volume = $("#resonance-volume"), status = $("#resonance-status");
  const progress = $("#resonance-progress"), time = $("#resonance-time");
  const visual = $(".resonance-visual");
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  // A twelve-second portion of the already-public apparition passage.
  const offset = 20, duration = 12, keys = ["voix", "synthese"];
  let ctx, cached, master, envelope, nodes = [], mode = "voix";
  let active = false, loading = false, position = 0, clock = 0, token = 0, frame = 0;
  const intro = "Extrait de 12 secondes, pendant la coexistence des voix et de la synthèse.";
  const now = () => active ? Math.min(duration, position + Math.max(0, ctx.currentTime - clock)) : position;
  const setStatus = s => {status.textContent = s;};
  const gainTo = (param, value) => param.setTargetAtTime(value, ctx.currentTime, .025);
  const enabled = key => mode === "deux" || mode === key;
  const soundGain = key => enabled(key) ? (mode === "deux" ? .5 : 1) : 0;
  const filterMix = () => Number(focus.value) / 100;
  const wetLevel = key => key === "voix" ? 1.8 : 1.1;
  const fmt = t => "0:" + String(Math.floor(t)).padStart(2, "0");
  function paint(t = position) {
    progress.value = t; time.textContent = fmt(t) + " / 0:12";
    play.textContent = loading ? "Chargement…" : active ? "Pause" : "Écouter";
    play.disabled = loading;
    play.setAttribute("aria-label", loading ? "Chargement de l’extrait" : active ? "Mettre l’expérience en pause" : "Écouter l’extrait");
    modes.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.resonanceMode === mode)));
  }
  function applyFocus() {
    const x = filterMix();
    visual.style.setProperty("--focus", String(x));
    const label = x === 0 ? "Son d’origine" : x === 1 ? "Résonance isolée" : Math.round(x*100) + " % de filtrage";
    focusValue.textContent = label;
    focus.setAttribute("aria-valuetext", label);
    if (ctx) for (const n of nodes) {
      gainTo(n.dry.gain, 1-x); gainTo(n.wet.gain, x*wetLevel(n.key));
    }
  }
  function stop(t, message) {
    ++token;
    position = Math.max(0, Math.min(duration, t));
    active = loading = false;
    cancelAnimationFrame(frame);
    const old = nodes, oldMaster = master, oldEnvelope = envelope;
    nodes = []; master = envelope = null;
    if (ctx && oldMaster) {
      // Ramp to silence before stopping, including on mobile and mode changes.
      const end = ctx.currentTime + .065;
      oldMaster.gain.cancelScheduledValues(ctx.currentTime);
      gainTo(oldMaster.gain, 0);
      for (const n of old) {
        try {n.src.stop(end);} catch (_) {}
      }
      window.setTimeout(() => {
        for (const n of old) {
          for (const node of [n.src,n.filter,n.dry,n.wet,n.gain]) {
            try {node.disconnect();} catch (_) {}
          }
        }
        try {oldMaster.disconnect(); oldEnvelope.disconnect();} catch (_) {}
      }, 120);
    }
    paint(); if (message !== undefined) setStatus(message);
  }
  function pause() {if (active || loading) stop(now(), "Écoute en pause.");}
  async function buffers() {
    if (!cached) cached = Promise.all(keys.map(async key => {
      const response = await fetch("audio/voix/apparition-" + key + ".mp3", {cache:"force-cache"});
      if (!response.ok) throw new Error("Audio absent");
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      if (buffer.duration < offset+duration-.05) throw new Error("Extrait trop court");
      return [key, buffer];
    })).then(Object.fromEntries).catch(e => {cached = null; throw e;});
    return cached;
  }
  async function start() {
    if (active || loading) return;
    if (!AudioCtx) {setStatus("L’écoute interactive n’est pas disponible dans ce navigateur."); return;}
    if (position >= duration-.035) position = 0;
    const req = ++token;
    loading = true; paint(); setStatus("Chargement de l’extrait…");
    window.dispatchEvent(new CustomEvent("stimmen-audio-start",{detail:"resonance"}));
    document.querySelectorAll("audio").forEach(a => a.pause());
    try {
      if (!ctx) ctx = new AudioCtx();
      if (ctx.state !== "running") await ctx.resume();
      if (req !== token) return;
      const decoded = await buffers();
      if (req !== token) return;
      const x = filterMix(), remain = duration-position;
      master = ctx.createGain(); envelope = ctx.createGain();
      master.gain.value = Number(volume.value); envelope.gain.value = 0;
      master.connect(envelope); envelope.connect(ctx.destination);
      clock = ctx.currentTime + .05;
      envelope.gain.setValueAtTime(0, clock);
      const fade = Math.min(.09, remain/3);
      envelope.gain.linearRampToValueAtTime(1, clock+fade);
      envelope.gain.setValueAtTime(1, clock+remain-fade);
      envelope.gain.linearRampToValueAtTime(0, clock+remain);
      for (const key of keys) {
        const src = ctx.createBufferSource(), gain = ctx.createGain();
        const filter = ctx.createBiquadFilter(), dry = ctx.createGain(), wet = ctx.createGain();
        src.buffer = decoded[key];
        // Real band-pass filter, no generated note. Approximate 55 Hz passband.
        filter.type = "bandpass"; filter.frequency.value = 521; filter.Q.value = 9.5;
        dry.gain.value = 1-x; wet.gain.value = x*wetLevel(key); gain.gain.value = soundGain(key);
        src.connect(dry); src.connect(filter); filter.connect(wet);
        dry.connect(gain); wet.connect(gain); gain.connect(master);
        nodes.push({key,src,filter,dry,wet,gain});
        src.start(clock, offset+position, remain);
      }
      active = true; loading = false;
      paint(); setStatus("");
      const tick = () => {
        if (!active || req !== token) return;
        const t = now(); paint(t);
        if (t >= duration-.005) {stop(duration,"Fin de l’extrait. Vous pouvez changer de son et réécouter."); return;}
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    } catch (e) {
      if (req === token) stop(position, "Impossible de charger l’extrait. Réessayez en touchant Écouter.");
    }
  }
  modes.forEach(b => b.addEventListener("click", () => {
    mode = b.dataset.resonanceMode;
    if (ctx) for (const n of nodes) gainTo(n.gain.gain, soundGain(n.key));
    paint(now());
  }));
  focus.addEventListener("input", applyFocus);
  volume.addEventListener("input", () => {if (master) gainTo(master.gain, Number(volume.value));});
  play.addEventListener("click", () => active ? pause() : start());
  reset.addEventListener("click", () => {
    const wasPlaying = active || loading; stop(0, intro); if (wasPlaying) start();
  });
  window.addEventListener("stimmen-audio-start", e => {if (e.detail !== "resonance") pause();});
  document.querySelectorAll("audio").forEach(a => a.addEventListener("play", pause));
  window.addEventListener("pagehide", pause);
  applyFocus(); paint();
})();
