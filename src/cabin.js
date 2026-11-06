// Interior AMPLIADO do avião em primeira pessoa (11 m x 32 m), com o centro livre
// e as estações marcadas por círculos coloridos no chão.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { STATIONS } from './sim.js';
import { CAB, ZONES, seatPos } from './layout.js';

const { RZ, RY, C, xBack, xFront } = CAB;
export const SKINS = ['#F2C9A5', '#E0AC83', '#C68A5E', '#8D5A3B', '#F5D7BF', '#A86F4C'];
export const HAIRS = ['#2B1E16', '#5A3A22', '#1A1A1A', '#A8652E', '#E3C27A', '#3A2A1E'];
const lerp = THREE.MathUtils.lerp;

function canvasTex(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { c, g: c.getContext('2d'), t };
}
function gradientTexture(stops) {
  const { g, t } = canvasTex(4, 512); const gr = g.createLinearGradient(0, 0, 0, 512);
  stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, 4, 512); return t;
}
function textSprite(text, bg, size = 0.22) {
  const { g, t } = canvasTex(512, 128);
  g.fillStyle = bg; g.beginPath(); g.roundRect(6, 10, 500, 108, 54); g.fill();
  g.fillStyle = '#0A1226'; g.font = '900 54px Rubik, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 256, 66, 460);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, toneMapped: false, sizeAttenuation: false, depthTest: false }));
  sp.renderOrder = 20; sp.scale.set(size, size / 4, 1);
  return sp;
}
export function labelTexture(name, color) {
  const { g, t } = canvasTex(512, 128);
  g.font = '700 56px Rubik, Arial, sans-serif';
  const w = Math.min(500, g.measureText(name).width + 96), x = (512 - w) / 2;
  g.fillStyle = 'rgba(10,18,38,0.85)'; g.beginPath(); g.roundRect(x, 16, w, 96, 48); g.fill();
  g.fillStyle = color; g.beginPath(); g.arc(x + 46, 64, 18, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(name, x + 76, 66, w - 90);
  return t;
}

function shellGeometry(x0, x1, na = 64) {
  const pos = [], idx = [];
  for (const x of [x0, x1]) for (let j = 0; j <= na; j++) { const th = (j / na) * Math.PI * 2; pos.push(x, C + RY * Math.cos(th), RZ * Math.sin(th)); }
  for (let j = 0; j < na; j++) { const a = j, b = j + na + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function seatModel(m) {
  const s = new THREE.Group();
  const base = new THREE.Mesh(new RoundedBoxGeometry(0.55, 0.15, 0.62, 2, 0.05), m.seat); base.position.set(0.02, 0.46, 0); s.add(base);
  const back = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.82, 0.62, 2, 0.06), m.seat); back.position.set(-0.28, 0.92, 0); back.rotation.z = -0.13; s.add(back);
  const head = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.2, 0.54, 2, 0.05), m.headrest); head.position.set(-0.34, 1.26, 0); head.rotation.z = -0.13; s.add(head);
  const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.5), m.metal); leg.position.y = 0.2; s.add(leg);
  return s;
}

export function avatar(color, skin, hair) {
  const a = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
  const skinM = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.7 });
  const hairM = new THREE.MeshStandardMaterial({ color: hair, roughness: 0.8 });
  const pants = new THREE.MeshStandardMaterial({ color: '#2E3A55', roughness: 0.8 });
  const dark = new THREE.MeshBasicMaterial({ color: '#141A26' });
  const hips = new THREE.Group(); hips.position.y = 0.9; a.add(hips);
  const legs = [];
  for (const z of [-0.11, 0.11]) {
    const lg = new THREE.Group(); lg.position.z = z; hips.add(lg);
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.66, 4, 8), pants); m.position.y = -0.42; lg.add(m);
    const shoe = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.08, 0.12, 1, 0.03), dark); shoe.position.set(0.05, -0.86, 0); lg.add(shoe);
    legs.push(lg);
  }
  const spine = new THREE.Group(); hips.add(spine);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.36, 6, 12), body); torso.position.y = 0.32; torso.scale.z = 1.25; spine.add(torso);
  const headG = new THREE.Group(); headG.position.y = 0.78; spine.add(headG);
  headG.add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 14), skinM));
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.158, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), hairM); cap.rotation.z = 0.35; cap.position.x = -0.015; headG.add(cap);
  for (const z of [-0.055, 0.055]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), dark); e.position.set(0.138, 0.02, z); headG.add(e); }
  const arms = [];
  for (const z of [-0.27, 0.27]) {
    const sh = new THREE.Group(); sh.position.set(0, 0.56, z); spine.add(sh);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.48, 4, 8), body); arm.position.y = -0.28; sh.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), skinM); hand.position.y = -0.58; sh.add(hand);
    arms.push(sh);
  }
  a.userData = { hips, spine, headG, arms, legs, body, phase: Math.random() * 10, walk: 0 };
  return a;
}

export function createCabin() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0E1A33');
  scene.add(new THREE.HemisphereLight('#fff6ea', '#5a6a90', 1.6));
  const key = new THREE.DirectionalLight('#ffffff', 0.8); key.position.set(3, 10, 4); scene.add(key);
  const alarm = new THREE.PointLight('#ff2a2a', 0, 30, 1.2); alarm.position.set(0, 4.5, 0); scene.add(alarm);

  const winTex = gradientTexture([[0, '#5FA8F0'], [0.42, '#BFE1FF'], [0.5, '#EAF4FF'], [0.52, '#3F93BF'], [1, '#0B3E63']]);
  winTex.wrapT = THREE.ClampToEdgeWrapping; winTex.repeat.set(1, 0.32);
  const m = {
    shell: new THREE.MeshStandardMaterial({ color: '#EEF1F6', roughness: 0.85, side: THREE.BackSide }),
    wall: new THREE.MeshStandardMaterial({ color: '#E2E7F0', roughness: 0.8 }),
    floor: new THREE.MeshStandardMaterial({ color: '#24365F', roughness: 0.95 }),
    center: new THREE.MeshStandardMaterial({ color: '#2F4679', roughness: 0.95 }),
    seat: new THREE.MeshStandardMaterial({ color: '#1F3263', roughness: 0.7 }),
    headrest: new THREE.MeshStandardMaterial({ color: '#FF8A2B', roughness: 0.6 }),
    bin: new THREE.MeshStandardMaterial({ color: '#F7F8FB', roughness: 0.5 }),
    panel: new THREE.MeshStandardMaterial({ color: '#2B3550', roughness: 0.6 }),
    dark: new THREE.MeshStandardMaterial({ color: '#1A1F2B', roughness: 0.5 }),
    metal: new THREE.MeshStandardMaterial({ color: '#B8BEC8', roughness: 0.3, metalness: 0.8 }),
    white: new THREE.MeshStandardMaterial({ color: '#F4F6FA', roughness: 0.4 }),
    red: new THREE.MeshStandardMaterial({ color: '#E23B3B', roughness: 0.45 }),
    green: new THREE.MeshStandardMaterial({ color: '#3DDC84', emissive: '#3DDC84', emissiveIntensity: 0.5 }),
    strip: new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: '#fff3d6', emissiveIntensity: 1.3 }),
    window: new THREE.MeshBasicMaterial({ map: winTex, toneMapped: false }),
  };

  const root = new THREE.Group(); scene.add(root);

  // ---- estrutura ----
  root.add(new THREE.Mesh(shellGeometry(xBack, xFront), m.shell));
  for (const [x, ry] of [[xFront, -Math.PI / 2], [xBack, Math.PI / 2]]) {
    const w = new THREE.Mesh(new THREE.CircleGeometry(1, 64), m.wall); w.scale.set(RZ, RY, 1);
    w.position.set(x, C, 0); w.rotation.y = ry; root.add(w);
  }
  const fw = 2 * RZ * Math.sqrt(1 - (C / RY) ** 2);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(xFront - xBack, 0.1, fw), m.floor); floor.position.y = -0.05; root.add(floor);
  const center = new THREE.Mesh(new THREE.BoxGeometry(xFront - xBack - 1, 0.01, 7.0), m.center); center.position.y = 0.006; root.add(center);
  for (const sd of [1, -1]) {
    const bin = new THREE.Mesh(new RoundedBoxGeometry(xFront - xBack - 1, 0.6, 1.3, 3, 0.12), m.bin);
    bin.position.set(0, 3.25, sd * 4.75); bin.rotation.x = sd * 0.3; root.add(bin);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(xFront - xBack - 1.2, 0.05, 0.16), m.strip); strip.position.set(0, 2.9, sd * 4.05); root.add(strip);
  }
  for (const z of [-1.2, 1.2]) { const s = new THREE.Mesh(new THREE.BoxGeometry(xFront - xBack - 2, 0.05, 0.3), m.strip); s.position.set(0, 5.55, z); root.add(s); }
  // janelas e poltronas nas laterais
  for (let r = 0; r < CAB.seatRows; r++) {
    const x = CAB.seatX0 + r * CAB.seatPitch;
    for (const sd of [1, -1]) {
      const w = new THREE.Mesh(new THREE.CircleGeometry(0.24, 28), m.window); w.scale.set(1, 1.4, 1);
      w.position.set(x + 0.2, 1.45, sd * (RZ * Math.sqrt(1 - ((1.45 - C) / RY) ** 2) - 0.05)); w.rotation.y = sd > 0 ? Math.PI : 0; root.add(w);
    }
  }
  for (let i = 0; i < CAB.seatRows * 4; i++) { const p = seatPos(i); const s = seatModel(m); s.position.set(p.x, 0, p.z); root.add(s); }

  // ---- telão dos sensores (parede da frente) ----
  const diag = canvasTex(1400, 600);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(7.0, 3.0), new THREE.MeshBasicMaterial({ map: diag.t, toneMapped: false }));
  screen.position.set(xFront - 0.11, 3.0, 0); screen.rotation.y = -Math.PI / 2; root.add(screen);
  const frame = new THREE.Mesh(new RoundedBoxGeometry(0.08, 3.25, 7.25, 2, 0.05), m.dark); frame.position.set(xFront - 0.03, 3.0, 0); root.add(frame);
  // colunas dos sensores (uma em cada círculo)
  const pillars = {};
  for (const k of ['diagL', 'diagR']) {
    const z = ZONES[k]; const col = STATIONS.sensores.cor;
    const p = new THREE.Mesh(new RoundedBoxGeometry(0.5, 1.2, 0.9, 3, 0.1), m.panel); p.position.set(z.x + 1.2, 0.6, z.z); root.add(p);
    const pt = canvasTex(256, 200);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.62), new THREE.MeshBasicMaterial({ map: pt.t, toneMapped: false }));
    face.position.set(z.x + 0.94, 0.85, z.z); face.rotation.y = -Math.PI / 2; face.rotateX(-0.3); root.add(face);
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.08, 24), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.5 }));
    btn.position.set(z.x + 1.2, 1.24, z.z); root.add(btn);
    pillars[k] = { pt, btn };
  }

  // ---- manche gigante (compensador) ----
  const mz = ZONES.manche;
  const yoke = new THREE.Group(); yoke.position.set(mz.x + 1.4, 0, mz.z); root.add(yoke);
  const ybase = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.3, 1.4, 3, 0.1), m.panel); ybase.position.y = 0.15; yoke.add(ybase);
  const col = new THREE.Group(); col.position.y = 0.3; yoke.add(col);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.3, 16), m.dark); tube.position.y = 0.65; col.add(tube);
  const wheelY = new THREE.Group(); wheelY.position.y = 1.35; col.add(wheelY);
  const arc = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 12, 32, Math.PI), m.dark); arc.rotation.set(0, Math.PI / 2, Math.PI); wheelY.add(arc);
  for (const z of [-0.42, 0.42]) { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.4, 12), new THREE.MeshStandardMaterial({ color: STATIONS.compensador.cor })); h.position.set(0, 0.15, z); wheelY.add(h); }

  // ---- manetes gigantes ----
  const tz = ZONES.manete;
  const quad = new THREE.Mesh(new RoundedBoxGeometry(1.4, 0.9, 1.1, 3, 0.12), m.panel); quad.position.set(tz.x + 1.3, 0.45, tz.z); root.add(quad);
  const levers = [];
  for (const z of [-0.25, 0.25]) {
    const lv = new THREE.Group(); lv.position.set(tz.x + 1.3, 0.9, tz.z + z); root.add(lv);
    const rod = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.75, 0.07), m.metal); rod.position.y = 0.37; lv.add(rod);
    const knob = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.18, 0.28, 2, 0.05), new THREE.MeshStandardMaterial({ color: STATIONS.manete.cor })); knob.position.y = 0.78; lv.add(knob);
    levers.push(lv);
  }

  // ---- chaves de corte gigantes ----
  const switches = [];
  for (const i of [0, 1]) {
    const z = ZONES['cut' + i];
    const g = new THREE.Group(); g.position.set(z.x + (i === 0 ? 1.1 : 1.1), 0, z.z); root.add(g);
    const ped = new THREE.Mesh(new RoundedBoxGeometry(0.8, 1.0, 0.8, 3, 0.1), m.panel); ped.position.y = 0.5; g.add(ped);
    const lever = new THREE.Group(); lever.position.y = 1.0; g.add(lever);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.45, 12), m.metal); stick.position.y = 0.22; lever.add(stick);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), m.white); tip.position.y = 0.46; lever.add(tip);
    const guard = new THREE.Group(); guard.position.set(-0.32, 1.0, 0); g.add(guard);
    const gm = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.55, 0.5, 2, 0.05), m.red); gm.position.set(0.32, 0.27, 0); guard.add(gm);
    const cs = canvasTex(256, 128);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.35), new THREE.MeshBasicMaterial({ map: cs.t, toneMapped: false }));
    scr.position.set(-0.41, 0.62, 0); scr.rotation.y = -Math.PI / 2; g.add(scr);
    switches.push({ lever, guard, tip, cs, code: null });
  }

  // ---- rádio (MAYDAY) ----
  const rz = ZONES.radio;
  const radio = new THREE.Group(); radio.position.set(rz.x + 1.1, 0, rz.z); root.add(radio);
  const desk = new THREE.Mesh(new RoundedBoxGeometry(0.8, 1.0, 1.2, 3, 0.1), m.panel); desk.position.y = 0.5; radio.add(desk);
  const box = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.35, 0.8, 2, 0.05), m.dark); box.position.set(0, 1.18, 0); radio.add(box);
  const radioLed = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshStandardMaterial({ color: '#FF4D4D', emissive: '#FF4D4D', emissiveIntensity: 1 }));
  radioLed.position.set(-0.21, 1.25, 0.25); radio.add(radioLed);
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.7, 6), m.metal); ant.position.set(0, 1.7, -0.3); radio.add(ant);
  const mic = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.14, 4, 8), m.dark); mic.position.set(-0.25, 1.12, -0.2); mic.rotation.z = 0.6; radio.add(mic);

  // ---- roda manual gigante (parede do fundo) ----
  const wheel = new THREE.Group(); wheel.position.set(xBack + 0.35, 2.0, 0); root.add(wheel);
  const rot = new THREE.Group(); wheel.add(rot);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.13, 16, 64), m.white); rim.rotation.y = Math.PI / 2; rot.add(rim);
  for (let i = 0; i < 3; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.9, 0.16), m.metal); sp.rotation.x = (i / 3) * Math.PI; rot.add(sp); }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.25, 24), m.metal); hub.rotation.z = Math.PI / 2; rot.add(hub);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.45, 12), m.green); handle.rotation.z = Math.PI / 2; handle.position.set(0.25, 1.35, 0); rot.add(handle);
  // medidor do nariz ao lado da roda
  const meter = canvasTex(128, 512);
  const meterM = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 2.4), new THREE.MeshBasicMaterial({ map: meter.t, toneMapped: false }));
  meterM.position.set(xBack + 0.08, 2.0, -2.4); meterM.rotation.y = Math.PI / 2; root.add(meterM);

  // ---- círculos no chão + placas ----
  const zones = {};
  for (const [k, z] of Object.entries(ZONES)) {
    const colr = STATIONS[z.team].cor;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(z.r, 48), new THREE.MeshBasicMaterial({ color: colr, transparent: true, opacity: 0.16, toneMapped: false, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2; disc.position.set(z.x, 0.02, z.z); root.add(disc);
    const ring = new THREE.Mesh(new THREE.RingGeometry(z.r - 0.12, z.r, 64), new THREE.MeshBasicMaterial({ color: colr, transparent: true, opacity: 0.9, toneMapped: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(z.x, 0.025, z.z); root.add(ring);
    const prog = new THREE.Mesh(new THREE.RingGeometry(z.r - 0.42, z.r - 0.18, 64, 1, 0, 0.001), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));
    prog.rotation.x = -Math.PI / 2; prog.rotation.z = Math.PI / 2; prog.position.set(z.x, 0.03, z.z); root.add(prog);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(z.r * 0.95, z.r * 0.95, 5, 40, 1, true), new THREE.MeshBasicMaterial({ color: colr, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    beam.position.set(z.x, 2.5, z.z); root.add(beam);
    const sign = textSprite(z.nome, colr); sign.position.set(z.x + 0.6, k === 'roda' ? 4.2 : 2.6, z.z); root.add(sign);
    zones[k] = { disc, ring, prog, beam, sign, z, lastProg: -1 };
  }

  // ---- avatares ----
  const avatars = new Map();
  function syncPlayers(players, myId) {
    const seen = new Set();
    for (const p of players) {
      if (p.id === myId) continue;
      seen.add(p.id);
      const st = p.stations && p.stations[0];
      const color = st ? STATIONS[st].cor : '#8C96AB';
      let a = avatars.get(p.id);
      if (!a) {
        const grp = avatar(color, SKINS[p.look % SKINS.length], HAIRS[(p.look >> 3) % HAIRS.length]);
        const label = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, toneMapped: false }));
        label.scale.set(0.6, 0.15, 1); label.position.y = 2.0; grp.add(label);
        root.add(grp);
        a = { grp, label, key: '', x: p.pos.x, z: p.pos.z, yaw: p.pos.yaw };
        avatars.set(p.id, a);
      }
      const key = `${p.name}|${color}`;
      if (a.key !== key) { a.key = key; a.grp.userData.body.color.set(color); if (a.label.material.map) a.label.material.map.dispose(); a.label.material.map = labelTexture(p.name, color); a.label.material.needsUpdate = true; }
      a.p = p;
    }
    for (const [id, a] of avatars) if (!seen.has(id)) { root.remove(a.grp); avatars.delete(id); }
  }

  function drawDiag(v, t) {
    const { g, t: tex } = diag; const W = 1400, H = 600;
    g.fillStyle = '#07101F'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#38C6FF'; g.font = '800 44px Rubik, Arial'; g.textAlign = 'center';
    g.fillText('SENSORES DE ÂNGULO DO NARIZ', W / 2, 66);
    const gauge = (cx, val, label, color) => {
      g.lineWidth = 32; g.lineCap = 'round';
      g.strokeStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.arc(cx, 380, 170, Math.PI, 0); g.stroke();
      g.strokeStyle = '#3DDC84'; g.beginPath(); g.arc(cx, 380, 170, Math.PI, Math.PI * 1.2); g.stroke();
      g.strokeStyle = '#FF4D4D'; g.beginPath(); g.arc(cx, 380, 170, Math.PI * 1.5, 0); g.stroke();
      const a = Math.PI + Math.min(40, Math.max(0, val)) / 40 * Math.PI;
      g.strokeStyle = '#fff'; g.lineWidth = 12; g.beginPath(); g.moveTo(cx, 380); g.lineTo(cx + Math.cos(a) * 145, 380 + Math.sin(a) * 145); g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, 380, 16, 0, Math.PI * 2); g.fill();
      g.font = '900 86px Rubik, Arial'; g.fillStyle = color; g.fillText(`${val.toFixed(0)}°`, cx, 500);
      g.font = '800 40px Rubik, Arial'; g.fillStyle = '#fff'; g.fillText(label, cx, 160);
    };
    gauge(350, v.aoaL ?? 4, '◀ ESQUERDO', v.diagnosed ? '#FF4D4D' : '#fff');
    gauge(1050, v.aoaR ?? 4, 'DIREITO ▶', '#fff');
    g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(698, 130, 4, 400);
    g.font = '800 38px Rubik, Arial';
    if (v.diagnosed) { g.fillStyle = '#3DDC84'; g.fillText('✓ DEFEITO ENCONTRADO: SENSOR ESQUERDO', W / 2, 574); }
    else if (v.phase === 'voo' && Math.floor(t * 2) % 2 === 0) { g.fillStyle = '#FF8A2B'; g.fillText('NORMAL: 2° A 8°  ·  QUAL SENSOR ESTÁ MENTINDO?', W / 2, 574); }
    else { g.fillStyle = '#A9B5D1'; g.fillText('NORMAL EM VOO: 2° A 8°', W / 2, 574); }
    tex.needsUpdate = true;
    for (const [k, side] of [['diagL', v.aoaL ?? 4], ['diagR', v.aoaR ?? 4]]) {
      const { pt } = pillars[k];
      pt.g.fillStyle = '#07101F'; pt.g.fillRect(0, 0, 256, 200);
      pt.g.fillStyle = '#A9B5D1'; pt.g.font = '800 28px Rubik, Arial'; pt.g.textAlign = 'center'; pt.g.fillText(k === 'diagL' ? 'ESQUERDO' : 'DIREITO', 128, 46);
      pt.g.fillStyle = '#fff'; pt.g.font = '900 84px Rubik, Arial'; pt.g.fillText(`${side.toFixed(0)}°`, 128, 140);
      pt.g.fillStyle = '#38C6FF'; pt.g.font = '700 22px Rubik, Arial'; pt.g.fillText('E = diagnóstico', 128, 186);
      pt.t.needsUpdate = true;
    }
    // medidor do nariz
    const mg = meter.g;
    mg.fillStyle = '#07101F'; mg.fillRect(0, 0, 128, 512);
    const yOf = tr => 492 - (tr / 10) * 472;
    mg.fillStyle = '#FF4D4D'; mg.fillRect(34, yOf(4.4), 60, yOf(0) - yOf(4.4));
    mg.fillStyle = '#3DDC84'; mg.fillRect(34, yOf(6.6), 60, yOf(4.4) - yOf(6.6));
    mg.fillStyle = '#FF8A2B'; mg.fillRect(34, yOf(10), 60, yOf(6.6) - yOf(10));
    mg.fillStyle = '#fff'; mg.fillRect(14, yOf(v.trim) - 7, 100, 14);
    meter.t.needsUpdate = true;
  }

  let drawT = 0, wheelRot = 0;
  const _v = new THREE.Vector3();
  return {
    scene, root,
    update(t, dt, v, players, myId, myTeams = [], myZone = null) {
      syncPlayers(players, myId);
      const alarmOn = v.phase === 'voo' && (v.mcasOn || v.shaker);
      const pulse = 0.5 + 0.5 * Math.sin(t * 8);
      alarm.intensity = alarmOn ? 10 * pulse : v.phase === 'queda' ? 18 : 0;
      m.strip.emissive.set(alarmOn || v.phase === 'queda' ? (pulse > 0.5 ? '#ff3030' : '#5a1010') : '#fff3d6');
      winTex.offset.y = THREE.MathUtils.clamp(0.34 + THREE.MathUtils.degToRad(v.pitch) * 0.9, 0, 0.68);
      let shake = 0;
      if (v.phase === 'voo') shake = v.mcasOn ? 0.01 : 0;
      if (v.phase === 'queda') shake = Math.max(0, 0.05 - v.endT * 0.01);
      const pitch = THREE.MathUtils.degToRad(v.pitch) * (v.phase === 'queda' ? 2.2 : 1);
      root.rotation.z = lerp(root.rotation.z, pitch, 0.06);
      root.position.y = (Math.random() - 0.5) * shake * 2;
      root.rotation.x = (Math.random() - 0.5) * shake * 0.4;
      drawT -= dt; if (drawT <= 0) { drawDiag(v, t); drawT = 0.15; }
      // objetos
      const counts = v.counts || {};
      col.rotation.z = lerp(col.rotation.z, counts.manche ? 0.35 : (v.mcasOn ? -0.15 : 0), 0.12);
      const thrAng = -0.5 + ((v.throttle ?? 90) - 50) / 50;
      for (const lv of levers) lv.rotation.z = lerp(lv.rotation.z, -thrAng, 0.2);
      switches.forEach((s, i) => {
        const code = v.cutCodes ? `${v.cutCodes[1 - i]}|${v.diagnosed}` : null;
        if (code !== s.code) {
          s.code = code; const g = s.cs.g;
          g.fillStyle = '#07101F'; g.fillRect(0, 0, 256, 128); g.textAlign = 'center';
          g.fillStyle = '#FF5FA2'; g.font = '800 22px Rubik, Arial'; g.fillText(`CÓDIGO DA CHAVE ${2 - i}`, 128, 34);
          g.fillStyle = '#fff'; g.font = '900 60px Rubik, Arial'; g.fillText(v.diagnosed && v.cutCodes ? v.cutCodes[1 - i] : '----', 128, 102);
          s.cs.t.needsUpdate = true;
        }
        const opening = (v.cutProg && v.cutProg[i] > 0) || (v.switches && v.switches[i]);
        s.guard.rotation.z = lerp(s.guard.rotation.z, opening ? 1.9 : 0, 0.15);
        s.lever.rotation.z = lerp(s.lever.rotation.z, v.switches && v.switches[i] ? -0.8 : 0.6, 0.2);
        s.tip.material = v.switches && v.switches[i] ? m.green : m.white;
      });
      if (v.phase === 'voo' && v.mcasOn && !v.cutout) wheelRot -= dt * 5;
      else wheelRot = lerp(wheelRot, (v.wheelAngle || 0) + (v.trim - 5), 0.15);
      rot.rotation.x = wheelRot;
      for (const k of ['diagL', 'diagR']) pillars[k].btn.position.y = 1.24 - (myZone === k && v.phase === 'voo' ? 0.02 : 0);
      // zonas: a sua equipe ganha um feixe de luz; progresso aparece no anel
      const cp = v.cutout ? 1 : ((v.cutProg || [0])[0] || 0) / 3;
      const progOf = { manete: v.maneteDone ? 1 : (v.maneteProg || 0) / 6, cut0: cp, cut1: cp, radio: v.radioDone ? 1 : (v.radioProg || 0) / 5 };
      radioLed.material.emissive.set(v.radioDone ? '#3DDC84' : (v.counts && v.counts.radio && Math.sin(t * 12) > 0) ? '#FFD23F' : '#FF4D4D');
      for (const [k, zz] of Object.entries(zones)) {
        const team = zz.z.team;
        const mine = v.phase === 'voo' && (myTeams.includes(team));
        const done = (k === 'radio' && v.radioDone) || (k.startsWith('diag') && v.diagnosed) || (k === 'manete' && v.maneteDone) || (k.startsWith('cut') && v.switches && v.switches[+k.slice(-1)]) || (k === 'manche' && v.cutout);
        zz.beam.material.opacity = mine && !done ? 0.07 + 0.05 * Math.sin(t * 4) : 0;
        zz.disc.material.opacity = (mine && !done ? 0.28 : 0.12) + (myZone === k ? 0.15 : 0);
        zz.ring.material.opacity = done ? 0.35 : 0.9;
        zz.sign.material.opacity = done ? 0.3 : (mine || v.phase !== 'voo' ? 1 : 0.55);
        const pr = progOf[k];
        if (pr != null) {
          const q = Math.round(Math.min(1, pr) * 60) / 60;
          if (q !== zz.lastProg) { zz.lastProg = q; zz.prog.geometry.dispose(); zz.prog.geometry = new THREE.RingGeometry(zz.z.r - 0.42, zz.z.r - 0.18, 64, 1, 0, Math.max(0.001, q * Math.PI * 2)); }
        }
      }
      for (const a of avatars.values()) animateAvatar(a, v, t, dt);
    },
  };
}

function animateAvatar(a, v, t, dt) {
  const p = a.p, u = a.grp.userData, pos = p.pos || { x: 0, z: 0, yaw: 0 };
  const k = Math.min(1, dt * 10);
  const px = a.x, pz = a.z;
  a.x = lerp(a.x, pos.x, k); a.z = lerp(a.z, pos.z, k);
  let dy = pos.yaw - a.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); a.yaw += dy * k;
  const speed = Math.hypot(a.x - px, a.z - pz) / Math.max(dt, 1e-3);
  u.walk += speed * dt * 7;
  a.grp.position.set(a.x, 0, a.z);
  a.grp.rotation.y = pos.seated ? 0 : a.yaw;
  let hipsY = 0.9, legA = 0, lean = 0, armL = 0.1, armR = 0.1, head = 0;
  const busy = v.phase === 'voo' && (p.holding || v.ft - p.act < 0.4);
  if (pos.seated) {
    hipsY = 0.55; legA = 1.45; lean = -0.12; armL = armR = 0.5; head = Math.sin(t * 0.9 + u.phase) * 0.1;
    if (v.phase === 'vitoria') armL = armR = 2.9 + Math.sin(t * 8 + u.phase) * 0.3;
  } else {
    const sw = Math.min(1, speed / 2.5);
    legA = Math.sin(u.walk) * 0.6 * sw;
    armL = 0.1 - Math.sin(u.walk) * 0.5 * sw; armR = 0.1 + Math.sin(u.walk) * 0.5 * sw;
    if (busy) { lean = -0.2; armL = 1.3 + Math.sin(t * 12 + u.phase) * 0.35; armR = 1.3 + Math.cos(t * 12 + u.phase) * 0.35; }
    if (v.phase === 'vitoria') { armL = armR = 2.9 + Math.sin(t * 8 + u.phase) * 0.3; hipsY += Math.abs(Math.sin(t * 6 + u.phase)) * 0.12; }
    if (v.phase === 'queda') { lean = 0.6; armL = armR = 2.4; hipsY = 0.7; }
  }
  u.hips.position.y = lerp(u.hips.position.y, hipsY, k);
  u.legs[0].rotation.z = lerp(u.legs[0].rotation.z, legA, k);
  u.legs[1].rotation.z = lerp(u.legs[1].rotation.z, pos.seated ? legA : -legA, k);
  u.spine.rotation.z = lerp(u.spine.rotation.z, -lean, k);
  u.headG.rotation.z = lerp(u.headG.rotation.z, -head, k);
  u.arms[0].rotation.z = lerp(u.arms[0].rotation.z, armL, k);
  u.arms[1].rotation.z = lerp(u.arms[1].rotation.z, armR, k);
}
