// Etapa 2 — dados compartilhados (servidor e navegador): mar, submarino, estações e criaturas.

// ---------- no mar (superfície) ----------
// Avião boiando com o nariz para +X; porta dianteira esquerda em (13.4, -2).
export const SEA = {
  door: { x: 13.4, z: -2.2 },
  sub: { x: 30, z: -50 },         // submarino ~48 m da porta
  hatchR: 4.5,
  bounds: 140,
};
export function swimSpawn(i) {
  const row = Math.floor(i / 6), col = i % 6;
  return { x: SEA.door.x - 3 + col * 1.3, z: SEA.door.z - 5 - row * 1.4 };
}
export function nearHatch(p) { return Math.hypot(p.x - SEA.sub.x, p.z - SEA.sub.z) <= SEA.hatchR; }

// ---------- dentro do submarino: 2 andares ----------
// Andar de baixo y=0, andar de cima y=UP. Escada (rampa) em x de -4 a 0, z de -3.3 a -1.7:
// sobe andando no sentido +X.
export const UP = 3.4;
export const SUBIN = { x0: -12, x1: 12 };
export const RAMP = { x0: -4, x1: 0, z0: -3.3, z1: -1.7 };
export const REPAIRS = [
  { id: 'motor',    nome: 'MOTOR',         x: -10.3, z: 0,    y: 0,  tipo: 'setas' },
  { id: 'bomba',    nome: 'BOMBA D’ÁGUA',  x: -7,    z: 2.4,  y: 0,  tipo: 'setas' },
  { id: 'bateria',  nome: 'BATERIA',       x: 3,     z: -2.4, y: 0,  tipo: 'codigo' },
  { id: 'leme',     nome: 'LEME',          x: 3,     z: 2.4,  y: 0,  tipo: 'codigo' },
  { id: 'casco',    nome: 'CASCO',         x: 8,     z: 0,    y: 0,  tipo: 'codigo' },
  { id: 'sonar',    nome: 'SONAR',         x: -9,    z: 0,    y: UP, tipo: 'codigo' },
  { id: 'oxigenio', nome: 'OXIGÊNIO',      x: -3,    z: 3.0,  y: UP, tipo: 'setas' },
  { id: 'eletrica', nome: 'ELÉTRICA',      x: 4,     z: -3.0, y: UP, tipo: 'setas' },
];
export const REPAIR_R = 1.3;
export const TURRETS = [
  { nome: 'TORRETA 1', x: 10.4, z: -2.0, y: UP, side: -1 },
  { nome: 'TORRETA 2', x: 10.4, z: 2.0, y: UP, side: 1 },
];
export const TURRET_R = 1.0;
export const STAIRS = { [0]: { x: -4.7, z: -2.5, nome: 'ESCADA (subir)' }, [UP]: { x: 0.7, z: -2.5, nome: 'ESCADA (descer)' } };
export function subSpawn(i) { return { x: 1 + (i % 5) * 0.9, z: 0.4 + Math.floor(i / 5) % 4 * 0.7, y: UP }; }
const level = p => ((p.y || 0) > UP / 2 ? UP : 0);
export function levelOf(p) { return level(p); }
export function stationAt(p) {
  for (const r of REPAIRS) if (r.y === level(p) && Math.hypot(p.x - r.x, p.z - r.z) <= REPAIR_R) return r.id;
  return null;
}
export function turretAt(p) {
  for (let i = 0; i < TURRETS.length; i++) if (level(p) === UP && Math.hypot(p.x - TURRETS[i].x, p.z - TURRETS[i].z) <= TURRET_R) return i;
  return -1;
}
const inRamp = p => p.x >= RAMP.x0 && p.x <= RAMP.x1 && p.z >= RAMP.z0 && p.z <= RAMP.z1;
// move o jogador com paredes, escada e corrimão. prev = posição antes do movimento.
export function collideSub(p, prev) {
  const was = prev ? inRamp(prev) : inRamp(p);
  if (inRamp(p) && !was && prev) {
    const ok = ((prev.y || 0) < 0.3 && prev.x <= RAMP.x0 + 0.05) || ((prev.y || 0) > UP - 0.3 && prev.x >= RAMP.x1 - 0.05);
    if (!ok) { p.x = prev.x; p.z = prev.z; }
  }
  if (inRamp(p)) {
    p.y = Math.max(0, Math.min(UP, (p.x - RAMP.x0) / (RAMP.x1 - RAMP.x0) * UP));
    p.z = Math.max(RAMP.z0 + 0.25, Math.min(RAMP.z1 - 0.25, p.z));
  } else p.y = level(p);
  const hw = p.y > UP / 2 ? 4.0 : 3.2;
  p.x = Math.max(SUBIN.x0 + 0.6, Math.min(SUBIN.x1 - 0.6, p.x));
  p.z = Math.max(-hw, Math.min(hw, p.z));
  return p;
}

// códigos e sequências das missões
const WORDS = ['VALVULA', 'PRESSAO', 'BOMBA', 'OXIGENIO', 'CABO', 'MOTOR', 'SONAR', 'LEME', 'CASCO', 'FUSIVEL', 'TURBINA', 'PISTAO'];
export function makeTask(tipo) {
  const r = n => Math.floor(Math.random() * n);
  if (tipo === 'codigo') return { tipo, alvo: `${WORDS[r(WORDS.length)]}${10 + r(90)}` };
  const arrows = ['↑', '↓', '←', '→'];
  return { tipo, alvo: Array.from({ length: 6 }, () => arrows[r(4)]).join('') };
}

// ---------- criaturas (debaixo d'água, em volta do submarino na origem) ----------
export const CREATURES = {
  mega: { nome: 'MEGALODON', R: 22, w: 0.32, y: -1, ph: 0, hitR: 4.5, interval: [9, 12], first: 10 },
  orca: { nome: 'ORCA', R: 17, w: -0.42, y: 1.5, ph: 2.5, hitR: 3.4, interval: [10, 13], first: 14 },
};
export const CHARGE = 3;     // segundos de investida antes do golpe
const ease = k => k * k * (3 - 2 * k);
// posição e direção da criatura no tempo T (segundos da etapa)
export function creaturePos(kind, c, T) {
  const d = CREATURES[kind];
  const a = T * d.w + d.ph;
  const cx = Math.cos(a) * d.R, cz = Math.sin(a) * d.R;
  let x = cx, z = cz, y = d.y + Math.sin(T * 0.7 + d.ph) * 1.5;
  let hx = -Math.sin(a) * Math.sign(d.w), hz = Math.cos(a) * Math.sign(d.w);   // tangente
  const hull = (px, pz) => { const l = Math.hypot(px, pz) || 1; return [px / l * 5.5, pz / l * 3.6]; };
  if (c && !c.dead) {
    if (c.next != null && c.next < CHARGE) {        // investida
      const k = ease(1 - Math.max(0, c.next) / CHARGE);
      const [tx, tz] = hull(cx, cz);
      x = cx + (tx - cx) * k; z = cz + (tz - cz) * k; y = y * (1 - k);
      hx = tx - cx; hz = tz - cz;
    } else if (c.lastHit != null && T - c.lastHit < 2.5) {   // recuo depois do golpe
      const k = ease(1 - (T - c.lastHit) / 2.5);
      const [tx, tz] = hull(cx, cz);
      x = cx + (tx - cx) * k; z = cz + (tz - cz) * k;
    }
  }
  if (c && c.dead) { y -= Math.min(40, (T - c.deadT) * 4); }
  const hl = Math.hypot(hx, hz) || 1;
  return { x, y, z, yaw: Math.atan2(-hz / hl, hx / hl) };
}
// barbatanas na superfície durante o nado (só ameaça visual)
export function finPos(kind, T) {
  const R = kind === 'mega' ? 26 : 20, w = kind === 'mega' ? 0.18 : -0.24, ph = kind === 'mega' ? 0 : 2;
  const cx = (SEA.door.x + SEA.sub.x) / 2, cz = (SEA.door.z + SEA.sub.z) / 2;
  const a = T * w + ph;
  return { x: cx + Math.cos(a) * R, z: cz + Math.sin(a) * R * 1.2, yaw: Math.atan2(-Math.cos(a) * Math.sign(w), -Math.sin(a) * Math.sign(w)) };
}
