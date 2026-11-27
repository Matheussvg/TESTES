// Etapa 2 no navegador: cena da porta, nado até o submarino, consertos e torretas.
import * as THREE from 'three';
import { createSurface, createSubInterior, createUnderwater } from './sea.js';
import { SEA, REPAIRS, TURRETS, CREATURES, finPos, stationAt, turretAt, collideSub, levelOf, STAIRS, UP } from './sub.js';

export const S2 = new Set(['porta', 'nado', 'sub', 'salvos', 'afundou']);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export function createPlay2(ctx) {
  const { renderer, $, send, V, P, keys, audio } = ctx;
  const surface = createSurface(renderer);
  const inside = createSubInterior();
  const under = createUnderwater();
  const cam = new THREE.PerspectiveCamera(75, 1, 0.05, 20000);
  let knockT = 0, lastBlow = null, wasInSub = false, mini = null, turret = -1, tyaw = 0, tpitch = 0, reload = null, sendT = 0, bumpT = 0, shake = 0, endShown = false;
  const qPart = new THREE.Quaternion(), eL = new THREE.Euler(0, 0, 0, 'YXZ'), qL = new THREE.Quaternion(), qI = new THREE.Quaternion();
  const setT = (id, t) => { const el = $(id); if (el && el.textContent !== t) el.textContent = t; };
  const setH = (el, h) => { if (el.innerHTML !== h) el.innerHTML = h; };

  function me() { return ctx.me(); }
  function myTurret() { const s = V; if (!s.turrets) return -1; return s.turrets.findIndex(t => t.pid === ctx.myId()); }

  // ---------- fases ----------
  function onPhase(from, to) {
    endShown = false; $('end').classList.add('hidden');
    const p = me();
    if (to === 'porta') { closeMini(); wasInSub = false; $('s2Over').classList.remove('hidden'); buildOver(); }
    else $('s2Over').classList.add('hidden');
    if (to === 'nado' && p) { Object.assign(P, { x: p.pos.x, z: p.pos.z, yaw: p.pos.yaw, pitch: 0, seated: false }); audio.alert(); }
    if (to === 'sub') { audio.alert(); }
    if (to === 'salvos') { closeMini(); leaveTurret(); audio.win(); ctx.exitLock(); }
    if (to === 'afundou') { closeMini(); leaveTurret(); audio.crash(); ctx.exitLock(); }
  }
  function buildOver() {
    const r = V.reason || {};
    $('s2Over').innerHTML = `<div class="glass s2card"><div class="title" style="color:#FF8A2B;font-size:44px">O AVIÃO CAIU NO MAR</div>
      ${r.titulo ? `<div class="reason"><b>${r.titulo}</b>${r.caso || ''}</div>` : ''}
      <div class="door">🚪 A porta está abrindo… Preparem-se para <b>nadar até o SUBMARINO</b>! Cuidado com o megalodon e a orca.</div>
      <div class="hint" style="margin-top:10px" id="s2OverT"></div></div>`;
  }

  // ---------- minigames de conserto ----------
  function openMini() {
    const p = me(); if (!p || !p.mission) return;
    const r = REPAIRS.find(x => x.id === p.mission.station);
    mini = { station: r.id, nome: r.nome, tipo: p.mission.tipo, alvo: p.mission.alvo, typed: '', step: 0, err: 0 };
    P.op = 'rep'; renderMini();
  }
  function closeMini() { mini = null; P.op = turret >= 0 ? 'tur' : null; $('mini').classList.add('hidden'); }
  function renderMini() {
    const el = $('mini');
    if (!mini && !reload) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden'); el.classList.toggle('err', (mini || reload).err > 0);
    if (reload) {
      setH(el, `<h5>RECARREGAR A ${TURRETS[turret].nome}</h5><div class="ask">Digite: <b>recarregar</b></div>
        <div class="typed">${reload.typed || '&nbsp;'}<i>|</i></div><div class="hint">Enter confirma · Q cancela</div>`);
      return;
    }
    if (mini.tipo === 'codigo') {
      setH(el, `<h5>CONSERTO · ${mini.nome}</h5><div class="ask">Digite o código:</div><div class="code">${mini.alvo}</div>
        <div class="typed">${mini.typed || '&nbsp;'}<i>|</i></div><div class="hint">Enter confirma · Backspace apaga · Q sai</div>`);
    } else {
      const arr = [...mini.alvo].map((a, i) => `<span class="${i < mini.step ? 'ok' : i === mini.step ? 'now' : ''}">${a}</span>`).join('');
      setH(el, `<h5>CONSERTO · ${mini.nome}</h5><div class="ask">Aperte as setas do teclado nesta ordem:</div><div class="arrows">${arr}</div>
        <div class="hint">Errou? Volta do começo · Q sai</div>`);
    }
  }
  function miniKey(e) {
    const k = e.key;
    if (k === 'q' || k === 'Q' || k === 'Escape') { if (reload) { reload = null; renderMini(); } else closeMini(); return true; }
    const box = reload || mini;
    if (reload || mini.tipo === 'codigo') {
      if (k === 'Backspace') box.typed = box.typed.slice(0, -1);
      else if (k === 'Enter') submitTyped();
      else if (k.length === 1 && /[\p{L}\p{N}]/u.test(k)) { box.typed = (box.typed + k).slice(0, 16); if (reload && norm(box.typed) === 'recarregar') submitTyped(); if (mini && !reload && box.typed.toUpperCase() === mini.alvo) submitTyped(); }
      renderMini(); return true;
    }
    const map = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', w: '↑', s: '↓', a: '←', d: '→', W: '↑', S: '↓', A: '←', D: '→' };
    const a = map[k]; if (!a) return true;
    e.preventDefault();
    if ([...mini.alvo][mini.step] === a) { mini.step++; audio.crank(); if (mini.step >= [...mini.alvo].length) { send({ type: 'repair', station: mini.station, answer: mini.alvo }); audio.good(); closeMini(); } }
    else { mini.step = 0; mini.err = 0.4; audio.bad(); }
    renderMini(); return true;
  }
  function submitTyped() {
    if (reload) {
      if (norm(reload.typed) === 'recarregar') { send({ type: 'reload', word: reload.typed }); audio.good(); reload = null; }
      else { reload.typed = ''; reload.err = 0.4; audio.bad(); }
      renderMini(); return;
    }
    if (mini.typed.toUpperCase().replace(/\s/g, '') === mini.alvo) { send({ type: 'repair', station: mini.station, answer: mini.typed }); audio.good(); closeMini(); }
    else { mini.typed = ''; mini.err = 0.4; audio.bad(); renderMini(); }
  }

  // ---------- torreta ----------
  function enterTurret(i) { send({ type: 'turret', on: true, idx: i }); turret = i; tyaw = TURRETS[i].side < 0 ? Math.PI / 2 : -Math.PI / 2; tpitch = -0.15; P.op = 'tur'; }
  function leaveTurret() { if (turret >= 0) send({ type: 'turret', on: false, idx: turret }); turret = -1; reload = null; P.op = null; renderMini(); }
  function fire() {
    if (turret < 0 || reload) return;
    const tu = V.turrets && V.turrets[turret]; if (!tu || tu.ammo <= 0) { audio.bad(); return; }
    // mira: raio da câmera da torreta contra as criaturas
    const o = cam.position, d = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    let best = null, bestT = 1e9;
    for (const k of Object.keys(CREATURES)) {
      const c = V.cre && V.cre[k]; if (!c || c.dead) continue;
      const cp = under.creaturePositions[k]; if (!cp) continue;
      const v = new THREE.Vector3(cp.x - o.x, cp.y - o.y, cp.z - o.z), t = v.dot(d);
      if (t <= 0) continue;
      const dist = v.addScaledVector(d, -t).length();
      if (dist < CREATURES[k].hitR && t < bestT) { best = k; bestT = t; }
    }
    send({ type: 'fire', target: best, dir: [d.x, d.y, d.z] });
    audio.crank(); shake = 0.25;
  }

  // setas na borda da tela apontando para os bichos que estão fora da mira
  const _m = new THREE.Vector3();
  function marks(W, H) {
    const box = $('turMarks'); if (!box) return;
    let html = '';
    for (const k of Object.keys(CREATURES)) {
      const c = V.cre && V.cre[k], cp = under.creaturePositions[k]; if (!c || c.dead || !cp) continue;
      _m.set(cp.x, cp.y, cp.z).project(cam);
      const behind = _m.z > 1;
      let x = _m.x, y = _m.y; if (behind) { x = -x; y = -y; }
      const on = !behind && Math.abs(x) < 0.92 && Math.abs(y) < 0.9;
      const col = k === 'mega' ? '#FF8A2B' : '#38C6FF', near = c.next < 3;
      if (on) { html += `<div class="tm on" style="left:${(x + 1) / 2 * W}px;top:${(1 - y) / 2 * H}px;border-color:${col}"><span style="color:${col}">${CREATURES[k].nome}${near ? ' !' : ''}</span></div>`; continue; }
      const m = Math.max(Math.abs(x), Math.abs(y)) || 1; x = x / m * 0.88; y = Math.max(-0.4, y / m * 0.82);
      const ang = Math.atan2(-y, x);
      html += `<div class="tm off" style="left:${(x + 1) / 2 * W}px;top:${(1 - y) / 2 * H}px;color:${col}"><i style="transform:rotate(${ang}rad)">➤</i><span>${CREATURES[k].nome}${near ? ' ATACANDO!' : ''}</span></div>`;
    }
    box.innerHTML = html;
  }

  // ---------- entradas ----------
  function keydown(e) {
    const k = e.key.toLowerCase();
    if (mini || reload) { if (miniKey(e)) e.preventDefault(); return true; }
    if (turret >= 0) {
      if (k === 'q') leaveTurret();
      if (k === 'e' && !e.repeat) { reload = { typed: '', err: 0 }; renderMini(); }
      if (k === ' ') fire();
      return true;
    }
    if (k === 'e' && !e.repeat && V.phase === 'sub') {
      const p = me(); if (!p || !p.inSub) return true;
      const ti = turretAt(P);
      if (ti >= 0) { const tu = V.turrets[ti]; if (tu.pid && tu.pid !== ctx.myId()) { audio.bad(); ctx.toast(`${TURRETS[ti].nome} está ocupada`, 'ruim'); } else enterTurret(ti); return true; }
      const st = stationAt(P);
      if (st && p.mission && p.mission.station === st) openMini();
      else if (st) { audio.bad(); ctx.toast('Esta não é a sua missão: siga a seta amarela', 'ruim'); }
    }
    return false;
  }
  function mousemove(dx, dy) {
    if (turret >= 0) { tyaw -= dx * 0.0018; tpitch = clamp(tpitch - dy * 0.0018, -1.1, 0.6); return true; }   // giro livre de 360°
    return false;
  }
  function mousedown(btn, locked) { if (turret >= 0 && btn === 0 && locked) { fire(); return true; } return false; }

  // ---------- movimento ----------
  function move(dt) {
    const p = me(); if (!p || ctx.spectator()) return;
    if (p.inSub && !wasInSub) { Object.assign(P, { x: p.pos.x, z: p.pos.z, y: p.pos.y || UP, yaw: 0, pitch: 0 }); closeMini(); }
    if (V.lastBlow != null && V.lastBlow !== lastBlow) { if (lastBlow !== null || V.phase === 'sub') { knockT = 1.4; shake = 1; closeMini(); audio.crash(); } lastBlow = V.lastBlow; }
    knockT = Math.max(0, knockT - dt);
    wasInSub = p.inSub;
    if (turret >= 0 && myTurret() !== turret && V.turrets && V.turrets[turret].pid !== ctx.myId()) { /* aguardando confirmação */ }
    const free = !mini && turret < 0 && knockT <= 0 && (V.phase === 'nado' || V.phase === 'sub');
    const prev = { x: P.x, z: P.z, y: P.y || 0 };
    if (free) {
      let f = 0, s = 0;
      if (keys.has('w') || keys.has('arrowup')) f += 1; if (keys.has('s') || keys.has('arrowdown')) f -= 1;
      if (keys.has('d') || keys.has('arrowright')) s += 1; if (keys.has('a') || keys.has('arrowleft')) s -= 1;
      const swim = !p.inSub;
      const sp = (keys.has('shift') ? (swim ? 4.4 : 6) : (swim ? 3.0 : 3.8)) * (f || s ? 1 / Math.hypot(f, s) : 0);
      const fx = Math.cos(P.yaw), fz = -Math.sin(P.yaw), rx = Math.sin(P.yaw), rz = Math.cos(P.yaw);
      P.x += (fx * f + rx * s) * sp * dt; P.z += (fz * f + rz * s) * sp * dt;
      if (f || s) P.bob += dt * (swim ? 5 : 9);
      if (swim) {
        const d = Math.hypot(P.x, P.z); if (d > SEA.bounds) { P.x *= SEA.bounds / d; P.z *= SEA.bounds / d; }
        // barbatanas passando perto empurram o jogador
        bumpT -= dt;
        for (const k of ['mega', 'orca']) {
          const fp = finPos(k, V.nadoT || 0), dd = Math.hypot(P.x - fp.x, P.z - fp.z);
          if (dd < 3.5) { P.x += (P.x - fp.x) / (dd || 1) * 5 * dt; P.z += (P.z - fp.z) / (dd || 1) * 5 * dt; shake = 0.5; if (bumpT <= 0) { ctx.toast(k === 'mega' ? 'O MEGALODON passou raspando!' : 'A ORCA passou raspando!', 'ruim'); audio.bad(); bumpT = 4; } }
        }
      } else collideSub(P, prev);
    }
    if (mini && stationAt(P) !== mini.station) closeMini();
    sendT -= dt;
    if (sendT <= 0) { sendT = ctx.online() ? 0.08 : 0; send({ type: 'move', x: P.x, z: P.z, y: P.y || 0, yaw: P.yaw, pitch: P.pitch, seated: false, op: P.op || null }); }
  }

  // ---------- HUD ----------
  function hud(dt) {
    const p = me(), ph = V.phase, spect = ctx.spectator();
    const goalT = $('goalT'), goalS = $('goalS');
    const zb = $('zoneBox'), mi = $('mission'), box = $('s2Box'), th = $('turretHud');
    zb.classList.add('hidden'); th.classList.add('hidden');
    $('cross').classList.toggle('hidden', !(ph === 'nado' || ph === 'sub') || spect || turret >= 0);
    $('lockMsg').classList.toggle('hidden', ctx.locked() || spect || !!mini || !!reload || turret >= 0 || !(ph === 'nado' || ph === 'sub') || ctx.dragging() || (V.nadoT || 0) > 15 || (V.t2 || 0) > 10);
    if (ph === 'porta') { goalT.textContent = 'A porta está abrindo…'; goalT.style.color = '#FF8A2B'; goalS.textContent = ''; ctx.task(null); box.classList.add('hidden'); setT('s2OverT', `Nado começa em ${Math.max(0, Math.ceil(7 - V.t))}s${ctx.isHost() ? ' · Enter para pular' : ''}`); return; }
    if (ph === 'nado') {
      box.classList.add('hidden');
      setT('goalT', p && p.inSub ? 'Você está no submarino! Esperando os outros…' : 'NADEM ATÉ O SUBMARINO! Sigam a luz verde');
      goalT.style.color = '#3DDC84';
      setT('goalS', `${V.inside || 0} de ${V.total || 0} no submarino · fecha em ${Math.max(0, Math.ceil(75 - (V.nadoT || 0)))}s`); goalS.style.color = '#FFD23F';
      if (p && !p.inSub && !spect) {
        const dx = SEA.sub.x - P.x, dz = SEA.sub.z - P.z, d = Math.hypot(dx, dz), ang = Math.atan2(-dz, dx) - P.yaw;
        ctx.task({ color: '#3DDC84', tag: 'NADAR', arrow: -ang, title: `SUBMARINO · ${d.toFixed(0)} m`, sub: 'Entre no círculo verde em volta dele · <b>Shift</b> nada mais rápido' });
      } else if (p && p.inSub) ctx.task({ color: '#3DDC84', tag: 'SUBMARINO', title: 'Você entrou! ✓', sub: 'Esperando o resto da turma…' });
      else ctx.task(null);
      return;
    }
    if (ph === 'sub') {
      box.classList.remove('hidden');
      const bar = (k) => { const c = V.cre && V.cre[k]; const pct = c ? c.hp : 0; const near = c && !c.dead && c.next < 3; const h = V.hits ? V.hits[k] : 0;
        const hits = Array.from({ length: 4 }, (_, i) => `<span class="${i < h ? 'on' : ''}"></span>`).join('');
        return `<div class="cbar"><b>${CREATURES[k].nome}${near ? ' <em>ATACANDO!</em>' : ''}</b><div class="hearts" title="golpes no casco">${hits}<small>golpes</small></div><div><i style="width:${pct}%;background:${c && c.dead ? '#3DDC84' : '#FF4D4D'}"></i></div><span>${c && c.dead ? 'DERROTADO' : `vida ${pct}`}</span></div>`; };
      setH(box, `<label>4 GOLPES DE CADA = O SUBMARINO AFUNDA</label>${bar('mega')}${bar('orca')}`);
      const pr = Math.min(1, (V.repairs || 0) / (V.repairTarget || 1));
      setT('goalT', `CONSERTEM O SUBMARINO: ${V.repairs || 0} de ${V.repairTarget || 0}`); goalT.style.color = '#38C6FF';
      setH(goalS, `<div class="pbar"><i style="width:${pr * 100}%"></i></div>`);
      if (spect || !p) { ctx.task(null); return; }
      if (turret >= 0) {
        ctx.task(null);
        th.classList.remove('hidden');
        const tu = V.turrets[turret];
        const ammo = Array.from({ length: 3 }, (_, i) => `<span class="${i < tu.ammo ? 'on' : ''}"></span>`).join('');
        setH($('turretInfo'), `<b>${TURRETS[turret].nome}</b><div class="ammo">${ammo}</div>${tu.ammo ? '<div class="hint">arraste/mova o mouse para girar 360° · clique ou <kbd>Espaço</kbd> atira</div>' : '<div class="warn">SEM MÍSSEIS! Aperte <kbd>E</kbd> e digite <b>recarregar</b></div>'}<div class="hint"><kbd>E</kbd> recarregar · <kbd>Q</kbd> sair da torreta</div>`);
        return;
      }
      if (mini) { ctx.task(null); return; }
      if (knockT > 0) { ctx.task({ color: '#FF4D4D', tag: 'GOLPE!', icon: '!', title: 'O submarino foi atingido!', sub: 'Levantando… 3 consertos foram perdidos' }); return; }
      const isDef = p.role === 'defensor';
      const tag = isDef ? 'DEFENSOR' : p.role === 'ambos' ? 'TREINO · CONSERTO + TORRETA' : `CONSERTO · ${p.done || 0} feitos`;
      // dentro de uma estação
      const st = stationAt(P), ti = turretAt(P);
      if (ti >= 0) {
        const tu = V.turrets[ti], busy = tu.pid && tu.pid !== ctx.myId();
        ctx.task({ color: '#FF4D4D', tag: TURRETS[ti].nome, key: busy ? null : 'E', icon: busy ? '✕' : null, dim: busy, title: busy ? 'Torreta ocupada' : 'Assumir a torreta', sub: 'Mire no megalodon e na orca: cada míssil tira 10 de vida' });
        return;
      }
      if (st) {
        const r = REPAIRS.find(x => x.id === st), mine = p.mission && p.mission.station === st;
        ctx.task(mine ? { color: '#FFD23F', tag: r.nome, key: 'E', title: `Consertar ${r.nome}`, sub: r.tipo === 'codigo' ? 'Você vai digitar um código' : 'Você vai apertar uma sequência de setas' }
          : { color: '#5b6680', tag: r.nome, icon: '✕', dim: true, title: 'Não é a sua missão agora', sub: 'Siga a seta para a sua estação' });
        return;
      }
      // a caminho
      let target = null, nome = '', sub = '';
      if (isDef) {
        const free = TURRETS.map((t, i) => i).filter(i => !V.turrets[i].pid || V.turrets[i].pid === ctx.myId());
        const i = free.length ? free.sort((a, b) => Math.hypot(P.x - TURRETS[a].x, P.z - TURRETS[a].z) - Math.hypot(P.x - TURRETS[b].x, P.z - TURRETS[b].z))[0] : 0;
        target = TURRETS[i]; nome = TURRETS[i].nome; sub = 'Defenda o submarino: atire no megalodon e na orca';
      } else if (p.mission) {
        const r = REPAIRS.find(x => x.id === p.mission.station);
        target = r; nome = r.nome; sub = r.tipo === 'codigo' ? 'Conserto: digitar um código' : 'Conserto: sequência de setas';
      }
      if (!target) { ctx.task(null); return; }
      const tl = target.y ?? UP, ml = levelOf(P);
      if (tl !== ml) { sub = `Fica no andar de ${tl > 0 ? 'CIMA' : 'BAIXO'}: ${tl > ml ? 'suba' : 'desça'} a escada`; target = STAIRS[ml]; nome = `${nome} → ESCADA`; }
      const dx = target.x - P.x, dz = target.z - P.z, d = Math.hypot(dx, dz);
      ctx.task({ color: isDef ? '#FF4D4D' : '#FFD23F', tag, arrow: -(Math.atan2(-dz, dx) - P.yaw), title: `${nome} · ${d.toFixed(0)} m`, sub });
      return;
    }
    box.classList.add('hidden'); ctx.task(null);
    setT('goalT', ph === 'salvos' ? 'VOCÊS SOBREVIVERAM!' : 'O SUBMARINO AFUNDOU…'); goalT.style.color = ph === 'salvos' ? '#FF8A2B' : '#FF4D4D'; setT('goalS', '');
  }

  function endCard() {
    if (endShown || !(V.phase === 'salvos' || V.phase === 'afundou') || (V.endT || 0) < 3) return;
    endShown = true;
    const again = ctx.isHost() ? `<div class="row"><button class="btn green" id="againBtn2">↻ Jogar de novo</button></div>` : `<div class="status">Aguarde o comandante ★ reiniciar.</div>`;
    const mvp = (ctx.snap() ? ctx.snap().players : []).filter(p => p.done).sort((a, b) => b.done - a.done).slice(0, 3).map(p => `${p.name} (${p.done})`).join(' · ');
    const stats = `<div class="stats"><div class="stat"><b>${V.hits.mega}+${V.hits.orca}</b><span>GOLPES SOFRIDOS</span></div><div class="stat"><b>${V.repairs}/${V.repairTarget}</b><span>CONSERTOS</span></div>
      <div class="stat"><b>${V.cre.mega.dead ? '✓' : V.cre.mega.hp}</b><span>MEGALODON</span></div><div class="stat"><b>${V.cre.orca.dead ? '✓' : V.cre.orca.hp}</b><span>ORCA</span></div></div>`;
    $('endCard').innerHTML = V.phase === 'salvos'
      ? `<div class="title" style="color:#FF8A2B">VOCÊS SOBREVIVERAM!</div><div class="lead">O submarino foi consertado antes que o casco quebrasse e subiu em segurança.</div>${stats}${mvp ? `<div class="case"><h5>QUEM MAIS CONSERTOU</h5>${mvp}</div>` : ''}
         <div class="case"><h5>A LIÇÃO</h5>Mesmo depois do acidente, a turma <b>reduziu o impacto</b>: dividiu as tarefas, defendeu o submarino e agiu rápido. Tratar o risco a tempo sempre custa menos do que remediar depois.</div>${again}`
      : `<div class="title" style="color:#FF4D4D">O SUBMARINO AFUNDOU</div><div class="lead">O megalodon e a orca acertaram 4 golpes cada e o casco quebrou antes de o conserto terminar.</div>${stats}
         <div class="case"><h5>A LIÇÃO</h5>Quando o risco não é tratado no começo, cada nova etapa fica mais difícil. Dividir bem as tarefas e defender o que é mais importante faz toda a diferença.</div>${again}`;
    $('end').classList.remove('hidden');
    const b = $('againBtn2'); if (b) b.onclick = () => send({ type: 'restart' });
  }

  // ---------- render ----------
  const _v = new THREE.Vector3();
  // ---------- câmeras do ADMIN ----------
  function renderAdmin(t, dt, W, H) {
    const v = ctx.adminView(), ph = V.phase, players = ctx.snap() ? ctx.snap().players : [];
    const viewer = v.id === 'seguir' && v.follow ? v.follow.id : null;
    const fp = v.follow;
    let scene = 'mar';
    if (v.id === 'baixo' || v.id === 'cima') scene = 'sub';
    else if (v.id === 'fundo') scene = 'fundo';
    else if (v.id === 'livre') scene = ph === 'sub' ? 'sub' : 'mar';
    else if (v.id === 'seguir') scene = fp && fp.inSub ? 'sub' : 'mar';
    if (scene === 'mar') {
      surface.update(t, dt, V, players, viewer);
      if (v.id === 'livre') { cam.position.set(v.free.x, Math.max(0.3, v.free.y), v.free.z); eL.set(v.free.pitch, v.free.yaw - Math.PI / 2, 0); cam.quaternion.setFromEuler(eL); }
      else if (v.id === 'seguir' && fp) { cam.position.set(fp.pos.x, 0.5, fp.pos.z); eL.set(fp.pos.pitch || 0, (fp.pos.yaw || 0) - Math.PI / 2, 0); cam.quaternion.setFromEuler(eL); }
      else { cam.position.set(SEA.door.x - 25, 32, SEA.door.z + 30); cam.lookAt((SEA.door.x + SEA.sub.x) / 2, 0, (SEA.door.z + SEA.sub.z) / 2); }
      renderer.toneMappingExposure = 0.6; renderer.render(surface.scene, cam); return;
    }
    if (scene === 'fundo') {
      under.update(t, dt, V);
      const a = t * 0.1; cam.position.set(Math.cos(a) * 36, 7, Math.sin(a) * 36); cam.lookAt(0, 0, 0);
      renderer.toneMappingExposure = 1.0; renderer.render(under.scene, cam); return;
    }
    inside.update(t, dt, V, players, viewer, null);
    inside.root.updateMatrixWorld();
    if (v.id === 'baixo' || v.id === 'cima') {
      const y = v.id === 'cima' ? UP : 0;
      cam.position.copy(inside.root.localToWorld(_v.set(-11.6, y + 2.5, 2.4)));
      cam.lookAt(inside.root.localToWorld(new THREE.Vector3(12, y + 0.6, -0.8)));
    } else if (v.id === 'livre') {
      cam.position.copy(inside.root.localToWorld(_v.set(v.free.x, v.free.y, v.free.z)));
      eL.set(v.free.pitch, v.free.yaw - Math.PI / 2, 0); cam.quaternion.setFromEuler(eL);
    } else if (fp) {
      cam.position.copy(inside.root.localToWorld(_v.set(fp.pos.x, (fp.pos.y || 0) + 1.65, fp.pos.z)));
      eL.set(fp.pos.pitch || 0, (fp.pos.yaw || 0) - Math.PI / 2, 0); cam.quaternion.setFromEuler(eL);
    }
    renderer.toneMappingExposure = 1.0; renderer.render(inside.scene, cam);
  }

  function render(t, dt, W, H) {
    cam.aspect = W / H; cam.fov = 75; cam.updateProjectionMatrix();
    if (ctx.admin() && (V.phase === 'nado' || V.phase === 'sub')) return renderAdmin(t, dt, W, H);
    const p = me(), ph = V.phase, spect = ctx.spectator();
    shake = Math.max(0, shake - dt);
    const players = ctx.snap() ? ctx.snap().players : [];
    if (ph === 'porta' || (ph === 'nado' && (spect || !p || !p.inSub))) {
      surface.update(t, dt, V, players, spect ? null : ctx.myId());
      if (ph === 'porta') {
        const k = THREE.MathUtils.smoothstep(V.t, 4.2, 7);
        cam.position.set(THREE.MathUtils.lerp(17.5, 24, k), THREE.MathUtils.lerp(2.2, 10, k), THREE.MathUtils.lerp(-8.5, -22, k));
        cam.lookAt(THREE.MathUtils.lerp(13.4, 18, k), THREE.MathUtils.lerp(1.0, -1, k), THREE.MathUtils.lerp(-2.6, -18, k));
      } else if (spect) {
        cam.position.set(SEA.door.x - 25, 32, SEA.door.z + 30); cam.lookAt((SEA.door.x + SEA.sub.x) / 2, 0, (SEA.door.z + SEA.sub.z) / 2);
      } else {
        const bob = Math.sin(t * 1.6) * 0.08 + Math.sin(P.bob) * 0.05;
        cam.position.set(P.x + (Math.random() - 0.5) * shake * 0.2, 0.5 + bob, P.z);
        eL.set(P.pitch, P.yaw - Math.PI / 2, Math.sin(t * 1.1) * 0.03); cam.quaternion.setFromEuler(eL);
      }
      renderer.toneMappingExposure = 0.6; renderer.render(surface.scene, cam);
      return;
    }
    under.update(t, dt, V);
    if (ph === 'salvos' || ph === 'afundou' || (spect && ph === 'sub')) {
      const a = t * 0.12;
      cam.position.set(Math.cos(a) * 38, 6 + under.sub.position.y * 0.6, Math.sin(a) * 38); cam.lookAt(0, under.sub.position.y, 0);
      renderer.toneMappingExposure = 1.0; renderer.render(under.scene, cam);
      return;
    }
    if (turret >= 0) {
      const port = under.ports[turret];
      cam.position.set(port.x, port.y + 0.9 + under.sub.position.y, port.z);
      eL.set(tpitch, tyaw - Math.PI / 2, 0); cam.quaternion.setFromEuler(eL);
      if (shake > 0) cam.position.y += (Math.random() - 0.5) * shake * 0.2;
      cam.fov = 70; cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      marks(W, H);
      renderer.toneMappingExposure = 1.0; renderer.render(under.scene, cam);
      return;
    }
    inside.update(t, dt, V, players, ctx.myId(), p && p.mission);
    inside.root.updateMatrixWorld();
    cam.position.copy(inside.root.localToWorld(_v.set(P.x, (P.y || 0) + 1.65 - knockT * 0.8 + Math.sin(P.bob) * 0.03, P.z)));
    eL.set(P.pitch - knockT * 0.3, P.yaw - Math.PI / 2, knockT * 0.5 * Math.sin(knockT * 6)); qL.setFromEuler(eL); qPart.copy(qI).slerp(inside.root.quaternion, 0.5);
    cam.quaternion.copy(qPart).multiply(qL);
    renderer.toneMappingExposure = 1.0; renderer.render(inside.scene, cam);
  }

  return {
    onPhase, keydown, mousemove, mousedown,
    frame(dt, t, W, H) {
      if (mini && mini.err > 0) { mini.err -= dt; if (mini.err <= 0) renderMini(); }
      if (reload && reload.err > 0) { reload.err -= dt; if (reload.err <= 0) renderMini(); }
      if (turret >= 0 && V.turrets && V.turrets[turret].pid && V.turrets[turret].pid !== ctx.myId()) leaveTurret();
      if (V.phase !== 'sub' && turret >= 0) leaveTurret();
      move(dt); hud(dt); endCard(); render(t, dt, W, H);
    },
  };
}
