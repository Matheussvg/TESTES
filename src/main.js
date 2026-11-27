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
let mode = null, myId = null, snap = null, room = null, sock = null, spectator = false, admin = false;
const send = a => { if (mode === 'online' && sock) sock.emit('act', a); else if (mode === 'local' && room) room.act(myId, a); };

try { $('nameIn').value = localStorage.getItem('hz-nome') || ''; $('salaIn').value = localStorage.getItem('hz-sala') || ''; } catch {}
const canOnline = /^https?:/.test(location.protocol) && !/claudeusercontent|claude\.ai/.test(location.hostname);
if (canOnline) {
  try {
    sock = io({ reconnectionAttempts: 4, timeout: 4000, transports: ['websocket', 'polling'] });
    sock.on('connect', () => { $('netStatus').textContent = 'Servidor conectado ✓ — todos na mesma sala jogam juntos'; $('netStatus').className = 'status ok'; $('joinBtn').disabled = false; $('telaoBtn').disabled = false; $('adminBtn').disabled = false; });
    sock.on('connect_error', () => { $('netStatus').textContent = 'Sem servidor encontrado: use "Treinar sozinho" ou rode o servidor (npm start).'; $('netStatus').className = 'status'; });
    sock.on('welcome', w => { myId = w.id; if (!w.admin) $('roomInfo').textContent = `Sala "${w.sala}" · aguardando a turma`; });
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
$('adminBtn').onclick = () => {
  if (!sock) return; audio.init(); mode = 'online'; spectator = true; admin = true;
  const sala = $('salaIn').value.trim() || 'turma'; try { localStorage.setItem('hz-sala', sala); } catch {}
  sock.emit('join', { admin: true, sala }); showWait();
  $('roomInfo').textContent = `ADMIN da sala "${sala}" · você observa e controla a partida`;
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
  me: () => me(), myId: () => myId, admin: () => admin, adminView: () => adminView(), viewerId: () => (admin ? (adminView().follow || {}).id : myId), snap: () => snap, isHost: () => isHost(), spectator: () => spectator, online: () => mode === 'online',
  locked: () => locked, dragging: () => dragLook, exitLock: () => exitLock(), toast: (t, k) => showToast(t, k), task: o => renderTask(o),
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
const isHost = () => admin || (snap && snap.hostId === myId && myId != null);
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
  if (to === 'decolagem' && admin) $('intro').classList.add('hidden');
  document.body.classList.toggle('adm', admin);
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
  if (admin && dragLook) { ADM.free.yaw -= e.movementX * 0.003; ADM.free.pitch = clamp(ADM.free.pitch - e.movementY * 0.003, -1.4, 1.4); return; }
  if (!(locked || dragLook) || spectator) return;
  if (S2.has(V.phase) && play2.mousemove(e.movementX, e.movementY)) return;
  P.yaw -= e.movementX * 0.0022; P.pitch = clamp(P.pitch - e.movementY * 0.0022, -1.3, 1.3);
});
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (admin && V.phase !== 'lobby') { keys.add(k); if (k === ' ') e.preventDefault(); admKey(e); return; }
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
  if (k === 'v' && !e.repeat) $('pip').classList.toggle('off');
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
  if (z === 'chaves') {
    const pr = pairInfo();
    if (!pr || !V.diagnosed) { audio.bad(); return; }
    if (!V.unlocked[pr.i]) return openMini1({ titulo: `CHAVE ${pr.i + 1} · DESTRAVAR`, numeric: true, tipo: 'texto',
      ask: pr.solo ? `Treino: digite o código <b>${V.cutCodes[pr.i]}</b>` : `Digite o código da sua chave.<br><b>${pr.mate}</b> está vendo o seu código: peça para ele(a) ler em voz alta!`,
      submit: txt => { send({ type: 'unlock', code: txt.trim() }); return true; } });
  }
  const mp = me();
  if (z === 'manche' && mp && mp.tired) { audio.bad(); return; }
  P.holding = true; send({ type: 'hold', on: true });
}
// dupla das chaves: quem é você nela e quem é o parceiro
function pairInfo() {
  const pair = V.cutPair || [];
  const i = pair.indexOf(myId);
  if (i < 0) return null;
  const solo = pair[0] === pair[1];
  const j = solo ? i : 1 - i;
  const mp = snap && snap.players.find(p => p.id === pair[j]);
  const idx = solo ? (V.unlocked && V.unlocked[0] ? 1 : 0) : i;
  return { i: idx, j: solo ? idx : j, solo, mate: solo ? 'você' : (mp ? mp.name : '…'), mateP: mp, mateIn: !!(V.pairIn && V.pairIn[j]), mateCode: V.cutCodes ? V.cutCodes[solo ? idx : j] : '----' };
}
// cartão de tarefa único (embaixo, no centro)
function renderTask(o) {
  const el = $('mission');
  if (!o) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  el.style.setProperty('--c', o.color || '#FF8A2B');
  const ico = o.arrow != null ? `<div class="ico" style="transform:rotate(${o.arrow}rad)">▲</div>` : `<div class="ico ${o.dim ? 'dim' : ''}">${o.icon || '✓'}</div>`;
  const bar = o.bar != null ? `<div class="bar"><i style="width:${Math.round(clamp(o.bar, 0, 1) * 100)}%"></i></div>` : '';
  const key = o.key ? `<div class="key ${o.hold ? 'hold' : ''}">${o.key}</div>` : '';
  setH(el, `${ico}<div class="txt"><div class="tag">${o.tag || ''}</div><div class="ttl">${o.title || ''}</div>${o.sub ? `<div class="sub">${o.sub}</div>` : ''}${o.extra || ''}${bar}</div>${key}`);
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
  if (!S.cutout) { const nm = (S.cutPair || []).map(id => { const p = snap && snap.players.find(q => q.id === id); return p ? p.name : '?'; }); const dupla = nm[0] === nm[1] ? nm[0] : nm.join(' + '); return [1, `CHAVES: a dupla ${dupla} desliga o MCAS juntos`, 'corte']; }
  if (!S.maneteDone) return [2, 'MANETES: acertem a sequência para reduzir a potência', 'manete'];
  if (!S.radioDone) return [3, 'SENSORES: mandem o MAYDAY pelo RÁDIO', 'sensores'];
  return [4, 'TODOS NA RODA MANUAL: alternem Q e E sem parar!', 'roda'];
}
function taskCard(p) {
  const teams = myTeams();
  const pr = pairInfo();
  const z = zoneAt(P);
  // estação mais urgente da minha equipe
  const order = [['sensores', !V.diagnosed, 'diagL'], ['sensores', V.diagnosed && !V.radioDone, 'radio'], ['corte', !V.cutout && !!pr, 'chaves'], ['compensador', !V.cutout, 'manche'], ['manete', !V.maneteDone, 'manete'], ['roda', V.cutout, 'roda']];
  let target = null;
  for (const [tm, need, zz] of order) if (teams.includes(tm) && need) { target = [tm, zz]; break; }
  const team = target ? target[0] : (z ? ZONES[z].team : teams[0]);
  const color = STATIONS[team].cor;
  const tag = teams.length >= 5 ? 'TREINO · TODAS AS EQUIPES' : `SUA EQUIPE · ${STATIONS[teams[0]].nome}`;
  const mateLine = pr && !pr.solo && !V.cutout ? `<div class="mate"><i class="${pr.mateIn ? 'on' : ''}"></i>Dupla: <b>${escapeHtml(pr.mate)}</b> ${pr.mateIn ? 'está no painel ✓' : (pr.mateP ? `· a ${Math.round(Math.hypot(pr.mateP.pos.x - P.x, pr.mateP.pos.z - P.z))} m` : '')}</div>` : '';
  // ---- dentro de um círculo: o que fazer aqui ----
  if (z) {
    const Z = ZONES[z], ok = canUse(Z.team), c = STATIONS[Z.team].cor;
    const o = { color: c, tag: Z.nome, icon: { diagL: '📟', diagR: '📟', radio: '📻', manche: '🕹', manete: '⚡', chaves: '🔑', roda: '⚙' }[z] };
    if (!ok) return { ...o, icon: '✕', dim: true, title: 'Esta não é a sua estação', sub: `Aqui é da equipe ${STATIONS[Z.team].nome}. Siga para a sua.` };
    if (z === 'diagL' || z === 'diagR') {
      if (V.diagnosed) return { ...o, title: 'Diagnóstico feito ✓', sub: 'O sensor ESQUERDO estava com defeito' };
      if (V.diagLock > 0) return { ...o, icon: '!', title: 'Errado! Espere um instante…', sub: 'Olhe o telão de novo: o normal é entre 2° e 8°' };
      return { ...o, key: 'E', title: 'Fazer o diagnóstico', sub: 'Digite o valor do sensor que está mentindo' };
    }
    if (z === 'radio') {
      if (!V.diagnosed) return { ...o, icon: '🔒', dim: true, title: 'Rádio travado', sub: 'Primeiro descubram o sensor com defeito' };
      if (V.radioDone) return { ...o, title: 'MAYDAY enviado ✓', sub: 'A torre foi avisada' };
      return { ...o, key: 'E', title: 'Chamar a torre de controle', sub: 'Digite a mensagem MAYDAY' };
    }
    if (z === 'manche') {
      if (V.cutout) return { ...o, title: 'MCAS desligado ✓', sub: 'Vá para a RODA MANUAL, no fundo' };
      const st = p.stamina ?? 100;
      if (p.tired) return { ...o, icon: '…', title: 'Cansado! Solte e deixe um colega', sub: 'Sua força volta em alguns segundos', bar: st / 100 };
      return { ...o, key: 'E', hold: P.holding, title: P.holding ? 'Segurando! Não solte…' : 'Segure E para puxar o nariz', sub: `Sua força ${st}% · ${V.holders || 0} segurando agora · revezem!`, bar: st / 100 };
    }
    if (z === 'manete') {
      if (V.maneteDone) return { ...o, title: 'Potência reduzida ✓', sub: 'Agora ajude na RODA MANUAL' };
      return { ...o, key: 'E', title: 'Reduzir a potência', sub: 'Acerte uma sequência de 8 setas' };
    }
    if (z === 'chaves') {
      if (V.cutout) return { ...o, title: 'MCAS desligado ✓', sub: 'Todos para a RODA MANUAL!' };
      if (!pr) return { ...o, icon: '✕', dim: true, title: 'Tarefa de outra dupla', sub: 'Siga para a sua estação' };
      if (!V.diagnosed) return { ...o, icon: '🔒', dim: true, title: 'Chaves travadas', sub: 'Esperem os SENSORES acertarem o diagnóstico', extra: mateLine };
      if (!V.unlocked[pr.i]) return { ...o, key: 'E', title: `Destravar a CHAVE ${pr.i + 1}`, sub: pr.solo ? `Treino: o código é <span class="code">${V.cutCodes[pr.i]}</span>` : `${escapeHtml(pr.mate)} vai ler o seu código. Diga a ele(a) o código dele(a): <span class="code">${pr.mateCode}</span>`, extra: mateLine };
      if (!V.unlocked[pr.j]) return { ...o, icon: '…', title: `CHAVE ${pr.i + 1} destravada ✓`, sub: `Diga para ${escapeHtml(pr.mate)} o código dele(a): <span class="code">${pr.mateCode}</span>`, extra: mateLine };
      const mateHold = pr.solo || (pr.mateP && pr.mateP.holding && pr.mateIn);
      return { ...o, key: 'E', hold: P.holding, title: P.holding ? (mateHold ? 'Os dois juntos! Não soltem…' : `Segurando… esperando ${escapeHtml(pr.mate)}`) : `Segure E junto com ${escapeHtml(pr.mate)}`,
        sub: pr.solo ? 'Treino: segure por 3 segundos' : (mateHold ? `${escapeHtml(pr.mate)} está segurando ✓` : `${escapeHtml(pr.mate)} ainda não está segurando`), bar: (V.cutProg[0] || 0) / TUNING.cutTime, extra: mateLine };
    }
    if (z === 'roda') {
      if (!V.cutout) return { ...o, icon: '🔒', dim: true, title: 'Roda presa', sub: 'Só gira depois que a dupla das CHAVES desligar o MCAS' };
      return { ...o, key: 'Q E', hold: true, title: 'Alterne Q e E bem rápido!', sub: V.maneteDone ? 'A roda está leve: girem!' : 'PESADA: falta reduzir a potência (MANETES)', bar: clamp((V.trim - 2) / (TUNING.greenMin - 2), 0, 1) };
    }
  }
  // ---- fora: para onde ir ----
  if (!target) return { color: '#3DDC84', tag, title: 'Sua parte está feita! ✓', sub: 'Ajude a turma: a RODA MANUAL precisa de todo mundo' };
  const Z = ZONES[target[1]];
  const dx = Z.x - P.x, dz = Z.z - P.z, d = Math.hypot(dx, dz);
  let sub = STATIONS[target[0]].acao;
  if (target[0] === 'corte') sub = !V.diagnosed ? `Vá ao painel e espere com a sua dupla. As chaves destravam depois do diagnóstico.` : `Encontre ${escapeHtml(pr.mate)} no painel: cada um digita o código que o outro lê.`;
  return { color, tag, arrow: -(Math.atan2(-dz, dx) - P.yaw), title: `${Z.nome} · ${d.toFixed(0)} m`, sub, extra: target[0] === 'corte' ? mateLine : '' };
}
function updateHUD(dt) {
  // altitude e nariz
  setT('altV', `${fmt(Math.max(0, V.alt))} pés`);
  $('altV').style.color = V.alt < 1500 ? '#FF4D4D' : V.alt < 3000 ? '#FFD23F' : '#fff';
  const vs = V.vs || 0;
  setT('vsV', Math.abs(vs) < 150 ? '— nivelado' : vs > 0 ? '▲ subindo' : vs < -2000 ? '▼▼ caindo' : '▼ caindo');
  $('vsV').style.color = vs < -1500 ? '#FF4D4D' : vs < -150 ? '#FFD23F' : '#3DDC84';
  $('trimMk').style.left = `${clamp(V.trim / 10, 0, 1) * 100}%`;
  const eta = vs < -100 ? Math.max(0, V.alt / (-vs / 60)) : null;
  setT('etaV', V.phase === 'voo' && eta != null ? `mar em ~${Math.ceil(eta)} s` : '');
  $('etaV').style.color = eta != null && eta < 30 ? '#FF4D4D' : '#FFD23F';

  // objetivo
  const won = V.phase === 'vitoria';
  const [idx, txt, team] = stepInfo();
  setH($('dots'), [0, 1, 2, 3, 4].map(i => `<span class="${won || i < idx ? 'done' : i === idx ? 'now' : ''}"></span>`).join(''));
  let sub = '', subC = '#A9B5D1';
  if (V.phase === 'voo') {
    if (V.alt < 1500) { sub = '⚠ ALTITUDE MUITO BAIXA!'; subC = '#FF4D4D'; }
    else if (V.mcasOn) { sub = `▼ MCAS empurrando o nariz · ${V.holders || 0} no manche`; subC = '#FF4D4D'; }
    else if (!V.cutout) { sub = `MCAS em pausa · volta em ${Math.ceil(V.mcasTimer)}s`; subC = '#FFD23F'; }
    else if (!V.maneteDone) { sub = 'Roda pesada: falta reduzir a potência'; subC = '#FF8A2B'; }
    else if (V.greenTime > 0) { sub = `Estabilizando… ${V.greenTime.toFixed(1)} de ${TUNING.winHold}s`; subC = '#3DDC84'; }
  }
  setT('goalT', won ? 'MISSÃO CUMPRIDA!' : V.phase === 'queda' ? 'O AVIÃO ESTÁ CAINDO!' : V.phase === 'decolagem' ? 'Decolagem… tudo tranquilo' : txt);
  $('goalT').style.color = won ? '#3DDC84' : team ? STATIONS[team].cor : '#fff';
  setT('goalS', sub); $('goalS').style.color = subC;

  // ----- cartão de tarefa (um só) -----
  const p = me();
  if (!p || spectator || V.phase !== 'voo' || mini1) renderTask(null);
  else renderTask(taskCard(p));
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
  setT('waitMsg', admin ? `Você é o ADMIN: a partida começa quando todos os jogadores estiverem prontos (ou use o botão).` : isHost() ? `Você é o comandante ★ da sala.` : spectator ? `Telão conectado · ${hs.length} jogador(es)` : `${hs.length} jogador(es) na sala.`);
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

// ================= ADMIN: câmeras e painel =================
const VIEWS1 = [
  { id: 'geral', nome: 'Visão geral da cabine', pos: [-15.2, 5.2, 0], look: [10, 0.6, 0] },
  { id: 'frente', nome: 'Frente: sensores, manche, manetes', pos: [0.5, 4.2, -4.6], look: [13, 1.2, 0.5] },
  { id: 'fundo', nome: 'Fundo: chaves, rádio, roda', pos: [6, 4.6, 4.2], look: [-15, 0.8, -1.5] },
  { id: 'fora', nome: 'Avião por fora' },
  { id: 'livre', nome: 'Câmera livre' },
  { id: 'seguir', nome: 'Olhos de um jogador' },
];
const VIEWS2 = [
  { id: 'mar', nome: 'Mar: nado até o submarino' },
  { id: 'baixo', nome: 'Submarino: andar de baixo' },
  { id: 'cima', nome: 'Submarino: andar de cima' },
  { id: 'fundo', nome: 'Fundo do mar: bichos e mísseis' },
  { id: 'livre', nome: 'Câmera livre' },
  { id: 'seguir', nome: 'Olhos de um jogador' },
];
const ADM = { view1: 0, view2: 0, follow: 0, free: { x: -8, y: 4, z: 0, yaw: 0, pitch: -0.25 }, lastView: '' };
const admViews = () => (S2.has(V.phase) ? VIEWS2 : VIEWS1);
function admFollowPlayer() {
  const ps = snap ? snap.players : []; if (!ps.length) return null;
  ADM.follow = ((ADM.follow % ps.length) + ps.length) % ps.length; return ps[ADM.follow];
}
function adminView() {
  const list = admViews(), i = S2.has(V.phase) ? ADM.view2 : ADM.view1;
  return { ...list[i % list.length], free: ADM.free, follow: admFollowPlayer() };
}
function setAdminView(i) {
  if (S2.has(V.phase)) ADM.view2 = i; else ADM.view1 = i;
  const v = adminView();
  if (v.id === 'livre') {   // começa a câmera livre de um ponto bom
    Object.assign(ADM.free, S2.has(V.phase) ? (V.phase === 'sub' ? { x: -9, y: 4.2, z: 0, yaw: 0, pitch: -0.2 } : { x: 10, y: 6, z: -6, yaw: -0.9, pitch: -0.15 }) : { x: -12, y: 3.5, z: 0, yaw: 0, pitch: -0.15 });
  }
}
function moveFreeCam(dt) {
  if (!admin || adminView().id !== 'livre') return;
  const f = ADM.free, sp = (keys.has('shift') ? 16 : 7) * dt;
  const fx = Math.cos(f.yaw), fz = -Math.sin(f.yaw), rx = Math.sin(f.yaw), rz = Math.cos(f.yaw);
  if (keys.has('w')) { f.x += fx * sp; f.z += fz * sp; } if (keys.has('s')) { f.x -= fx * sp; f.z -= fz * sp; }
  if (keys.has('d')) { f.x += rx * sp; f.z += rz * sp; } if (keys.has('a')) { f.x -= rx * sp; f.z -= rz * sp; }
  if (keys.has(' ')) f.y += sp; if (keys.has('c')) f.y -= sp;
}
function admKey(e) {
  const k = e.key.toLowerCase();
  if (/^[1-6]$/.test(k)) { setAdminView(+k - 1); return true; }
  if (k === '[' || k === 'q') { ADM.follow--; return true; }
  if (k === ']' || k === 'e') { ADM.follow++; return true; }
  if (k === 'enter' && (V.phase === 'decolagem' || V.phase === 'porta')) { send({ type: 'skipIntro' }); return true; }
  if (k === 'm') { $('muteBtn').click(); return true; }
  return false;
}
const TEAM_COL = st => (st && STATIONS[st] ? STATIONS[st].cor : '#8C96AB');
function updateAdminUI() {
  const ui = $('adminUI');
  if (!admin || V.phase === 'lobby') { ui.classList.add('hidden'); return; }
  ui.classList.remove('hidden');
  const list = admViews(), cur = adminView(), fp = cur.follow;
  setH($('admCams'), list.map((v, i) => `<button class="${v.id === cur.id ? 'on' : ''}" data-v="${i}"><kbd>${i + 1}</kbd>${v.nome}</button>`).join('') +
    (cur.id === 'seguir' ? `<div class="admFollow"><button data-f="-1">◀</button><span>${fp ? escapeHtml(fp.name) : '—'}</span><button data-f="1">▶</button></div>` : '') +
    (cur.id === 'livre' ? '<div class="admHint"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> mover · <kbd>Espaço</kbd>/<kbd>C</kbd> subir/descer · arraste o mouse para olhar · <kbd>Shift</kbd> rápido</div>' : ''));
  // jogadores
  const ps = snap ? snap.players : [];
  const status = p => {
    if (S2.has(V.phase)) return p.inSub ? (p.role === 'defensor' ? 'defensor' : `consertos: ${p.done || 0}`) : 'nadando';
    if (V.phase !== 'voo') return p.ready ? 'pronto ✓' : '';
    const z = zoneAt(p.pos || { x: 99, z: 99 });
    return z ? `${ZONES[z].nome.toLowerCase()}${p.holding ? ' · segurando' : ''}` : 'andando';
  };
  setH($('admPlayers'), `<h5>JOGADORES · ${ps.length}</h5>` + ps.map((p, i) => `<div class="ap ${fp && fp.id === p.id && cur.id === 'seguir' ? 'on' : ''}" data-p="${i}"><i style="background:${TEAM_COL(p.stations && p.stations[0])}"></i><b>${escapeHtml(p.name)}</b><span>${status(p)}</span></div>`).join(''));
  // controles da partida
  const btns = [];
  if (V.phase === 'decolagem' || V.phase === 'porta') btns.push(['skipIntro', '⏭ Pular cena']);
  if (V.phase === 'nado') btns.push(['skipNado', '⏭ Todos para o submarino']);
  if (V.phase === 'voo' || V.phase === 'vitoria') btns.push(['stage2', '🌊 Ir para a Etapa 2']);
  btns.push(['restart', '↻ Voltar ao lobby']);
  setH($('admCtrl'), `<span class="admTag">ADMIN</span>` + btns.map(([a, t]) => `<button data-a="${a}">${t}</button>`).join(''));
}
$('adminUI').addEventListener('click', e => {
  const b = e.target.closest('button,[data-p]'); if (!b) return;
  if (b.dataset.v != null) setAdminView(+b.dataset.v);
  if (b.dataset.f != null) ADM.follow += +b.dataset.f;
  if (b.dataset.p != null) { ADM.follow = +b.dataset.p; setAdminView(admViews().findIndex(v => v.id === 'seguir')); }
  if (b.dataset.a) { if (b.dataset.a === 'restart' && !confirmRestart()) return; send({ type: b.dataset.a }); }
});
let restartAsk = 0;
function confirmRestart() { const now = performance.now(); if (now - restartAsk < 2500) return true; restartAsk = now; showToast('Clique de novo em "Voltar ao lobby" para confirmar', 'alerta'); return false; }
// câmeras do admin na Etapa 1
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), qA = new THREE.Quaternion(), eA = new THREE.Euler(0, 0, 0, 'YXZ');
function renderAdmin1(W, H, dt) {
  const v = adminView();
  cabin.root.updateMatrixWorld();
  if (v.id === 'fora') {
    extCam.aspect = W / H; extCam.updateProjectionMatrix();
    const pg = world.plane.group.position, a = T * 0.08;
    extCam.position.set(pg.x + Math.cos(a) * 55, pg.y + 12, pg.z + Math.sin(a) * 55); extCam.lookAt(pg.x + 3, pg.y, pg.z);
    renderer.toneMappingExposure = 0.55; renderer.render(world.scene, extCam); return;
  }
  fpCam.aspect = W / H; fpCam.updateProjectionMatrix();
  if (v.pos) { fpCam.position.copy(cabin.root.localToWorld(_a.set(...v.pos))); fpCam.lookAt(cabin.root.localToWorld(_b.set(...v.look))); }
  else if (v.id === 'livre') {
    const f = ADM.free; fpCam.position.copy(cabin.root.localToWorld(_a.set(f.x, f.y, f.z)));
    eA.set(f.pitch, f.yaw - Math.PI / 2, 0); fpCam.quaternion.copy(cabin.root.quaternion).multiply(qA.setFromEuler(eA));
  } else {
    const p = v.follow, pos = p ? p.pos : { x: 0, z: 0, yaw: 0, pitch: 0 };
    fpCam.position.copy(cabin.root.localToWorld(_a.set(pos.x, pos.seated ? 1.12 : 1.65, pos.z)));
    eA.set(pos.pitch || 0, (pos.yaw || 0) - Math.PI / 2, 0); fpCam.quaternion.copy(cabin.root.quaternion).multiply(qA.setFromEuler(eA));
  }
  renderer.toneMappingExposure = 1.0; renderer.render(cabin.scene, fpCam);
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
  moveFreeCam(dt); updateAdminUI();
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
  const viewer = admin ? (adminView().id === 'seguir' && adminView().follow ? adminView().follow.id : null) : spectator ? null : myId;
  cabin.update(T, dt, V, players, viewer, myTeams(), V.phase === 'voo' ? zoneAt(P) : null);
  audio.update(V, dt);

  if (V.phase !== 'lobby') updateHUD(dt);
  if (V.phase === 'decolagem') setT('introT', `O problema começa em ${Math.max(0, Math.ceil(9 - V.t))}s${isHost() ? ' · Enter para pular' : ''}`);
  updateLobby(); updateEnd();

  const W = canvas.clientWidth, H = canvas.clientHeight;
  renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H);
  const firstPerson = (V.phase === 'decolagem' && V.t > 3.5) || V.phase === 'voo' || V.phase === 'vitoria' || (V.phase === 'queda' && V.endT < 0.9);
  if (admin && (firstPerson || V.phase === 'decolagem') && V.phase !== 'queda') renderAdmin1(W, H, dt);
  else if (firstPerson) { placeFP(W, H); renderer.toneMappingExposure = 1.0; renderer.render(cabin.scene, fpCam); }
  else { extCam.aspect = W / H; extCam.updateProjectionMatrix(); placeExtCam(T, dt); renderer.toneMappingExposure = 0.55; renderer.render(world.scene, extCam); }
  if (!$('hud').classList.contains('hidden') && firstPerson && !$('pip').classList.contains('off')) {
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
