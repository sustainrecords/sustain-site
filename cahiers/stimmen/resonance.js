"use strict";
(() => {
  const root = document.querySelector("#entendre-invisible");
  if (!root) return;
  const $ = sel => root.querySelector(sel);
  const modes = [...root.querySelectorAll("[data-resonance-mode]")];
  const play = $("#resonance-play"), reset = $("#resonance-reset"), loopButton = $("#resonance-loop");
  const focus = $("#resonance-range"), focusValue = $("#resonance-focus-value");
  const volume = $("#resonance-volume"), status = $("#resonance-status");
  const progress = $("#resonance-progress"), time = $("#resonance-time");
  const visual = $(".resonance-visual");
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  // Twenty seconds of the already-public apparition passage, with both textures.
  const offset = 13.5, duration = 20, seamFade = .15, keys = ["voix", "synthese"];
  let ctx, cached, master, envelope, nodes = [], mode = "voix";
  let active = false, loading = false, position = 0, clock = 0, token = 0, frame = 0;
  let loop = Boolean(loopButton);
  const intro = () => loop
    ? "Extrait de 20 secondes, en boucle. Vous pouvez désactiver la répétition à tout moment."
    : "Extrait de 20 secondes, pendant la coexistence des voix et de la synthèse.";
  const now = () => {
    if (!active) return position;
    const elapsed = position + Math.max(0, ctx.currentTime - clock);
    return loop ? elapsed % duration : Math.min(duration, elapsed);
  };
  const setStatus = s => {status.textContent = s;};
  const gainTo = (param, value) => param.setTargetAtTime(value, ctx.currentTime, .025);
  const enabled = key => mode === "deux" || mode === key;
  const soundGain = key => enabled(key) ? (mode === "deux" ? .5 : 1) : 0;
  const filterMix = () => Number(focus.value) / 100;
  const wetLevel = key => key === "voix" ? 1.8 : 1.1;
  const fmt = t => "0:" + String(Math.floor(t)).padStart(2, "0");
  function paint(t = position) {
    progress.max = duration; progress.value = t; time.textContent = fmt(t) + " / " + fmt(duration);
    if (loopButton) loopButton.setAttribute("aria-pressed", String(loop));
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
      const t = ctx.currentTime, end = t + .065;
      if (typeof oldMaster.gain.cancelAndHoldAtTime === "function") {
        oldMaster.gain.cancelAndHoldAtTime(t);
      } else {
        const level = oldMaster.gain.value;
        oldMaster.gain.cancelScheduledValues(t);
        oldMaster.gain.setValueAtTime(level, t);
      }
      oldMaster.gain.linearRampToValueAtTime(0, end);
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
  // Build a sample-accurate loop in memory. Blend its last 150 ms with
  // the 150 ms immediately *before* the original starting point, so the
  // seam meets the first sample naturally. Both tracks share the same seam.
  function makeLoop(buffer) {
    const rate = buffer.sampleRate;
    const start = Math.round(offset * rate), length = Math.round(duration * rate);
    const fade = Math.round(seamFade * rate);
    if (start < fade || start + length > buffer.length) throw new Error("Extrait trop court");
    const result = ctx.createBuffer(buffer.numberOfChannels, length, rate);
    for (let ch = 0; ch < result.numberOfChannels; ch++) {
      const input = buffer.getChannelData(ch), output = result.getChannelData(ch);
      output.set(input.subarray(start, start + length));
      for (let i = 0; i < fade; i++) {
        const w = .5 - .5 * Math.cos(Math.PI * i / (fade - 1));
        const j = length - fade + i;
        output[j] = output[j] * (1 - w) + input[start - fade + i] * w;
      }
    }
    return result;
  }
  async function buffers() {
    if (!cached) cached = Promise.all(keys.map(async key => {
      const response = await fetch("audio/voix/apparition-" + key + ".mp3", {cache:"force-cache"});
      if (!response.ok) throw new Error("Audio absent");
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      return [key, makeLoop(buffer)];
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
      if (!loop) {
        envelope.gain.setValueAtTime(1, clock+remain-fade);
        envelope.gain.linearRampToValueAtTime(0, clock+remain);
      }
      for (const key of keys) {
        const src = ctx.createBufferSource(), gain = ctx.createGain();
        const filter = ctx.createBiquadFilter(), dry = ctx.createGain(), wet = ctx.createGain();
        src.buffer = decoded[key];
        src.loop = loop; src.loopStart = 0; src.loopEnd = duration;
        // Real band-pass filter, no generated note. Approximate 55 Hz passband.
        filter.type = "bandpass"; filter.frequency.value = 521; filter.Q.value = 9.5;
        dry.gain.value = 1-x; wet.gain.value = x*wetLevel(key); gain.gain.value = soundGain(key);
        src.connect(dry); src.connect(filter); filter.connect(wet);
        dry.connect(gain); wet.connect(gain); gain.connect(master);
        nodes.push({key,src,filter,dry,wet,gain});
        // No JS timer at the join: the audio engine repeats the prepared buffer.
        src.start(clock, position);
      }
      active = true; loading = false;
      paint(); setStatus(loop ? "Lecture en boucle." : "");
      const tick = () => {
        if (!active || req !== token) return;
        const t = now(); paint(t);
        if (!loop && t >= duration-.005) {stop(duration,"Fin de l’extrait. Vous pouvez changer de son et réécouter."); return;}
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
    const wasPlaying = active || loading; stop(0, intro()); if (wasPlaying) start();
  });
  if (loopButton) loopButton.addEventListener("click", () => {
    const wasPlaying = active || loading, t = now();
    if (wasPlaying) stop(t);
    loop = !loop; paint(); setStatus(intro());
    if (wasPlaying) start();
  });
  window.addEventListener("stimmen-audio-start", e => {if (e.detail !== "resonance") pause();});
  document.querySelectorAll("audio").forEach(a => a.addEventListener("play", pause));
  window.addEventListener("pagehide", pause);
  applyFocus(); paint(); setStatus(intro());
})();
