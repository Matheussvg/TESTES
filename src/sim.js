// Simulação do voo — a mesma lógica roda no servidor (multiplayer) e no navegador (modo treino).
// Baseada nos acidentes reais do 737 MAX (Lion Air 610 / Ethiopian 302).
// Versão simplificada: cada equipe tem um círculo no chão e só usa a tecla E.
import { seatPos, spawnPos, ZONES, zoneAt, inZone } from './layout.js';
import { SEA, swimSpawn, nearHatch, subSpawn, REPAIRS, stationAt, turretAt, makeTask, CREATURES } from './sub.js';

export const STATIONS = {
  sensores:    { nome: 'SENSORES',        cor: '#38C6FF', missao: 'Achem o sensor com defeito e avisem a torre', acao: '1º digite o valor do sensor ERRADO · 2º mande o MAYDAY no RÁDIO' },
  compensador: { nome: 'COMPENSADOR',     cor: '#FF8A2B', missao: 'Segurem o nariz do avião para cima', acao: 'Segure E no MANCHE · quando cansar, revezem' },
  manete:      { nome: 'MANETES',         cor: '#FFD23F', missao: 'Reduzam a potência dos motores', acao: 'Aperte E nas MANETES e acerte a sequência de setas' },
  corte:       { nome: 'CHAVES DE CORTE', cor: '#FF5FA2', missao: 'Desliguem o sistema MCAS', acao: 'Em dupla: cada um digita o código que o PARCEIRO lê para ele, e os dois seguram juntos' },
  roda:        { nome: 'RODA MANUAL',     cor: '#3DDC84', missao: 'Girem a roda até o nariz voltar ao normal', acao: 'No círculo da RODA, alterne Q e E bem rápido' },
};
export const ORDER = ['sensores', 'compensador', 'manete', 'corte', 'roda'];
const WEIGHTS = { sensores: 3, compensador: 7, manete: 3, corte: 2, roda: 7 };

export const TUNING = {
  startAlt: 4700,
  mcasFirst: 6, mcasOn: 9, mcasOff: 5, mcasRate: 0.27, mcasGrow: 0.3,
  holdBase: 0.25, holdPer: 0.07, holdMax: 0.5, holdCap: 4.3,
  maneteTime: 6, cutTime: 3, radioTime: 5,
  crank: 0.004, crankCap: 5.8, winHold: 3, staminaDrain: 12, staminaGain: 8,
  greenMin: 4.4, greenMax: 6.6,
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Room {
  constructor(code = 'turma', { training = false } = {}) {
    this.code = code;
    this.training = training;
    this.players = new Map();
    this.admins = new Set();     // admins observam e controlam a partida, mas não jogam
    this.events = [];
    this.evId = 0;
    this.hostId = null;
    this.reset();
  }

  reset() {
    this.s = {
      phase: 'lobby', t: 0, ft: 0, endT: 0,
      alt: TUNING.startAlt, vs: 0, trim: 5.6, speed: 255, throttle: 94, pitch: 0,
      aoaL: 4, aoaR: 4, shaker: false,
      mcasOn: false, mcasTimer: TUNING.mcasFirst, mcasCycle: 0, mcasStrength: 1, penalty: 0,
      diagnosed: false, diagWrong: 0, diagLock: 0,
      maneteProg: 0, maneteDone: false,
      cutProg: [0, 0], switches: [false, false], cutout: false, bothHeld: false, cutPair: [null, null], pairIn: [false, false],
      radioProg: 0, radioDone: false, unlocked: [false, false],
      cutCodes: [1000 + Math.floor(Math.random() * 9000), 1000 + Math.floor(Math.random() * 9000)].map(String),
      wheelAngle: 0, wheelEff: 0.15, cranks: 0, greenTime: 0, minAlt: TUNING.startAlt,
      holders: 0, counts: {}, result: null, reason: null,
    };
    for (const p of this.players.values()) this.resetPlayer(p);
  }
  resetPlayer(p) {
    p.holding = false; p.act = 0; p.lastPress = 0; p.stamina = 100; p.tired = false; p.lastKey = null;
    p.inSub = false; p.mission = null; p.role = null; p.lastFire = 0; p.done = 0;
    const sp = seatPos(p.seat); p.pos = { x: sp.x, z: sp.z, yaw: 0, pitch: 0, seated: true };
  }

  // ---------- jogadores ----------
  addPlayer(id, name) {
    const seat = this.freeSeat();
    const p = { id, seat, ready: false, name: String(name || 'Passageiro').trim().slice(0, 14) || 'Passageiro', stations: [], look: Math.floor(Math.random() * 1000) };
    this.resetPlayer(p);
    this.players.set(id, p);
    if (!this.hostId) this.hostId = id;
    if (this.s.phase !== 'lobby') { this.assignLate(p); const sp = spawnPos(p.seat); Object.assign(p.pos, sp, { seated: false }); }
    this.event(`${p.name} embarcou no avião`, 'info');
    return id;
  }
  removePlayer(id) {
    const p = this.players.get(id);
    this.players.delete(id);
    if (this.hostId === id) { const next = this.players.values().next().value; this.hostId = next ? next.id : null; }
    if (p) this.event(`${p.name} saiu`, 'info');
    if (this.s.turrets) this.s.turrets.forEach(t => { if (t.pid === id) t.pid = null; });
    if (this.s.cutPair && this.s.cutPair.includes(id) && this.players.size && this.s.phase === 'voo') {
      this.s.cutPair = this.s.cutPair.map(x => x === id ? null : x); this.setupPair();
      const np = this.s.cutPair.map(x => this.players.get(x)).filter(Boolean).map(x => x.name);
      this.event(`Nova dupla das CHAVES: ${[...new Set(np)].join(' e ')}`, 'alerta');
    }
    if (!this.players.size) this.reset();
  }
  freeSeat() { const used = new Set([...this.players.values()].map(p => p.seat)); let i = 0; while (used.has(i)) i++; return i; }

  assignStations() {
    const hs = [...this.players.values()];
    const n = hs.length;
    hs.forEach(p => { p.stations = []; });
    this.s.cutPair = [null, null];
    if (!n) return;
    if (n < ORDER.length) { ORDER.forEach((s, i) => hs[i % n].stations.push(s)); return; }
    const ideal = ORDER.map(s => s === 'corte' ? 2 : (n - 2) * WEIGHTS[s] / 20);
    const q = ideal.map((v, i) => ORDER[i] === 'corte' ? 2 : Math.max(1, Math.floor(v)));
    while (q.reduce((a, b) => a + b, 0) < n) { let b = 0, bv = -1e9; ideal.forEach((v, i) => { if (v - q[i] > bv) { bv = v - q[i]; b = i; } }); q[b]++; }
    while (q.reduce((a, b) => a + b, 0) > n) { let b = -1, bv = 1e9; ideal.forEach((v, i) => { if (q[i] > 1 && ORDER[i] !== 'corte' && v - q[i] < bv) { bv = v - q[i]; b = i; } }); if (b < 0) break; q[b]--; }
    const tokens = []; ORDER.forEach((s, i) => { for (let k = 0; k < q[i]; k++) tokens.push(s); });
    for (let i = tokens.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [tokens[i], tokens[j]] = [tokens[j], tokens[i]]; }
    hs.forEach((p, i) => p.stations.push(tokens[i]));
  }
  // dupla das chaves: exatamente 2 pessoas diferentes (no treino, a mesma pessoa faz as duas)
  setupPair() {
    const s = this.s, hs = [...this.players.values()];
    if (!hs.length) { s.cutPair = [null, null]; return; }
    const keep = s.cutPair.filter(id => id && this.players.has(id));
    const pool = [...hs.filter(p => p.stations.includes('corte') && !keep.includes(p.id)), ...hs.filter(p => !p.stations.includes('corte') && !keep.includes(p.id))];
    const pair = [...new Set(keep)];
    while (pair.length < 2 && pool.length) pair.push(pool.shift().id);
    if (pair.length === 1) pair.push(pair[0]);
    s.cutPair = pair;
    for (const id of pair) { const p = this.players.get(id); if (p && !p.stations.includes('corte')) p.stations.push('corte'); }
    for (const p of hs) if (!pair.includes(p.id) && p.stations.includes('corte')) {
      p.stations = p.stations.filter(x => x !== 'corte'); if (!p.stations.length) p.stations.push('compensador');
    }
  }
  assignLate(p) {
    const count = {}; ORDER.forEach(s => count[s] = 0);
    for (const q of this.players.values()) q.stations.forEach(s => count[s]++);
    let best = 'roda', bv = 1e9;
    ORDER.forEach(s => { if (s === 'corte') return; const v = count[s] / WEIGHTS[s]; if (v < bv) { bv = v; best = s; } });
    p.stations = [best];
    if (this.s.cutPair.some(id => !id || !this.players.has(id)) || this.s.cutPair[0] === this.s.cutPair[1]) this.setupPair();
  }

  event(text, kind = 'info') { this.events.push({ id: ++this.evId, text, kind }); if (this.events.length > 8) this.events.shift(); }

  can(p, team) { return p.stations.includes(team) || (team === 'roda' && this.s.cutout); }

  // ---------- ações ----------
  act(pid, a) {
    const p = this.players.get(pid);
    if (!p || !a) return;
    const s = this.s, host = pid === this.hostId && this.admins.size === 0;
    switch (a.type) {
      case 'start': if (host && s.phase === 'lobby') this.start(); return;
      case 'ready': if (s.phase === 'lobby') { p.ready = !!a.on; this.event(`${p.name} ${p.ready ? 'está pronto ✓' : 'não está mais pronto'}`, 'info'); } return;
      case 'restart': if (host && ['vitoria', 'queda', 'salvos', 'afundou'].includes(s.phase)) { this.reset(); for (const q of this.players.values()) q.ready = false; } return;
      case 'skipIntro': if (host && (s.phase === 'decolagem' || s.phase === 'porta')) s.t = 999; return;
      case 'stage2': if (host && (s.phase === 'lobby' || s.phase === 'vitoria')) { if (s.phase === 'lobby') this.assignStations(); this.startStage2(); } return;
      case 'move': {
        const n = v => (typeof v === 'number' && isFinite(v) ? v : 0);
        const lim = s.phase === 'nado' && !p.inSub ? SEA.bounds : 17;
        p.pos = { x: clamp(n(a.x), -lim, lim), z: clamp(n(a.z), -lim, lim), y: clamp(n(a.y), 0, 4), yaw: n(a.yaw), pitch: clamp(n(a.pitch), -1.6, 1.6), seated: !!a.seated, op: typeof a.op === 'string' ? a.op.slice(0, 6) : null };
        if (s.phase === 'nado' && !p.inSub && nearHatch(p.pos)) {
          p.inSub = true; p.pos = { ...subSpawn(this.insideCount()), yaw: 0, pitch: 0, seated: false };
          this.event(`${p.name} entrou no submarino!`, 'bom');
        }
        return;
      }
    }
    if (s.phase === 'sub') return this.act2(p, a);
    if (s.phase !== 'voo') return;
    const zone = zoneAt(p.pos);
    if (a.type === 'hold') { p.holding = !!a.on && !p.tired; if (a.on) p.act = s.ft; return; }
    if (!zone) return;
    p.act = s.ft;
    if (a.type === 'manete' && zone === 'manete' && this.can(p, 'manete') && !s.maneteDone) {
      s.maneteDone = true; this.event(`${p.name} reduziu a potência! A roda manual vai ficar leve.`, 'bom'); return;
    }
    if (a.type === 'radio' && zone === 'radio' && this.can(p, 'sensores') && s.diagnosed && !s.radioDone) {
      if (String(a.text || '').toUpperCase().replace(/[^A-Z]/g, '') === 'MAYDAYMAYDAYMAYDAY') { s.radioDone = true; this.event('MAYDAY enviado! A torre de controle foi avisada.', 'bom'); }
      return;
    }
    if (a.type === 'unlock' && zone === 'chaves' && s.diagnosed) {
      const solo = s.cutPair[0] === s.cutPair[1];
      let i = s.cutPair.indexOf(p.id);
      if (i < 0) return;
      if (solo) i = s.unlocked[0] ? 1 : 0;
      if (String(a.code || '').trim() === s.cutCodes[i]) { if (!s.unlocked[i]) { s.unlocked[i] = true; this.event(`${p.name} destravou a CHAVE ${i + 1}!${s.unlocked[1 - i] ? ' Agora segurem as duas juntas!' : ''}`, 'bom'); } }
      else this.event(`Código errado na CHAVE ${i + 1} (${p.name})!`, 'ruim');
      return;
    }
    if (a.type === 'diagnose' && (zone === 'diagL' || zone === 'diagR') && this.can(p, 'sensores') && !s.diagnosed && s.diagLock <= 0) {
      const v = Number(a.value);
      if (Math.abs(v - s.aoaL) <= 2.5) {
        s.diagnosed = true; s.shaker = false;
        this.event(`${p.name} acertou: o sensor ESQUERDO está com defeito!`, 'bom');
        this.event('As CHAVES DE CORTE foram liberadas!', 'bom');
      } else {
        s.diagWrong++; s.penalty = 1; s.diagLock = 3;
        this.event(`Diagnóstico errado (${p.name})! O MCAS vai empurrar mais forte.`, 'ruim');
      }
      return;
    }
    if (a.type === 'press' && zone === 'roda' && s.cutout && this.can(p, 'roda')) {
      if (s.ft - p.lastPress < 0.07 || a.key === p.lastKey) return;   // precisa alternar Q e E
      p.lastPress = s.ft; p.lastKey = a.key;
      if (s.trim < TUNING.crankCap) s.trim = Math.min(TUNING.crankCap, s.trim + TUNING.crank * s.wheelEff);
      s.wheelAngle += 0.4; s.cranks++;
    }
  }

  start() {
    for (const p of this.players.values()) p.ready = false;
    this.reset();
    this.assignStations();
    this.setupPair();
    this.events = [];
    this.s.phase = 'decolagem'; this.s.t = 0;
    this.event('Bem-vindos ao voo HZ 737. Tudo tranquilo... por enquanto.', 'info');
  }

  // ---------- passo da simulação ----------
  step(dt) {
    const s = this.s;
    s.t += dt;
    if (s.phase === 'lobby') {
      // o jogo começa sozinho quando TODOS da sala apertam "Pronto"
      const ps = [...this.players.values()];
      const all = ps.length > 0 && ps.every(p => p.ready);
      if (all) { s.countdown = (s.countdown ?? 3.99) - dt; if (s.countdown <= 0) { s.countdown = null; this.start(); } }
      else s.countdown = null;
      return;
    }
    if (s.phase === 'decolagem') {
      s.alt = TUNING.startAlt - 900 + Math.min(1, s.t / 9) * 900;
      s.trim = 5.6; s.pitch = 3.5; s.speed = 230 + Math.min(1, s.t / 9) * 25;
      s.aoaL = s.aoaR = 5 + Math.sin(s.t) * 0.4;
      if (s.t >= 9) {
        s.phase = 'voo'; s.t = 0; s.ft = 0; s.alt = TUNING.startAlt; s.shaker = true;
        for (const p of this.players.values()) { Object.assign(p.pos, spawnPos(p.seat), { seated: false }); }
        this.event('FALHA: o sensor de ângulo ESQUERDO enlouqueceu!', 'ruim');
      }
      return;
    }
    if (s.phase === 'porta' || s.phase === 'nado' || s.phase === 'sub' || s.phase === 'salvos' || s.phase === 'afundou') return this.step2(dt);
    if (s.phase === 'queda' && s.endT >= 4.5) { this.startStage2(); return; }
    if (s.phase === 'vitoria' || s.phase === 'queda') {
      s.endT += dt;
      if (s.phase === 'vitoria') { s.trim += (5.6 - s.trim) * dt * 0.5; s.alt += 1500 / 60 * dt; s.pitch = (s.trim - 5) * 3.2 + 4; s.vs = 1500; }
      return;
    }

    // ---- VOO ----
    s.ft += dt;
    if (s.diagLock > 0) s.diagLock -= dt;
    const realAoA = 4 + (s.trim - 5) * 1.1 + Math.sin(s.ft * 1.7) * 0.4;
    s.aoaR = realAoA; s.aoaL = realAoA + 21.5 + Math.sin(s.ft * 3.1) * 0.8;

    // quem está segurando E em cada círculo
    const counts = {};
    for (const p of this.players.values()) {
      const z = p.holding ? zoneAt(p.pos) : null;
      if (z === 'manche' && !s.cutout) {
        p.stamina -= TUNING.staminaDrain * dt;
        if (p.stamina <= 0) { p.stamina = 0; p.tired = true; p.holding = false; continue; }
      } else { p.stamina = Math.min(100, p.stamina + TUNING.staminaGain * dt); if (p.tired && p.stamina >= 40) p.tired = false; }
      if (!p.holding) continue;
      if (z && this.can(p, ZONES[z].team)) counts[z] = (counts[z] || 0) + 1;
    }
    s.counts = counts;

    // MCAS
    if (!s.cutout) {
      s.mcasTimer -= dt;
      if (s.mcasTimer <= 0) {
        if (s.mcasOn) { s.mcasOn = false; s.mcasTimer = TUNING.mcasOff; }
        else {
          s.mcasOn = true; s.mcasTimer = TUNING.mcasOn; s.mcasCycle++;
          s.mcasStrength = 1 + TUNING.mcasGrow * (s.mcasCycle - 1) + (s.penalty > 0 ? 0.5 : 0);
          if (s.penalty > 0) s.penalty--;
          this.event(s.mcasCycle === 1 ? 'MCAS ATIVOU: o nariz está sendo empurrado para baixo!' : `MCAS ativou de novo (vez nº ${s.mcasCycle})`, 'alerta');
        }
      }
      if (s.mcasOn) s.trim -= TUNING.mcasRate * s.mcasStrength * dt;
    } else s.mcasOn = false;

    // MANCHE: quanto mais gente segurando, mais forte
    const h = counts.manche || 0;
    s.holders = h;
    if (!s.cutout && h > 0 && s.trim < TUNING.holdCap) s.trim = Math.min(TUNING.holdCap, s.trim + Math.min(TUNING.holdMax, TUNING.holdBase + TUNING.holdPer * (h - 1)) * dt);
    if (this.training && !s.cutout && s.trim < 5.4) s.trim += 0.17 * dt;

    // MANETES: segurar E até a barra encher

    s.throttle += ((s.maneteDone ? 62 : 94) - s.throttle) * Math.min(1, dt * 2);

    // CHAVES DE CORTE: as duas precisam ser seguradas AO MESMO TEMPO (liberadas após o diagnóstico)
    // a dupla precisa estar JUNTA no painel e segurando ao mesmo tempo
    const pp = s.cutPair.map(id => this.players.get(id));
    s.pairIn = pp.map(p => !!p && zoneAt(p.pos) === 'chaves');
    s.bothHeld = pp.every(p => p && p.holding && zoneAt(p.pos) === 'chaves');
    if (s.diagnosed && !s.cutout && s.unlocked[0] && s.unlocked[1]) {
      const p0 = s.cutProg[0];
      if (s.bothHeld) { s.cutProg[0] += dt; s.cutProg[1] = s.cutProg[0]; }
      else { s.cutProg[0] = Math.max(0, s.cutProg[0] - dt * 1.5); s.cutProg[1] = s.cutProg[0]; }
      if (p0 === 0 && s.cutProg[0] > 0) this.event('As duas chaves estão sendo seguradas juntas!', 'info');
      if (s.cutProg[0] >= TUNING.cutTime) { s.switches = [true, true]; }
    }
    // RÁDIO: avisar a torre (depois do diagnóstico)

    if (!s.cutout && s.switches[0] && s.switches[1]) {
      s.cutout = true;
      this.event('MCAS DESLIGADO! Agora TODOS para a RODA MANUAL!', 'bom');
    }

    // sem reduzir a potência, o avião rápido demais força o nariz para baixo
    if (s.cutout && !s.maneteDone) s.trim -= 0.06 * dt;
    s.wheelEff = s.maneteDone ? 1 : 0.15;
    s.trim = clamp(s.trim, 0, 9.5);

    // física simplificada
    s.pitch = (s.trim - 5) * 3.2;
    const target = 150 + s.throttle * 2.3 - s.pitch * 5.5;
    s.speed += (target - s.speed) * Math.min(1, dt * 0.35);
    s.vs += ((s.trim - 5) * 1250 - s.vs) * Math.min(1, dt * 1.2);
    s.alt = Math.min(9000, s.alt + s.vs / 60 * dt);
    s.minAlt = Math.min(s.minAlt, s.alt);

    const ok = s.cutout && s.maneteDone && s.radioDone && s.trim >= TUNING.greenMin;
    s.greenTime = ok ? s.greenTime + dt : 0;
    if (s.greenTime >= TUNING.winHold) { s.phase = 'vitoria'; s.endT = 0; s.result = 'vitoria'; this.event('MISSÃO CUMPRIDA! O avião está estável.', 'bom'); return; }
    if (s.alt <= 0) { s.alt = 0; s.phase = 'queda'; s.endT = 0; s.result = 'queda'; s.reason = this.crashReason(); this.event('O avião caiu no mar!', 'ruim'); }
  }

  crashReason() {
    const s = this.s;
    if (!s.diagnosed) return { titulo: 'Ninguém descobriu qual sensor estava com defeito.', caso: 'Sem diagnóstico, as chaves de corte nunca foram liberadas. O perigo existia, mas não foi identificado.' };
    if (!s.cutout) return { titulo: 'O MCAS nunca foi desligado.', caso: 'Foi o que aconteceu no Lion Air 610: as chaves de corte não foram usadas e o MCAS continuou empurrando o nariz para baixo.' };
    if (!s.maneteDone) return { titulo: 'A potência continuou alta demais.', caso: 'Como no Ethiopian 302: com o avião rápido demais, a roda manual ficou pesada e quase impossível de girar.' };
    if (!s.radioDone) return { titulo: 'Ninguém avisou a torre de controle pelo rádio.', caso: 'Em uma emergência, comunicar o problema faz parte do tratamento do risco: sem o MAYDAY, ninguém em terra pode ajudar.' };
    return { titulo: 'Faltou tempo para girar a roda.', caso: 'Cada segundo conta: quanto antes o risco é tratado, maior a chance de salvar o voo.' };
  }

  // ================= ADMIN =================
  adminAct(a) {
    const s = this.s;
    if (!a) return;
    switch (a.type) {
      case 'start': if (s.phase === 'lobby' && this.players.size) this.start(); break;
      case 'skipIntro': if (s.phase === 'decolagem' || s.phase === 'porta') s.t = 999; break;
      case 'stage2': if (['lobby', 'voo', 'vitoria'].includes(s.phase) && this.players.size) { if (s.phase === 'lobby') this.assignStations(); this.startStage2(); } break;
      case 'skipNado': if (s.phase === 'nado') this.enterSub(); break;
      case 'restart': if (s.phase !== 'lobby') { this.reset(); for (const q of this.players.values()) q.ready = false; } break;
    }
  }

  // ================= ETAPA 2 =================
  insideCount() { let n = 0; for (const p of this.players.values()) if (p.inSub) n++; return n; }
  startStage2() {
    const s = this.s;
    s.phase = 'porta'; s.t = 0; s.endT = 0;
    let i = 0;
    for (const p of this.players.values()) {
      p.holding = false; p.inSub = false; p.mission = null; p.role = null; p.done = 0;
      p.pos = { ...swimSpawn(i++), yaw: -Math.PI / 2 - 0.35, pitch: 0, seated: false };
    }
    Object.assign(s, { t2: 0, nadoT: 0, hits: { mega: 0, orca: 0 }, hitsMax: 4, repairs: 0, repairTarget: 6, missiles: [], misId: 0,
      turrets: [{ pid: null, ammo: 3 }, { pid: null, ammo: 3 }], cre: {}, s2result: null });
    for (const k of Object.keys(CREATURES)) s.cre[k] = { hp: 100, next: CREATURES[k].first * (this.training ? 1.5 : 1), lastHit: null, dead: false, deadT: 0 };
    this.event('O avião caiu no mar! A porta está abrindo…', 'alerta');
  }
  enterSub() {
    const s = this.s;
    s.phase = 'sub'; s.t = 0; s.t2 = 0;
    const ps = [...this.players.values()];
    let i = 0;
    for (const p of ps) { if (!p.inSub) { p.inSub = true; p.pos = { ...subSpawn(i), yaw: 0, pitch: 0, seated: false }; } i++; }
    // 2 defensores (no treino, a mesma pessoa faz tudo)
    const order = [...ps].sort(() => Math.random() - 0.5);
    order.forEach((p, k) => { p.role = k < 2 && ps.length > 2 ? 'defensor' : 'reparo'; });
    if (ps.length <= 2) ps.forEach(p => { p.role = 'ambos'; });
    const rep = ps.filter(p => p.role !== 'defensor').length;
    s.repairTarget = Math.max(this.training ? 5 : 8, Math.min(60, Math.round(rep * 3)));
    for (const p of ps) if (p.role !== 'defensor') this.newMission(p);
    this.event('Todos no submarino! Consertem tudo antes que o casco quebre!', 'alerta');
  }
  newMission(p) {
    const prev = p.mission && p.mission.station;
    const opts = REPAIRS.filter(r => r.id !== prev);
    const r = opts[Math.floor(Math.random() * opts.length)];
    p.mission = { station: r.id, ...makeTask(r.tipo) };
  }
  act2(p, a) {
    const s = this.s;
    if (a.type === 'repair') {
      if (!p.mission || p.mission.station !== a.station || stationAt(p.pos) !== a.station) return;
      if (String(a.answer || '').toUpperCase().replace(/\s/g, '') !== p.mission.alvo.toUpperCase()) return;
      s.repairs++; p.done++;
      const pct = s.repairs / s.repairTarget;
      for (const m of [0.25, 0.5, 0.75]) if (pct >= m && (s.repairs - 1) / s.repairTarget < m) this.event(`Conserto em ${Math.round(m * 100)}%!`, 'bom');
      this.newMission(p);
      return;
    }
    if (a.type === 'turret') {
      const i = a.idx === 1 ? 1 : 0, t = s.turrets[i];
      if (a.on) { if (!t.pid && turretAt(p.pos) === i && !s.turrets.some(q => q.pid === p.id)) t.pid = p.id; }
      else if (t.pid === p.id) t.pid = null;
      return;
    }
    const ti = s.turrets.findIndex(t => t.pid === p.id);
    if (ti < 0) return;
    const t = s.turrets[ti];
    if (a.type === 'fire') {
      if (t.ammo <= 0 || s.t2 - p.lastFire < 0.5) return;
      p.lastFire = s.t2; t.ammo--;
      const target = a.target in s.cre && !s.cre[a.target].dead ? a.target : null;
      s.missiles.push({ id: ++s.misId, turret: ti, target, t0: s.t2, dir: a.dir || null, applied: false });
    }
    if (a.type === 'reload') {
      const w = String(a.word || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
      if (w === 'recarregar') { t.ammo = 3; this.event(`${p.name} recarregou a ${ti ? 'TORRETA 2' : 'TORRETA 1'}: 3 mísseis!`, 'info'); }
    }
  }
  step2(dt) {
    const s = this.s;
    if (s.phase === 'porta') { if (s.t >= 7) { s.phase = 'nado'; s.t = 0; s.nadoT = 0; this.event('Nadem até o SUBMARINO! Sigam a luz.', 'alerta'); } return; }
    if (s.phase === 'salvos' || s.phase === 'afundou') { s.endT += dt; return; }
    if (s.phase === 'nado') {
      s.nadoT += dt;
      const n = this.players.size, inside = this.insideCount();
      s.inside = inside; s.total = n;
      if ((n && inside >= n) || s.nadoT >= 75) this.enterSub();
      return;
    }
    // ---- dentro do submarino ----
    s.t2 += dt;
    const slow = this.training ? 0.4 : 1;
    for (const [k, c] of Object.entries(s.cre)) {
      if (c.dead) continue;
      c.next -= dt * slow;
      if (c.next <= 0) {
        // golpe forte: derruba todo mundo e desfaz consertos
        s.hits[k] = Math.min(s.hitsMax, s.hits[k] + 1); c.lastHit = s.t2; s.lastBlow = s.t2; s.blowBy = k;
        const lost = Math.min(s.repairs, 3); s.repairs -= lost;
        const [a, b] = CREATURES[k].interval; c.next = a + Math.random() * (b - a);
        this.event(`${CREATURES[k].nome} ACERTOU! Golpe ${s.hits[k]}/4${lost ? ` · ${lost} consertos perdidos` : ''}`, 'ruim');
        if (s.hits.mega >= s.hitsMax && s.hits.orca >= s.hitsMax) { s.phase = 'afundou'; s.endT = 0; s.s2result = 'afundou'; this.event('O casco quebrou…', 'ruim'); return; }
      }
    }
    for (const m of s.missiles) {
      if (!m.applied && s.t2 - m.t0 >= 0.7) {
        m.applied = true;
        const c = m.target && s.cre[m.target];
        if (c && !c.dead) {
          c.hp = Math.max(0, c.hp - 10);
          if (c.next < 3) c.lastHit = s.t2;       // empurrada para trás no meio da investida
          c.next += 2;
          if (c.hp <= 0) { c.dead = true; c.deadT = s.t2; this.event(`${CREATURES[m.target].nome} DERROTADO!`, 'bom'); }
        }
      }
    }
    s.missiles = s.missiles.filter(m => s.t2 - m.t0 < 1.2);
    if (s.repairs >= s.repairTarget) { s.phase = 'salvos'; s.endT = 0; s.s2result = 'salvos'; this.event('SUBMARINO CONSERTADO! Subindo para a superfície!', 'bom'); }
  }

  snapshot() {
    return {
      s: this.s, hostId: this.admins.size ? null : this.hostId, admin: this.admins.size > 0,
      players: [...this.players.values()].map(p => ({ id: p.id, name: p.name, ready: !!p.ready, seat: p.seat, stations: p.stations, holding: p.holding, act: p.act, look: p.look, pos: p.pos, stamina: Math.round(p.stamina || 0), tired: !!p.tired,
        inSub: p.inSub, mission: p.mission, role: p.role, done: p.done })),
      events: this.events,
    };
  }
}
