// Sons sintetizados (sem arquivos): motor, vibrador do manche, catraca do compensador, alertas
export function createAudio() {
  let ctx = null, master, engineGain, engineFilter, shakerGain, muted = false;
  let lastClack = 0;

  function init() {
    if (ctx) return;
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    master = ctx.createGain(); master.gain.value = 0.55; master.connect(ctx.destination);
    // ruído marrom para o motor/vento
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0; for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
    const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;
    engineFilter = ctx.createBiquadFilter(); engineFilter.type = 'lowpass'; engineFilter.frequency.value = 400;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    noise.connect(engineFilter).connect(engineGain).connect(master); noise.start();
    // vibrador do manche (stick shaker): grave pulsante
    const osc = ctx.createOscillator(); osc.type = 'square'; osc.frequency.value = 55;
    const am = ctx.createOscillator(); am.frequency.value = 17;
    const amGain = ctx.createGain(); amGain.gain.value = 0.5;
    shakerGain = ctx.createGain(); shakerGain.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220;
    am.connect(amGain).connect(shakerGain.gain);
    osc.connect(lp).connect(shakerGain).connect(master); osc.start(); am.start();
  }

  function beep(freq, dur = 0.12, type = 'sine', vol = 0.25, when = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  function clack() {   // catraca da roda do compensador
    if (!ctx || muted) return;
    const t = ctx.currentTime, b = ctx.createBuffer(1, 800, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 6);
    const s = ctx.createBufferSource(); s.buffer = b; const g = ctx.createGain(); g.gain.value = 0.5;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2400;
    s.connect(f).connect(g).connect(master); s.start(t);
  }
  function boom() {
    if (!ctx || muted) return;
    const t = ctx.currentTime, len = ctx.sampleRate * 2.5, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const s = ctx.createBufferSource(); s.buffer = b;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(1200, t); f.frequency.exponentialRampToValueAtTime(120, t + 2);
    const g = ctx.createGain(); g.gain.value = 1.2;
    s.connect(f).connect(g).connect(master); s.start(t);
  }

  return {
    init,
    toggle() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.55; return muted; },
    get muted() { return muted; },
    update(v, dt) {
      if (!ctx) return;
      const flying = v.phase !== 'lobby';
      const target = flying ? 0.08 + (v.throttle / 100) * 0.22 + Math.max(0, v.speed - 300) * 0.002 : 0.06;
      engineGain.gain.value += (target - engineGain.gain.value) * Math.min(1, dt * 3);
      engineFilter.frequency.value = 250 + v.speed * 1.4;
      const sh = v.phase === 'voo' && v.shaker && !muted ? 0.35 : 0;
      shakerGain.gain.value += (sh - shakerGain.gain.value) * Math.min(1, dt * 8);
      if (v.phase === 'voo' && v.mcasOn) { lastClack -= dt; if (lastClack <= 0) { clack(); lastClack = 0.16; } }
    },
    alert() { beep(880, 0.15, 'square', 0.12); beep(660, 0.2, 'square', 0.12, 0.18); },
    good() { beep(660, 0.12, 'sine', 0.2); beep(990, 0.18, 'sine', 0.2, 0.12); },
    bad() { beep(220, 0.3, 'sawtooth', 0.12); },
    crank() { clack(); },
    win() { [523, 659, 784, 1046].forEach((f, i) => beep(f, 0.35, 'triangle', 0.22, i * 0.14)); },
    crash() { boom(); },
  };
}
