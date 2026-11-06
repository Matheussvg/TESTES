import * as THREE from 'three';
import { io } from 'socket.io-client';
import { Room, STATIONS, ORDER, TUNING } from './sim.js';
import { ZONES, seatPos, spawnPos, collide, zoneAt } from './layout.js';
import { createWorld } from './world.js';
import { createCabin } from './cabin.js';
import { createAudio } from './audio.js';
import { createPlay2, S2 } from './play2.js';

const $ = id => document.getElementById(id);
const fmt = n => Math.round(n).toLocaleString('pt-BR');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const setT = (id, txt) => { const el = $(id); if (el && el.textContent !== txt) el.textContent = txt; };
const setH = (el, h) => { if (el.innerHTML !== h) el.innerHTML = h; };

// ================= RENDER =================
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const world = createWorld(renderer);
const cabin = createCabin();
const extCam = new THREE.PerspectiveCamera(40, 1, 0.5, 40000);
const pipCam = new THREE.PerspectiveCamera(30, 300 / 170, 0.5, 40000);
const fpCam = new THREE.PerspectiveCamera(75, 1, 0.05, 150);
function resize() { renderer.setSize(innerWidth, innerHeight, false); }
addEventListener('resize', resize); resize();
const audio = createAudio();

// ================= REDE / MODO =================
let mode = null, myId = null, snap = null, room = null, sock = null, spectator = false;
const send = a => { if (mode === 'online' && sock) sock.emit('act', a); else if (mode === 'local' && room) room.act(myId, a); };

try { $('nameIn').value = localStorage.getItem('hz-nome') || ''; $('salaIn').value = localStorage.getItem('hz-sala') || ''; } catch {}
const canOnline = /^https?:/.test(location.protocol) && !/claudeusercontent|claude\.ai/.test(location.hostname);
if (canOnline) {
  try {
    sock = io({ reconnectionAttempts: 4, timeout: 4000, transports: ['websocket', 'polling'] });
    sock.on('connect', () => { $('netStatus').textContent = 'Servidor conectado ✓ — todos na mesma sala jogam juntos'; $('netStatus').className = 'status ok'; $('joinBtn').disabled = false; $('telaoBtn').disabled = false; });
    sock.on('connect_error', () => { $('netStatus').textContent = 'Sem servidor encontrado: use "Treinar sozinho" ou rode o servidor (npm start).'; $('netStatus').className = 'status'; });
    sock.on('welcome', w => { myId = w.id; $('roomInfo').textContent = `Sala "${w.sala}" · aguardando a turma`; });
    sock.on('state', s => { snap = s; });
    sock.on('disconnect', () => { if (mode === 'online') showToast('Conexão perdida… tentando reconectar', 'ruim'); });
  } catch { sock = null; }
} else {
  $('netStatus').textContent = 'Prévia sem servidor: use "Treinar sozinho". Para jogar com a turma, rode o servidor (npm start).';
}

function myName() { const n = $('nameIn').value.trim() || 'Passageiro'; try { localStorage.setItem('hz-nome', n); } catch {} return n; }
$('joinBtn').onclick = () => {
  if (!sock) return; audio.init(); mode = 'online';
  const sala = $('salaIn').value.trim() || 'turma'; try { localStorage.setItem('hz-sala', sala); } catch {}
  sock.emit('join', { name: myName(), sala }); showWait();
};
$('telaoBtn').onclick = () => {
  if (!sock) return; audio.init(); mode = 'online'; spectator = true;
  sock.emit('join', { telao: true, sala: $('salaIn').value.trim() || 'turma' }); showWait();
};
$('soloBtn').onclick = () => {
  audio.init(); mode = 'local';
  room = new Room('treino', { training: true }); myId = room.addPlayer('eu', myName());
  $('roomInfo').textContent = 'Modo treino · você faz o papel das 5 equipes';
  showWait();
};
$('nameIn').addEventListener('keydown', e => { if (e.key === 'Enter') ($('joinBtn').disabled ? $('soloBtn') : $('joinBtn')).click(); });
function showWait() { $('joinBox').classList.add('hidden'); $('waitBox').classList.remove('hidden'); }
$('startBtn').onclick = () => send({ type: 'start' });
$('readyBtn').onclick = () => { const p = me(); send({ type: 'ready', on: !(p && p.ready) }); };
$('s2StartBtn').onclick = () => send({ type: 'stage2' });
$('teams').innerHTML = ORDER.map(k => `<div class="team" style="border-color:${STATIONS[k].cor}"><b style="color:${STATIONS[k].cor}">${STATIONS[k].nome}</b><p>${STATIONS[k].missao}</p></div>`).join('');

// ================= ESTADO =================
const V = { phase: 'lobby', alt: TUNING.startAlt, speed: 250, trim: 5.6, pitch: 3, throttle: 90, endT: 0, ft: 0, t: 0 };
let lastPhase = 'lobby', lastEv = 0;
const P = { x: 0, z: 0, yaw: 0, pitch: -0.05, seated: true, bob: 0, holding: false };
const keys = new Set();
let locked = false, dragLook = false;
const play2 = createPlay2({
  renderer, $, send: a => send(a), V, P, keys, audio,
  me: () => me(), myId: () => myId, snap: () => snap, isHost: () => isHost(), spectator: () => spectator, online: () => mode === 'online',
  locked: () => locked, dragging: () => dragLook, exitLock: () => exitLock(), toast: (t, k) => showToast(t, k),
});

function syncView(dt) {
  if (!snap) return;
  const S = snap.s, k = Math.min(1, dt * 8);
  for (const key of ['alt', 'speed', 'trim', 'pitch', 'throttle']) V[key] += (S[key] - V[key]) * (mode === 'local' ? 1 : k);
  for (const key of Object.keys(S)) if (!['alt', 'speed', 'trim', 'pitch', 'throttle'].includes(key)) V[key] = S[key];
  if (S.phase !== lastPhase) onPhase(lastPhase, S.phase);
  lastPhase = S.phase;
}
const me = () => snap && snap.players.find(p => p.id === myId);
const isHost = () => snap && snap.hostId === myId && myId != null;
function myTeams() {
  const p = me(); if (!p || spectator) return [];
  const st = [...p.stations]; if (V.cutout && !st.includes('roda')) st.push('roda');
  return st;
}
const canUse = team => myTeams().includes(team);

// ================= FASES =================
let endShown = false;
function onPhase(from, to) {
  $('lobby').classList.toggle('hidden', to !== 'lobby');
  $('hud').classList.toggle('hidden', to === 'lobby');
  document.body.classList.toggle('s2', S2.has(to));
  if (S2.has(to) || S2.has(from)) play2.onPhase(from, to);
  if (S2.has(to)) { $('intro').classList.add('hidden'); return; }
  $('intro').classList.toggle('hidden', to !== 'decolagem');
  $('end').classList.add('hidden'); endShown = false;
  const p = me();
  if (to === 'lobby' || to === 'decolagem') {
    const sp = seatPos(p ? p.seat : 0);
    Object.assign(P, { x: sp.x, z: sp.z, yaw: 0, pitch: -0.05, seated: true, holding: false });
    world.resetSplash();
  }
  if (to === 'decolagem') buildRoleCard();
  if (to === 'voo') { const a = spawnPos(p ? p.seat : 0); Object.assign(P, { x: a.x, z: a.z, seated: false }); audio.alert(); }
  if (to === 'queda') { release(); audio.crash(); }
  if (to === 'vitoria') { release(); audio.win(); }
  if (to === 'lobby') exitLock();
}
function buildRoleCard() {
  const p = me();
  if (!p || spectator) { $('roleCard').innerHTML = `<div class="big">TELÃO</div><div class="mis">Acompanhe o voo. Em instantes algo vai dar errado…</div>`; return; }
  const st = p.stations, main = STATIONS[st[0]];
  $('roleCard').innerHTML = `
    <div class="hint" style="font-weight:800;letter-spacing:1px">SUA EQUIPE</div>
    <div class="big" style="color:${main.cor}">${st.length >= 5 ? 'TODAS AS EQUIPES' : st.map(s => STATIONS[s].nome).join(' + ')}</div>
    <div class="mis">${st.length >= 5 ? 'Modo treino: você faz tudo sozinho.' : main.missao}</div>
    <div class="keys">Procure o <b style="color:${main.cor}">círculo da sua cor</b> no chão. Entre nele e use a tecla <kbd>E</kbd>.<br><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> andar · mouse olhar · <kbd>Shift</kbd> correr</div>
    <div class="hint" style="margin-top:14px" id="introT"></div>`;
}

// ================= ENTRADAS =================
canvas.addEventListener('click', () => { if (V.phase !== 'lobby' && !locked && !spectator) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch {} } });
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; });
function exitLock() { try { if (document.pointerLockElement) document.exitPointerLock(); } catch {} }
canvas.addEventListener('mousedown', e => { if (S2.has(V.phase) && play2.mousedown(e.button, locked)) return; if (!locked) dragLook = true; else if (e.button === 0) use(true); });
addEventListener('mouseup', e => { dragLook = false; if (e.button === 0) use(false); });
addEventListener('mousemove', e => {
  if (!(locked || dragLook) || spectator) return;
  if (S2.has(V.phase) && play2.mousemove(e.movementX, e.movementY)) return;
  P.yaw -= e.movementX * 0.0022; P.pitch = clamp(P.pitch - e.movementY * 0.0022, -1.3, 1.3);
});
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (S2.has(V.phase)) {
    if (k === 'enter' && V.phase === 'porta') { send({ type: 'skipIntro' }); return; }
    if (play2.keydown(e)) { if (k === ' ' || k.startsWith('arrow')) e.preventDefault(); return; }
    keys.add(k); if (k === ' ') e.preventDefault(); if (k === 'm') $('muteBtn').click();
    return;
  }
  if (mini1 && V.phase === 'voo') { mini1Key(e); e.preventDefault(); return; }
  keys.add(k);
  if (k === ' ') e.preventDefault();
  if (k === 'e' && !e.repeat) use(true, 'e');
  if (k === 'q' && !e.repeat && zoneAt(P) === 'roda') use(true, 'q');
  if (k === 'enter' && V.phase === 'decolagem') send({ type: 'skipIntro' });
  if (k === 'm') $('muteBtn').click();
});
addEventListener('keyup', e => { const k = e.key.toLowerCase(); keys.delete(k); if (k === 'e') use(false); });
addEventListener('blur', () => { keys.clear(); release(); });
$('muteBtn').onclick = () => { $('muteBtn').textContent = audio.toggle() ? '🔇' : '🔊'; };

// Uma tecla só: E. Toque (sensores, roda) ou segurar (manche, manetes, chaves).
const TAP = new Set(['diagL', 'diagR', 'roda']);   // os outros círculos são de segurar
function use(down, key = 'e') {
  if (V.phase !== 'voo' || spectator || mini1) return;
  if (!down) { release(); return; }
  const z = zoneAt(P);
  if (!z) return;
  if (!canUse(ZONES[z].team)) { audio.bad(); return; }
  if (z === 'roda') { if (V.cutout) { send({ type: 'press', key }); audio.crank(); flash = 0.15; } else audio.bad(); return; }
  if (key !== 'e') return;
  if (z === 'diagL' || z === 'diagR') {
    if (V.diagnosed || V.diagLock > 0) { audio.bad(); return; }
    return openMini1({ titulo: 'DIAGNÓSTICO DOS SENSORES', ask: 'Um dos sensores está mentindo. Olhe o TELÃO e digite o <b>valor (em graus)</b> do sensor ERRADO:', tipo: 'texto', numeric: true,
      submit: txt => { send({ type: 'diagnose', value: parseFloat(txt.replace(',', '.')) }); return true; } });
  }
  if (z === 'radio') {
    if (!V.diagnosed || V.radioDone) { audio.bad(); return; }
    return openMini1({ titulo: 'RÁDIO · TORRE DE CONTROLE', ask: 'Digite a mensagem de emergência:', show: 'MAYDAY MAYDAY MAYDAY', tipo: 'texto',
      submit: txt => { if (txt.toUpperCase().replace(/[^A-Z]/g, '') !== 'MAYDAYMAYDAYMAYDAY') return false; send({ type: 'radio', text: txt }); return true; } });
  }
  if (z === 'manete') {
    if (V.maneteDone) { audio.bad(); return; }
    const arrows = ['↑', '↓', '←', '→'];
    return openMini1({ titulo: 'MANETES · REDUZIR POTÊNCIA', ask: 'Aperte as setas do teclado nesta ordem:', tipo: 'setas', alvo: Array.from({ length: 8 }, () => arrows[Math.floor(Math.random() * 4)]).join(''),
      submit: () => { send({ type: 'manete' }); return true; } });
  }
  if (z === 'cut0' || z === 'cut1') {
    const i = +z.slice(-1);
    if (!V.diagnosed) { audio.bad(); return; }
    if (!V.unlocked[i]) return openMini1({ titulo: `CHAVE ${i + 1} · DESTRAVAR`, ask: `Digite o código da CHAVE ${i + 1}.<br>Ele aparece no painel da <b>CHAVE ${2 - i}</b>: peça para um colega ler!`, tipo: 'texto', numeric: true,
      submit: txt => { send({ type: 'unlock', code: txt.trim() }); return true; } });
  }
  const mp = me();
  if (z === 'manche' && mp && mp.tired) { audio.bad(); return; }
  P.holding = true; send({ type: 'hold', on: true });
}
// mini-tarefas da Etapa 1 (digitar / sequência de setas)
let mini1 = null;
function openMini1(cfg) { mini1 = { ...cfg, typed: '', step: 0, err: 0, zone: zoneAt(P) }; release(); drawMini1(); }
function closeMini1() { mini1 = null; $('mini').classList.add('hidden'); }
function drawMini1() {
  const el = $('mini'); if (!mini1) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden'); el.classList.toggle('err', mini1.err > 0);
  if (mini1.tipo === 'setas') {
    const arr = [...mini1.alvo].map((a, i) => `<span class="${i < mini1.step ? 'ok' : i === mini1.step ? 'now' : ''}">${a}</span>`).join('');
    setH(el, `<h5>${mini1.titulo}</h5><div class="ask">${mini1.ask}</div><div class="arrows">${arr}</div><div class="hint">Errou? Volta do começo · Q sai</div>`);
  } else {
    setH(el, `<h5>${mini1.titulo}</h5><div class="ask">${mini1.ask}</div>${mini1.show ? `<div class="code">${mini1.show}</div>` : ''}<div class="typed">${mini1.typed || '&nbsp;'}<i>|</i></div><div class="hint">Enter confirma · Backspace apaga · Esc sai</div>`);
  }
}
function mini1Key(e) {
  const k = e.key;
  if (k === 'Escape' || (mini1.tipo === 'setas' && (k === 'q' || k === 'Q'))) { closeMini1(); return; }
  if (mini1.tipo === 'setas') {
    const map = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
    const a = map[k]; if (!a) return; e.preventDefault();
    if ([...mini1.alvo][mini1.step] === a) { mini1.step++; audio.crank(); if (mini1.step >= [...mini1.alvo].length) { mini1.submit(); audio.good(); closeMini1(); return; } }
    else { mini1.step = 0; mini1.err = 0.4; audio.bad(); }
    drawMini1(); return;
  }
  if (k === 'Backspace') mini1.typed = mini1.typed.slice(0, -1);
  else if (k === 'Enter') { if (mini1.typed && mini1.submit(mini1.typed)) { audio.good(); closeMini1(); return; } mini1.typed = ''; mini1.err = 0.4; audio.bad(); }
  else if (k.length === 1 && (mini1.numeric ? /[0-9.,]/.test(k) : /[\p{L}\p{N} ]/u.test(k))) mini1.typed = (mini1.typed + (mini1.numeric ? k : k.toUpperCase())).slice(0, 24);
  drawMini1();
}
function release() { if (P.holding) { P.holding = false; send({ type: 'hold', on: false }); } }
let flash = 0;

// ================= MOVIMENTO =================
let sendT = 0;
function movePlayer(dt) {
  if (mini1 && (V.phase !== 'voo' || zoneAt(P) !== mini1.zone)) closeMini1();
  if (mini1 && mini1.err > 0) { mini1.err -= dt; if (mini1.err <= 0) drawMini1(); }
  if (V.phase === 'voo' && !P.seated && !spectator && !mini1) {
    let f = 0, s = 0;
    if (keys.has('w') || keys.has('arrowup')) f += 1;
    if (keys.has('s') || keys.has('arrowdown')) f -= 1;
    if (keys.has('d') || keys.has('arrowright')) s += 1;
    if (keys.has('a') || keys.has('arrowleft')) s -= 1;
    const sp = (keys.has('shift') ? 6 : 3.8) * (f || s ? 1 / Math.hypot(f, s) : 0);
    const fx = Math.cos(P.yaw), fz = -Math.sin(P.yaw), rx = Math.sin(P.yaw), rz = Math.cos(P.yaw);
    P.x += (fx * f + rx * s) * sp * dt; P.z += (fz * f + rz * s) * sp * dt;
    collide(P);
    if (f || s) P.bob += dt * 9;
    if (P.holding && !zoneAt(P)) release();
  }
  sendT -= dt;
  if (sendT <= 0 && myId && !spectator) {
    sendT = mode === 'online' ? 0.08 : 0;
    send({ type: 'move', x: P.x, z: P.z, yaw: P.yaw, pitch: P.pitch, seated: P.seated });
  }
}
const qPart = new THREE.Quaternion(), qLook = new THREE.Quaternion(), eLook = new THREE.Euler(0, 0, 0, 'YXZ'), qI = new THREE.Quaternion();
function placeFP(W, H) {
  fpCam.aspect = W / H; fpCam.updateProjectionMatrix();
  cabin.root.updateMatrixWorld();
  if (spectator) {
    fpCam.position.copy(cabin.root.localToWorld(new THREE.Vector3(-15, 4.6, 0)));
    fpCam.lookAt(cabin.root.localToWorld(new THREE.Vector3(10, 0.8, 0)));
    return;
  }
  const eyeH = P.seated ? 1.12 : 1.65 + Math.sin(P.bob) * 0.03;
  fpCam.position.copy(cabin.root.localToWorld(new THREE.Vector3(P.x, eyeH, P.z)));
  eLook.set(P.pitch, P.yaw - Math.PI / 2, 0); qLook.setFromEuler(eLook);
  qPart.copy(qI).slerp(cabin.root.quaternion, 0.45);
  fpCam.quaternion.copy(qPart).multiply(qLook);
}

// ================= HUD =================
// passo atual da turma (um objetivo de cada vez, bem claro)
function stepInfo() {
  const S = V;
  if (!S.diagnosed) return [0, 'SENSORES: descubram qual sensor está errado', 'sensores'];
  if (!S.cutout) return [1, S.unlocked && S.unlocked[0] && S.unlocked[1] ? 'CHAVES DE CORTE: segurem as 2 chaves AO MESMO TEMPO' : 'CHAVES DE CORTE: troquem os códigos e destravem as 2 chaves', 'corte'];
  if (!S.maneteDone) return [2, 'MANETES: acertem a sequência para reduzir a potência', 'manete'];
  if (!S.radioDone) return [3, 'SENSORES: mandem o MAYDAY pelo RÁDIO', 'sensores'];
  return [4, 'TODOS NA RODA MANUAL: alternem Q e E sem parar!', 'roda'];
}
function updateHUD(dt) {
  // altitude e nariz
  setT('altV', `${fmt(Math.max(0, V.alt))} pés`);
  $('altV').style.color = V.alt < 1500 ? '#FF4D4D' : V.alt < 3000 ? '#FFD23F' : '#fff';
  const vs = V.vs || 0;
  setT('vsV', Math.abs(vs) < 150 ? '— nivelado' : vs > 0 ? '▲ subindo' : vs < -2000 ? '▼▼ CAINDO RÁPIDO' : '▼ caindo');
  $('vsV').style.color = vs < -1500 ? '#FF4D4D' : vs < -150 ? '#FFD23F' : '#3DDC84';
  $('trimMk').style.left = `${clamp(V.trim / 10, 0, 1) * 100}%`;
  const eta = vs < -100 ? Math.max(0, V.alt / (-vs / 60)) : null;
  setT('etaV', V.phase === 'voo' && eta != null ? `🌊 mar em ~${Math.ceil(eta)} s` : '');
  $('etaV').style.color = eta != null && eta < 30 ? '#FF4D4D' : '#FFD23F';

  // objetivo
  const won = V.phase === 'vitoria';
  const [idx, txt, team] = stepInfo();
  setH($('dots'), [0, 1, 2, 3, 4].map(i => `<span class="${won || i < idx ? 'done' : i === idx ? 'now' : ''}"></span>`).join(''));
  let sub = '', subC = '#A9B5D1';
  if (V.phase === 'voo') {
    if (V.alt < 1500) { sub = '⚠ ALTITUDE MUITO BAIXA!'; subC = '#FF4D4D'; }
    else if (V.mcasOn) { sub = `▼ MCAS empurrando o nariz! COMPENSADOR: segurem E no MANCHE${V.holders ? ` (${V.holders} segurando)` : ''}`; subC = '#FF4D4D'; }
    else if (!V.cutout) { sub = `MCAS em pausa · volta em ${Math.ceil(V.mcasTimer)}s`; subC = '#FFD23F'; }
    else if (!V.maneteDone) { sub = 'A roda está PESADA: falta reduzir a potência!'; subC = '#FF8A2B'; }
    else if (V.greenTime > 0) { sub = `Estabilizando… ${V.greenTime.toFixed(1)} de ${TUNING.winHold}s`; subC = '#3DDC84'; }
  }
  setT('goalT', won ? 'MISSÃO CUMPRIDA!' : V.phase === 'queda' ? 'O AVIÃO ESTÁ CAINDO!' : V.phase === 'decolagem' ? 'Decolagem… tudo tranquilo' : txt);
  $('goalT').style.color = won ? '#3DDC84' : team ? STATIONS[team].cor : '#fff';
  setT('goalS', sub); $('goalS').style.color = subC;

  // minha equipe
  const mi = $('mission'), p = me();
  if (!p || spectator || V.phase !== 'voo') mi.classList.add('hidden');
  else {
    mi.classList.remove('hidden');
    const teams = myTeams();
    // estação mais urgente da minha equipe
    let target = null;
    const cnt = V.counts || {};
    const myCut = (cnt.cut0 || 0) <= (cnt.cut1 || 0) ? 'cut0' : 'cut1';
    const order = [['sensores', !V.diagnosed, 'diagL'], ['sensores', V.diagnosed && !V.radioDone, 'radio'], ['compensador', !V.cutout, 'manche'], ['corte', V.diagnosed && !V.cutout, myCut], ['manete', !V.maneteDone, 'manete'], ['roda', V.cutout, 'roda'], ['corte', !V.diagnosed, myCut]];
    for (const [tm, need, z] of order) if (teams.includes(tm) && need) { target = [tm, z]; break; }
    const tm = target ? target[0] : teams[0], c = STATIONS[tm].cor;
    let go = '';
    if (target) {
      const Z = ZONES[target[1]];
      const dx = Z.x - P.x, dz = Z.z - P.z, d = Math.hypot(dx, dz), inside = d <= Z.r;
      const ang = Math.atan2(-dz, dx) - P.yaw;
      go = `<div class="go"><div class="arrow" style="--c:${c};transform:rotate(${inside ? 0 : -ang}rad)">${inside ? '✓' : '▲'}</div><div><b>${inside ? 'Você está no lugar certo!' : Z.nome}</b><div class="hint">${inside ? 'use a tecla E' : `${d.toFixed(0)} m · siga a seta`}</div></div></div>`;
    } else go = `<div class="go"><div class="arrow" style="--c:#3DDC84">✓</div><div><b>Sua parte está feita!</b><div class="hint">ajude a turma e torça</div></div></div>`;
    const waitCut = tm === 'corte' && !V.diagnosed ? '<div class="hint" style="margin-top:6px">As chaves só liberam depois que os SENSORES acertarem.</div>' : '';
    setH(mi, `<span class="badge" style="background:${c}">${teams.length >= 5 ? 'TREINO · TODAS' : STATIONS[tm].nome}</span><div class="act">${STATIONS[tm].acao}</div>${waitCut}${go}`);
  }

  // caixa da zona (no centro, embaixo)
  const zb = $('zoneBox'), z = V.phase === 'voo' && !spectator && !mini1 ? zoneAt(P) : null;
  if (!z) zb.classList.add('hidden');
  else {
    zb.classList.remove('hidden');
    const Z = ZONES[z], col = STATIONS[Z.team].cor, ok = canUse(Z.team);
    zb.style.setProperty('--c', col); zb.classList.toggle('no', !ok);
    let t = '', s = '', bar = null;
    if (!ok) { t = Z.nome; s = `Esta é a estação da equipe ${STATIONS[Z.team].nome}`; }
    else if (z === 'diagL' || z === 'diagR') {
      const val = z === 'diagL' ? V.aoaL : V.aoaR;
      if (V.diagnosed) { t = 'Diagnóstico feito ✓'; s = 'O sensor ESQUERDO estava com defeito'; }
      else if (V.diagLock > 0) { t = 'Errado! Espere…'; s = 'olhem o telão de novo: o normal é entre 2° e 8°'; }
      else { t = '[E] Fazer o diagnóstico'; s = 'você vai digitar o valor do sensor que está mentindo'; }
    } else if (z === 'manche') {
      if (V.cutout) { t = 'MCAS desligado ✓'; s = 'vá para a RODA MANUAL'; }
      else { const mp = me(); const st = mp ? mp.stamina : 100;
        if (mp && mp.tired) { t = 'CANSADO! Solte e deixe um colega'; s = 'sua força volta em alguns segundos'; }
        else { t = P.holding ? 'SEGURANDO! Não solte…' : '[Segure E] Puxar o nariz para cima'; s = `sua força: ${st}% · ${V.holders || 0} segurando · revezem!`; }
        bar = st / 100; }
    } else if (z === 'manete') {
      if (V.maneteDone) { t = 'Potência reduzida ✓'; s = 'agora ajude na RODA MANUAL'; bar = 1; }
      else { t = '[E] Reduzir a potência'; s = 'você vai acertar uma sequência de 8 setas'; }
    } else if (z === 'cut0' || z === 'cut1') {
      const i = +z.slice(-1), other = i ? 'CHAVE 1' : 'CHAVE 2';
      if (!V.diagnosed) { t = `${Z.nome} travada 🔒`; s = 'esperem os SENSORES acertarem o diagnóstico'; }
      else if (V.cutout) { t = 'Chaves desligadas ✓'; s = 'vá para a RODA MANUAL'; bar = 1; }
      else if (!V.unlocked[i]) { t = `[E] Destravar a ${Z.nome}`; s = `📟 Neste painel: código da ${other} = <b style="color:#FF5FA2;font-size:20px">${V.cutCodes[1 - i]}</b> · avise o colega!`; }
      else if (!V.unlocked[1 - i]) { t = `${Z.nome} destravada ✓`; s = `📟 Código da ${other} = <b style="color:#FF5FA2;font-size:20px">${V.cutCodes[1 - i]}</b> · falta destravar a ${other}`; }
      else if (!P.holding) { t = `[Segure E] ${Z.nome}`; s = `alguém precisa segurar a ${other} ao mesmo tempo`; bar = (V.cutProg[0] || 0) / TUNING.cutTime; }
      else if (!V.bothHeld) { t = `Esperando a ${other}…`; s = `chamem alguém para segurar a ${other} junto!`; bar = (V.cutProg[0] || 0) / TUNING.cutTime; }
      else { t = 'As duas juntas! Não soltem…'; s = 'desligando o MCAS'; bar = (V.cutProg[0] || 0) / TUNING.cutTime; }
    } else if (z === 'radio') {
      if (!V.diagnosed) { t = 'Rádio 🔒'; s = 'primeiro descubram o sensor com defeito'; }
      else if (V.radioDone) { t = 'MAYDAY enviado ✓'; s = 'a torre foi avisada'; bar = 1; }
      else { t = '[E] Chamar a torre de controle'; s = 'você vai digitar a mensagem MAYDAY'; }
    } else if (z === 'roda') {
      if (!V.cutout) { t = 'Roda presa 🔒'; s = 'só gira depois que as 2 CHAVES DE CORTE forem desligadas'; }
      else { t = 'Alternem [Q] e [E] bem rápido!'; s = V.maneteDone ? 'a roda está leve: girem!' : 'PESADA: falta reduzir a potência (MANETES)'; bar = clamp((V.trim - 2) / (TUNING.greenMin - 2), 0, 1); }
    }
    setH(zb, `<b>${t}</b><span>${s}</span>${bar != null ? `<div class="bar"><div style="width:${Math.round(bar * 100)}%"></div></div>` : ''}`);
    zb.style.transform = `translateX(-50%) scale(${flash > 0 ? 1.04 : 1})`;
  }
  flash = Math.max(0, flash - dt);
  $('cross').classList.toggle('hidden', V.phase !== 'voo' || spectator);
  $('lockMsg').classList.toggle('hidden', locked || spectator || V.phase !== 'voo' || dragLook || V.ft > 20 || !!mini1);
}

let toastTimer = null;
function showToast(text, kind = 'info') {
  const t = $('toast'); t.className = kind; t.textContent = text;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 3500);
}
function pumpEvents() {
  if (!snap) return;
  for (const ev of snap.events) {
    if (ev.id <= lastEv) continue;
    lastEv = ev.id;
    if (V.phase === 'lobby' || ev.kind === 'info' && V.phase !== 'decolagem' && !S2.has(V.phase)) continue;
    showToast(ev.text, ev.kind);
    if (ev.kind === 'bom') audio.good(); else if (ev.kind === 'ruim') audio.bad(); else if (ev.kind === 'alerta') audio.alert();
  }
}

// ================= LOBBY / FIM =================
const escapeHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function updateLobby() {
  if (!snap || V.phase !== 'lobby') return;
  const hs = snap.players;
  setH($('plist'), hs.map(p => `<span class="pl ${p.id === myId ? 'me' : ''} ${p.ready ? 'ok' : ''}">${escapeHtml(p.name)}${p.id === snap.hostId ? ' ★' : ''}</span>`).join(''));
  $('hostRow').classList.toggle('hidden', !isHost());
  const mp = me(), nr = hs.filter(p => p.ready).length;
  $('readyBtn').classList.toggle('hidden', spectator || !mp);
  $('readyBtn').classList.toggle('on', !!(mp && mp.ready));
  setT('readyBtn', mp && mp.ready ? '✗ Cancelar pronto' : '✓ Estou pronto!');
  const cd = snap.s.countdown;
  setT('readyMsg', cd != null ? `Todos prontos! Decolando em ${Math.ceil(cd)}…` : `${nr} de ${hs.length} prontos · o voo começa quando TODOS apertarem "Estou pronto"`);
  $('readyMsg').style.color = cd != null ? '#3DDC84' : '#A9B5D1';
  setT('waitMsg', isHost() ? `Você é o comandante ★ da sala.` : spectator ? `Telão conectado · ${hs.length} jogador(es)` : `${hs.length} jogador(es) na sala.`);
}
const CASE = `<div class="case"><h5>O CASO REAL</h5>Em outubro de 2018 (Lion Air 610) e março de 2019 (Ethiopian 302), dois Boeing 737 MAX caíram poucos minutos após a decolagem. Um <b>único sensor de ângulo</b> com defeito fez o sistema automático MCAS empurrar o nariz para baixo várias vezes. <b>346 pessoas morreram</b>.<br><br><b>Perigo:</b> um sistema que dependia de um só sensor. <b>Risco:</b> foi subestimado, e os pilotos nem tinham treinamento sobre o MCAS. <b>Tratamento correto:</b> reconhecer o problema, desligar o MCAS e reduzir a velocidade.</div>`;
function updateEnd() {
  if (endShown || !(V.phase === 'vitoria' || V.phase === 'queda')) return;
  if (V.phase === 'vitoria' && V.endT < 2.5) return;
  if (V.phase === 'queda') return;   // a queda leva direto para a Etapa 2
  endShown = true; exitLock();
  const stats = `<div class="stats"><div class="stat"><b>${Math.floor(V.ft / 60)}:${String(Math.floor(V.ft % 60)).padStart(2, '0')}</b><span>TEMPO DE CRISE</span></div>
    <div class="stat"><b>${fmt(Math.max(0, V.minAlt))}</b><span>ALTITUDE MÍNIMA (PÉS)</span></div>
    <div class="stat"><b>${V.mcasCycle}</b><span>VEZES QUE O MCAS ATIVOU</span></div><div class="stat"><b>${V.cranks}</b><span>GIROS NA RODA</span></div></div>`;
  const again = isHost() ? `<div class="row"><button class="btn green" id="againBtn">↻ Jogar de novo</button><button class="btn sec" id="s2Btn">Jogar a Etapa 2 mesmo assim →</button></div>` : `<div class="status">Aguarde o comandante ★ reiniciar.</div>`;
  if (V.phase === 'vitoria') {
    $('endCard').innerHTML = `<div class="title" style="color:#3DDC84">MISSÃO CUMPRIDA!</div><div class="lead">O MCAS foi desligado, a roda trouxe o nariz de volta e o voo HZ 737 segue em segurança. Vocês trataram o risco a tempo.</div>${stats}${CASE}${again}`;
  } else {
    const r = V.reason || {};
    $('endCard').innerHTML = `<div class="title" style="color:#FF8A2B">O AVIÃO CAIU NO MAR</div><div class="reason"><b>${r.titulo || ''}</b>${r.caso || ''}</div>
      <div class="door">🚪 A porta se abriu! Na <b>Etapa 2</b> vocês vão nadar até o submarino, desviando do megalodonte e da baleia gigante… <span class="hint">(em construção)</span></div>${stats}${CASE}${again}`;
  }
  $('end').classList.remove('hidden');
  const b = $('againBtn'); if (b) b.onclick = () => send({ type: 'restart' });
  const b2 = $('s2Btn'); if (b2) b2.onclick = () => send({ type: 'stage2' });
}

// ================= CÂMERA EXTERNA =================
const tmp = new THREE.Vector3();
function placeExtCam(t, dt) {
  const pg = world.plane.group.position;
  if (V.phase === 'lobby') { const a = t * 0.08; extCam.position.set(Math.cos(a) * 58, 9 + Math.sin(t * 0.2) * 3, Math.sin(a) * 58); }
  else if (V.phase === 'queda') { tmp.set(48, 10, 62); extCam.position.lerp(tmp, Math.min(1, dt * 2)); }
  else { const u = clamp(V.t / 9, 0, 1), a = -2.3 + u * 1.9; extCam.position.set(Math.cos(a) * (60 - u * 12), 6 + u * 6, Math.sin(a) * (60 - u * 12)); }
  extCam.lookAt(pg.x + 3, pg.y - (V.phase === 'queda' ? 2 : 0), pg.z);
}

// ================= LOOP =================
const clock = new THREE.Clock();
let T = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta()); T += dt;
  if (mode === 'local' && room) { room.step(dt); snap = room.snapshot(); }
  syncView(dt);
  pumpEvents();
  if (S2.has(V.phase)) {
    updateLobby();
    const W = canvas.clientWidth, H = canvas.clientHeight;
    renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H);
    play2.frame(dt, T, W, H);
    audio.update({ ...V, throttle: 0, speed: 0, shaker: false, mcasOn: false }, dt);
    return;
  }
  movePlayer(dt);

  const players = snap ? snap.players : [];
  world.update(T, dt, { ...V, shake: V.phase === 'voo' && (V.mcasOn || V.shaker) });
  cabin.update(T, dt, V, players, spectator ? null : myId, myTeams(), V.phase === 'voo' ? zoneAt(P) : null);
  audio.update(V, dt);

  if (V.phase !== 'lobby') updateHUD(dt);
  if (V.phase === 'decolagem') setT('introT', `O problema começa em ${Math.max(0, Math.ceil(9 - V.t))}s${isHost() ? ' · Enter para pular' : ''}`);
  updateLobby(); updateEnd();

  const W = canvas.clientWidth, H = canvas.clientHeight;
  renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H);
  const firstPerson = (V.phase === 'decolagem' && V.t > 3.5) || V.phase === 'voo' || V.phase === 'vitoria' || (V.phase === 'queda' && V.endT < 0.9);
  if (firstPerson) { placeFP(W, H); renderer.toneMappingExposure = 1.0; renderer.render(cabin.scene, fpCam); }
  else { extCam.aspect = W / H; extCam.updateProjectionMatrix(); placeExtCam(T, dt); renderer.toneMappingExposure = 0.55; renderer.render(world.scene, extCam); }
  if (!$('hud').classList.contains('hidden') && firstPerson) {
    const r = $('pip').getBoundingClientRect();
    const x = r.left, y = H - r.bottom, w = r.width, h = r.height;
    renderer.setScissorTest(true); renderer.setScissor(x, y, w, h); renderer.setViewport(x, y, w, h);
    pipCam.aspect = w / h; pipCam.updateProjectionMatrix();
    const pg = world.plane.group.position;
    pipCam.position.set(pg.x + 5, pg.y + 3, 72); pipCam.lookAt(pg.x + 1, pg.y, 0);
    renderer.toneMappingExposure = 0.55; renderer.render(world.scene, pipCam);
    renderer.setScissorTest(false);
  }
  $('pip').style.visibility = firstPerson ? 'visible' : 'hidden';
}
onPhase('x', 'lobby');
frame();

window.__game = { get V() { return V; }, get snap() { return snap; }, P, send };
