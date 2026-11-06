// Planta do interior (compartilhada por servidor e navegador). Metros.
// Interior AMPLIADO para caber a turma toda: 11 m de largura x 32 m de comprimento.
// Eixos: frente do avião para +X, cima +Y, lado direito +Z.
export const CAB = {
  RZ: 6.0, RY: 4.2, C: 1.5,          // elipse da fuselagem (meia-largura, meia-altura, altura do centro)
  xBack: -16, xFront: 16,
  seatRows: 10, seatX0: 13.5, seatPitch: -2.9, seatZ: [-4.75, -4.05, 4.05, 4.75],
};

// Estações: cada uma é um CÍRCULO no chão. Entrou no círculo, usa com E.
export const ZONES = {
  diagL:    { x: 12.0, z: -2.6, r: 1.7, team: 'sensores', nome: 'SENSOR ESQUERDO' },
  diagR:    { x: 12.0, z: 2.6, r: 1.7, team: 'sensores', nome: 'SENSOR DIREITO' },
  manche:   { x: 5.5, z: -2.6, r: 2.4, team: 'compensador', nome: 'MANCHE' },
  manete:   { x: 5.5, z: 2.8, r: 1.9, team: 'manete', nome: 'MANETES' },
  radio:    { x: 0.5, z: 2.9, r: 1.7, team: 'sensores', nome: 'RÁDIO' },
  cut0:     { x: -2.5, z: -2.8, r: 1.7, team: 'corte', nome: 'CHAVE 1' },
  cut1:     { x: -7.5, z: 2.8, r: 1.7, team: 'corte', nome: 'CHAVE 2' },
  roda:     { x: -12.2, z: 0, r: 3.4, team: 'roda', nome: 'RODA MANUAL' },
};

export function seatPos(i) {
  const r = Math.floor(i / 4) % CAB.seatRows, c = i % 4;
  return { x: CAB.seatX0 + r * CAB.seatPitch, z: CAB.seatZ[c] };
}
export function spawnPos(i) {     // onde cada um fica em pé quando a crise começa
  const s = seatPos(i);
  return { x: s.x, z: s.z > 0 ? 2.9 : -2.9 };
}

export function inZone(p, key, extra = 0.4) {
  const z = ZONES[key]; if (!p || !z) return false;
  return Math.hypot(p.x - z.x, p.z - z.z) <= z.r + extra;
}
export function zoneAt(p) {
  for (const [k, z] of Object.entries(ZONES)) if (Math.hypot(p.x - z.x, p.z - z.z) <= z.r) return k;
  return null;
}

export function halfWidth() { return 3.35; }   // faixa central livre (as poltronas ficam nas laterais)
export function collide(p) {
  p.x = Math.max(CAB.xBack + 0.8, Math.min(CAB.xFront - 0.8, p.x));
  p.z = Math.max(-halfWidth(), Math.min(halfWidth(), p.z));
  return p;
}
