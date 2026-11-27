// Etapa 2 — cenários 3D: superfície do mar, interior do submarino e fundo do mar (torretas).
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { buildPlane } from './plane.js';
import { oceanVert, oceanFrag, puffTexture } from './world.js';
import { avatar, labelTexture, SKINS, HAIRS } from './cabin.js';
import { STATIONS } from './sim.js';
import { SEA, REPAIRS, TURRETS, REPAIR_R, TURRET_R, CREATURES, creaturePos, finPos, UP, RAMP } from './sub.js';

const lerp = THREE.MathUtils.lerp;
const ORANGE = '#FF8A2B', NAVY = '#14224A';
function canvasTex(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return { c, g: c.getContext('2d'), t }; }
function glow(color) {
  const { g, t } = canvasTex(64, 64); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.3, color); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return t;
}
function textSprite(text, bg, size = 0.2, fg = '#0A1226', depth = false) {
  const { g, t } = canvasTex(512, 128);
  g.fillStyle = bg; g.beginPath(); g.roundRect(6, 10, 500, 108, 54); g.fill();
  g.fillStyle = fg; g.font = '900 54px Rubik, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 66, 460);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, toneMapped: false, sizeAttenuation: false, depthTest: depth }));
  sp.renderOrder = 20; sp.scale.set(size, size / 4, 1); return sp;
}
const nameLabel = (name, color) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(name, color), transparent: true, toneMapped: false })); sp.scale.set(0.6, 0.15, 1); return sp; };

// ================= MODELOS =================
function bodyLathe(profile, top, belly, bellyY = -0.25) {
  const g = new THREE.LatheGeometry(profile.map(([y, r]) => new THREE.Vector2(r, y)), 40);
  g.rotateZ(-Math.PI / 2);
  const L = profile[profile.length - 1][0]; g.translate(-L / 2, 0, 0);
  g.computeVertexNormals();
  const n = g.attributes.normal, cols = [], ct = new THREE.Color(top), cb = new THREE.Color(belly), c = new THREE.Color();
  for (let i = 0; i < n.count; i++) { const k = THREE.MathUtils.smoothstep(-n.getY(i), -bellyY - 0.15, -bellyY + 0.25); c.copy(ct).lerp(cb, k); cols.push(c.r, c.g, c.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  return g;
}
function finMesh(pts, depth, mat) {
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: depth * 0.4, bevelSize: depth * 0.4, bevelSegments: 2 });
  g.translate(0, 0, -depth / 2);
  return new THREE.Mesh(g, mat);
}
export function makeMegalodon() {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  const finM = new THREE.MeshStandardMaterial({ color: '#56646f', roughness: 0.6 });
  const body = new THREE.Mesh(bodyLathe([[0, 0.12], [1.5, 0.45], [4, 1.25], [8, 2.05], [11, 2.0], [13.4, 1.35], [14.6, 0.65], [15.1, 0.06]], '#5b6976', '#e9ecf0'), skin);
  body.scale.z = 0.85; g.add(body);
  const dorsal = finMesh([[0, 0], [-2.0, 2.7], [-2.9, 2.5], [-2.7, 0]], 0.22, finM); dorsal.position.set(1.8, 1.7, 0); g.add(dorsal);
  for (const sd of [1, -1]) {
    const pec = finMesh([[0, 0], [-1.8, 2.6], [-2.6, 2.4], [-2.2, 0]], 0.16, finM);
    pec.rotation.x = sd * (Math.PI / 2 + 0.45); pec.position.set(3.2, -1.0, sd * 1.3); g.add(pec);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), new THREE.MeshBasicMaterial({ color: '#05070a' })); eye.position.set(5.8, 0.45, sd * 0.98); g.add(eye);
    for (let i = 0; i < 4; i++) { const gill = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.1, 0.05), new THREE.MeshBasicMaterial({ color: '#3b4650' })); gill.position.set(3.9 + i * 0.32, 0.0, sd * 1.62); gill.rotation.x = sd * 0.25; g.add(gill); }
  }
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.13, 8, 20, Math.PI), new THREE.MeshBasicMaterial({ color: '#2a0f12' }));
  mouth.rotation.set(Math.PI / 2, 0, Math.PI / 2); mouth.position.set(5.9, -0.75, 0); g.add(mouth);
  const toothM = new THREE.MeshStandardMaterial({ color: '#fbfbf5' });
  for (let i = 0; i < 9; i++) { const a = (i / 8) * Math.PI; const t = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 6), toothM); t.position.set(5.9 + Math.sin(a) * 0.68, -0.62, Math.cos(a) * 0.68); t.rotation.z = Math.PI; g.add(t); }
  const tail = new THREE.Group(); tail.position.set(-7.4, 0.1, 0); g.add(tail);
  const caudal = finMesh([[0.3, 0], [-2.6, 3.4], [-1.6, 0.2], [-2.2, -2.2], [0.3, -0.3]], 0.22, finM); tail.add(caudal);
  g.userData = { tail, axis: 'y', speed: 3.2, amp: 0.32 };
  g.scale.setScalar(1.05);
  return g;
}
export function makeOrca() {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 });
  const black = new THREE.MeshStandardMaterial({ color: '#111318', roughness: 0.35 });
  const white = new THREE.MeshStandardMaterial({ color: '#f4f6f8', roughness: 0.4 });
  const body = new THREE.Mesh(bodyLathe([[0, 0.12], [1, 0.4], [3, 1.05], [6, 1.6], [8, 1.45], [9.4, 0.95], [10.1, 0.08]], '#111318', '#f4f6f8', -0.45), skin);
  body.scale.z = 0.9; g.add(body);
  const dorsal = finMesh([[0, 0], [-0.7, 3.0], [-1.3, 2.9], [-2.3, 0]], 0.2, black); dorsal.position.set(1.3, 1.35, 0); g.add(dorsal);
  for (const sd of [1, -1]) {
    const patch = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), white); patch.scale.set(0.85, 0.32, 0.12); patch.position.set(3.0, 0.55, sd * 1.22); g.add(patch);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshBasicMaterial({ color: '#000' })); eye.position.set(3.7, 0.28, sd * 1.2); g.add(eye);
    const flip = finMesh([[0, 0], [-0.8, 1.6], [-1.6, 1.3], [-1.0, 0]], 0.14, black); flip.rotation.x = sd * (Math.PI / 2 + 0.6); flip.position.set(2.4, -0.9, sd * 1.05); g.add(flip);
  }
  const tail = new THREE.Group(); tail.position.set(-4.9, 0, 0); g.add(tail);
  const fluke = finMesh([[0.3, 0], [-1.6, 1.9], [-1.1, 0], [-1.6, -1.9], [0.3, 0]], 0.14, black); fluke.rotation.x = Math.PI / 2; tail.add(fluke);
  g.userData = { tail, axis: 'z', speed: 2.6, amp: 0.3 };
  g.scale.setScalar(1.15);
  return g;
}
function animateCreature(g, t) { const u = g.userData; u.tail.rotation[u.axis] = Math.sin(t * u.speed) * u.amp; }

export function makeSub() {
  const g = new THREE.Group();
  const hullM = new THREE.MeshStandardMaterial({ color: ORANGE, roughness: 0.45, metalness: 0.2 });
  const navyM = new THREE.MeshStandardMaterial({ color: NAVY, roughness: 0.4, metalness: 0.3 });
  const metal = new THREE.MeshStandardMaterial({ color: '#9aa3b2', roughness: 0.3, metalness: 0.8 });
  const glass = new THREE.MeshStandardMaterial({ color: '#ffe8a3', emissive: '#ffd36a', emissiveIntensity: 1.2 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(2.6, 21, 12, 32), hullM); body.rotation.z = Math.PI / 2; g.add(body);
  for (const x of [-7, 0, 7]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(2.62, 0.12, 8, 40), navyM); ring.rotation.y = Math.PI / 2; ring.position.x = x; g.add(ring); }
  const tower = new THREE.Mesh(new RoundedBoxGeometry(5, 2.6, 2.2, 4, 0.5), hullM); tower.position.set(2.5, 3.2, 0); g.add(tower);
  const towerTop = new THREE.Mesh(new RoundedBoxGeometry(5.1, 0.35, 2.3, 2, 0.15), navyM); towerTop.position.set(2.5, 4.45, 0); g.add(towerTop);
  const hatch = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.1, 10, 24), metal); hatch.rotation.x = Math.PI / 2; hatch.position.set(2.5, 4.65, 0); g.add(hatch);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24), new THREE.MeshBasicMaterial({ color: '#05070c' })); hole.rotation.x = -Math.PI / 2; hole.position.set(2.5, 4.64, 0); g.add(hole);
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.12, 24), metal); lid.position.set(1.75, 5.05, 0); lid.rotation.z = 1.2; g.add(lid);
  const peri = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.8, 10), metal); peri.position.set(3.8, 5.4, 0); g.add(peri);
  for (let i = 0; i < 7; i++) for (const sd of [1, -1]) {
    const w = new THREE.Mesh(new THREE.CircleGeometry(0.32, 20), glass); w.position.set(-8 + i * 2.6, 0.6, sd * 2.58); w.rotation.y = sd > 0 ? 0 : Math.PI; g.add(w);
  }
  const prop = new THREE.Group(); prop.position.set(-13.9, 0, 0); g.add(prop);
  for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new RoundedBoxGeometry(0.15, 1.6, 0.5, 2, 0.06), metal); b.rotation.x = (i / 4) * Math.PI * 2; b.position.y = 0; b.translateY(0.8); prop.add(b); }
  for (const r of [0, Math.PI / 2]) { const fin = new THREE.Mesh(new RoundedBoxGeometry(1.8, 0.15, 5, 2, 0.06), navyM); fin.position.x = -12; fin.rotation.x = r; g.add(fin); }
  // torretas em cúpulas NO TOPO do casco (proa e popa): giram 360° e enxergam os dois lados
  const turrets = [];
  for (const tx of [9, -7]) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 0.5, 20), navyM); base.position.set(tx, 2.6, 0); g.add(base);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.85, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), navyM); dome.position.set(tx, 2.85, 0); g.add(dome);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.6, 12), metal); barrel.rotation.z = Math.PI / 2; barrel.position.set(tx + 1.1, 3.2, 0); dome.userData.barrel = barrel; g.add(barrel);
    turrets.push(new THREE.Vector3(tx, 3.3, 0));
  }
  g.userData = { prop, turrets };
  return g;
}

function swimmer(color, skin, hair) {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), new THREE.MeshStandardMaterial({ color: skin })); head.position.y = 0.32; g.add(head);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.178, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), new THREE.MeshStandardMaterial({ color: hair })); cap.position.y = 0.32; cap.rotation.z = 0.4; g.add(cap);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.4, 4, 10), body); torso.rotation.z = Math.PI / 2 - 0.3; torso.position.set(-0.25, 0, 0); g.add(torso);
  const arms = [];
  for (const z of [-0.25, 0.25]) { const sh = new THREE.Group(); sh.position.set(0, 0.1, z); g.add(sh); const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.5, 4, 8), body); a.position.y = 0.3; sh.add(a); arms.push(sh); }
  g.userData = { arms };
  return g;
}

// ================= SUPERFÍCIE =================
export function createSurface(renderer) {
  const scene = new THREE.Scene();
  const sun = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(66), THREE.MathUtils.degToRad(150));
  const sky = new Sky(); sky.scale.setScalar(20000);
  Object.assign(sky.material.uniforms, {}); sky.material.uniforms.turbidity.value = 3; sky.material.uniforms.rayleigh.value = 1.2;
  sky.material.uniforms.mieCoefficient.value = 0.005; sky.material.uniforms.mieDirectionalG.value = 0.8; sky.material.uniforms.sunPosition.value.copy(sun);
  scene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer); const es = new THREE.Scene(); es.add(sky.clone());
  scene.environment = pmrem.fromScene(es, 0.02).texture;
  scene.add(new THREE.HemisphereLight('#d6ebff', '#2f6a88', 1.0));
  const dir = new THREE.DirectionalLight('#fff3df', 2.4); dir.position.copy(sun).multiplyScalar(100); scene.add(dir);
  const oceanMat = new THREE.ShaderMaterial({ vertexShader: oceanVert, fragmentShader: oceanFrag, uniforms: {
    uTime: { value: 0 }, uOffset: { value: new THREE.Vector2() }, uSun: { value: sun.clone() },
    uDeep: { value: new THREE.Color('#0a4a72') }, uShallow: { value: new THREE.Color('#1c8bb0') }, uHorizon: { value: new THREE.Color('#a9cde6') } } });
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(30000, 30000), oceanMat); ocean.rotation.x = -Math.PI / 2; scene.add(ocean);

  // avião boiando + porta + escorregador
  const plane = buildPlane(); plane.group.position.set(0, 0.7, 0); plane.group.rotation.set(0.05, 0, 0.03); scene.add(plane.group);
  const doorPivot = new THREE.Group(); doorPivot.position.set(13.95, 0.25, -2.0); plane.group.add(doorPivot);
  const door = new THREE.Mesh(new RoundedBoxGeometry(1.0, 1.85, 0.08, 2, 0.04), new THREE.MeshStandardMaterial({ color: '#DCE2EC', roughness: 0.4 }));
  door.position.set(-0.5, 0, -0.05);
  const doorEdge = new THREE.Mesh(new RoundedBoxGeometry(1.06, 1.91, 0.05, 2, 0.04), new THREE.MeshStandardMaterial({ color: '#14224A' })); doorEdge.position.set(-0.5, 0, -0.01); doorPivot.add(doorEdge); doorPivot.add(door);
  const hole = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.8), new THREE.MeshBasicMaterial({ color: '#0b0f18' })); hole.position.set(13.45, 0.25, -1.97); hole.rotation.y = Math.PI; plane.group.add(hole);
  const slide = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.35, 4.2, 3, 0.15), new THREE.MeshStandardMaterial({ color: '#FFC21A', roughness: 0.5 }));
  slide.position.set(13.45, -0.55, -3.9); slide.rotation.x = -0.36; slide.scale.set(1, 1, 0.01); plane.group.add(slide);

  // submarino na superfície + farol
  const sub = makeSub(); sub.position.set(SEA.sub.x, -1.7, SEA.sub.z); sub.rotation.y = Math.atan2(-(SEA.door.z - SEA.sub.z), SEA.door.x - SEA.sub.x) + Math.PI / 2; scene.add(sub);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 70, 32, 1, true), new THREE.MeshBasicMaterial({ color: '#19c46a', transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  beam.position.set(SEA.sub.x, 35, SEA.sub.z); scene.add(beam);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(SEA.hatchR, 0.18, 10, 64), new THREE.MeshBasicMaterial({ color: '#3DDC84', toneMapped: false }));
  ring.rotation.x = Math.PI / 2; ring.position.set(SEA.sub.x, 0.15, SEA.sub.z); scene.add(ring);
  const subSign = textSprite('SUBMARINO', '#3DDC84', 0.26); subSign.position.set(SEA.sub.x, 9, SEA.sub.z); scene.add(subSign);

  // barbatanas
  const fins = {};
  for (const k of ['mega', 'orca']) {
    const g = new THREE.Group();
    const m = finMesh(k === 'mega' ? [[0, 0], [-1.6, 2.2], [-2.3, 2.0], [-2.2, 0]] : [[0, 0], [-0.5, 2.6], [-1.1, 2.5], [-2.0, 0]], 0.16,
      new THREE.MeshStandardMaterial({ color: k === 'mega' ? '#56646f' : '#111318', roughness: 0.4 }));
    g.add(m); scene.add(g);
    const wake = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.6), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false }));
    wake.rotation.x = -Math.PI / 2; wake.position.set(-2.5, 0.05, 0); g.add(wake);
    fins[k] = g;
  }
  const swimmers = new Map();
  const _a = new THREE.Vector3();
  return {
    scene, plane, sub,
    update(t, dt, v, players, myId) {
      oceanMat.uniforms.uTime.value = t;
      plane.update(t, { trim: 5, throttle: 0 });
      for (const l of plane.engines) l.userData.fan.rotation.x -= 0.14;   // para o ventilador
      plane.group.position.y = 0.7 + Math.sin(t * 0.9) * 0.12;
      const pt = v.phase === 'porta' ? v.t : 99;
      doorPivot.rotation.y = lerp(0, -1.9, THREE.MathUtils.smoothstep(pt, 1.2, 3.2));
      const sk = THREE.MathUtils.smoothstep(pt, 3.0, 4.6); slide.scale.set(Math.max(0.01, sk), Math.max(0.01, sk), Math.max(0.01, sk));
      sub.position.y = -1.7 + Math.sin(t * 0.8 + 1) * 0.1;
      beam.material.opacity = 0.4 + 0.15 * Math.sin(t * 3);
      ring.scale.setScalar(1 + 0.05 * Math.sin(t * 4));
      const T = v.nadoT || t;
      for (const k of ['mega', 'orca']) {
        const p = finPos(k, T), p2 = finPos(k, T + 0.1);
        fins[k].position.set(p.x, -0.1 + Math.sin(t * 2) * 0.05, p.z);
        fins[k].rotation.y = Math.atan2(-(p2.z - p.z), p2.x - p.x);
      }
      // nadadores
      const seen = new Set();
      for (const p of players) {
        if (p.id === myId || p.inSub || v.phase === 'porta' && v.t < 4.6) continue;
        seen.add(p.id);
        let s = swimmers.get(p.id);
        if (!s) {
          const st = p.stations && p.stations[0], col = st ? STATIONS[st].cor : '#8C96AB';
          const g = swimmer(col, SKINS[p.look % SKINS.length], HAIRS[(p.look >> 3) % HAIRS.length]);
          const lb = nameLabel(p.name, col); lb.position.y = 0.95; g.add(lb);
          scene.add(g); s = { g, x: p.pos.x, z: p.pos.z, yaw: p.pos.yaw }; swimmers.set(p.id, s);
        }
        const k = Math.min(1, dt * 8);
        s.x = lerp(s.x, p.pos.x, k); s.z = lerp(s.z, p.pos.z, k);
        let dy = p.pos.yaw - s.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); s.yaw += dy * k;
        s.g.position.set(s.x, Math.sin(t * 2 + s.x) * 0.06 - 0.05, s.z); s.g.rotation.y = s.yaw;
        s.g.userData.arms[0].rotation.z = Math.sin(t * 5 + s.x) * 1.4; s.g.userData.arms[1].rotation.z = Math.sin(t * 5 + s.x + Math.PI) * 1.4;
      }
      for (const [id, s] of swimmers) if (!seen.has(id)) { scene.remove(s.g); swimmers.delete(id); }
    },
  };
}

// ================= INTERIOR DO SUBMARINO (2 andares) =================
export function createSubInterior() {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#0a1222');
  scene.add(new THREE.HemisphereLight('#e8f0ff', '#3a4660', 1.4));
  const key = new THREE.DirectionalLight('#ffffff', 0.5); key.position.set(2, 8, 3); scene.add(key);
  const red = new THREE.PointLight('#ff2a2a', 0, 40, 1.1); red.position.set(0, 3, 0); scene.add(red);
  const lowL = new THREE.PointLight('#fff3dd', 18, 30, 1.6); lowL.position.set(0, 2.6, 0); scene.add(lowL);
  const R = 4.7, C = 3.0, X0 = -12.6, X1 = 12.6, SL = UP;      // SL = altura do piso de cima
  const m = {
    shell: new THREE.MeshStandardMaterial({ color: '#C3CCDA', roughness: 0.6, metalness: 0.3, side: THREE.BackSide }),
    floor: new THREE.MeshStandardMaterial({ color: '#2A3344', roughness: 0.8, metalness: 0.4 }),
    deck: new THREE.MeshStandardMaterial({ color: '#3B4A63', roughness: 0.7, metalness: 0.4 }),
    under: new THREE.MeshStandardMaterial({ color: '#9AA6B8', roughness: 0.7 }),
    rib: new THREE.MeshStandardMaterial({ color: '#7D899C', roughness: 0.5, metalness: 0.6 }),
    rail: new THREE.MeshStandardMaterial({ color: '#FFD23F', roughness: 0.4 }),
    pipeO: new THREE.MeshStandardMaterial({ color: ORANGE, roughness: 0.5 }),
    pipeG: new THREE.MeshStandardMaterial({ color: '#8A95A8', roughness: 0.4, metalness: 0.7 }),
    panel: new THREE.MeshStandardMaterial({ color: '#2B3550', roughness: 0.6 }),
    lamp: new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: '#fff3d6', emissiveIntensity: 1.2 }),
    port: new THREE.MeshBasicMaterial({ color: '#0d3d63', toneMapped: false }),
  };
  const root = new THREE.Group(); scene.add(root);
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(R, R, X1 - X0, 48, 1, true), m.shell); shell.rotation.z = Math.PI / 2; shell.position.y = C; root.add(shell);
  for (const [x, ry] of [[X1, -Math.PI / 2], [X0, Math.PI / 2]]) { const w = new THREE.Mesh(new THREE.CircleGeometry(R, 48), new THREE.MeshStandardMaterial({ color: '#B4BECD', roughness: 0.6, metalness: 0.3 })); w.position.set(x, C, 0); w.rotation.y = ry; root.add(w); }
  const half = y => Math.sqrt(R * R - (y - C) * (y - C));
  const floor = new THREE.Mesh(new THREE.BoxGeometry(X1 - X0, 0.1, 2 * half(0)), m.floor); floor.position.y = -0.05; root.add(floor);
  // piso de cima com o buraco da escada
  const W = 2 * half(SL) + 0.2;
  const slab = (x0, x1, z0, z1) => { const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.22, z1 - z0), [m.deck, m.deck, m.deck, m.under, m.deck, m.deck]); b.position.set((x0 + x1) / 2, SL - 0.11, (z0 + z1) / 2); root.add(b); };
  slab(X0, RAMP.x0, -W / 2, W / 2); slab(RAMP.x1, X1, -W / 2, W / 2); slab(RAMP.x0, RAMP.x1, RAMP.z1, W / 2); slab(RAMP.x0, RAMP.x1, -W / 2, RAMP.z0);
  // escada
  const steps = 12;
  for (let i = 0; i < steps; i++) {
    const st = new THREE.Mesh(new THREE.BoxGeometry((RAMP.x1 - RAMP.x0) / steps + 0.02, 0.12, RAMP.z1 - RAMP.z0), m.deck);
    st.position.set(RAMP.x0 + (i + 0.5) * (RAMP.x1 - RAMP.x0) / steps, (i + 1) * SL / steps - 0.06, (RAMP.z0 + RAMP.z1) / 2); root.add(st);
  }
  const railPost = (x, y, z, h = 1.0) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, h, 8), m.rail); p.position.set(x, y + h / 2, z); root.add(p); };
  const railBar = (x0, y0, x1, y1, z) => { const len = Math.hypot(x1 - x0, y1 - y0); const b = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, len, 8), m.rail); b.position.set((x0 + x1) / 2, (y0 + y1) / 2, z); b.rotation.z = Math.atan2(y1 - y0, x1 - x0) - Math.PI / 2; root.add(b); };
  for (let x = RAMP.x0; x <= RAMP.x1 + 0.01; x += 1) railPost(x, SL, RAMP.z1);
  railBar(RAMP.x0, SL + 1, RAMP.x1, SL + 1, RAMP.z1);
  for (const z of [RAMP.z0, RAMP.z1]) railPost(RAMP.x0, SL, z);
  const endBar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, RAMP.z1 - RAMP.z0, 8), m.rail); endBar.rotation.x = Math.PI / 2; endBar.position.set(RAMP.x0, SL + 1, (RAMP.z0 + RAMP.z1) / 2); root.add(endBar);
  railBar(RAMP.x0, 1, RAMP.x1, SL + 1, RAMP.z1 + 0.02);
  const stairSign = [textSprite('▲ ESCADA', '#FFD23F', 0.15, '#0A1226', true), textSprite('▼ ESCADA', '#FFD23F', 0.15, '#0A1226', true)];
  stairSign[0].position.set(RAMP.x0 - 0.8, 2.4, -2.5); stairSign[1].position.set(RAMP.x1 + 0.6, SL + 2.2, -2.5); root.add(...stairSign);
  // estrutura, canos, luzes, janelas
  for (let x = X0 + 2; x < X1; x += 3.2) { const rib = new THREE.Mesh(new THREE.TorusGeometry(R - 0.05, 0.1, 8, 48), m.rib); rib.rotation.y = Math.PI / 2; rib.position.set(x, C, 0); root.add(rib); }
  for (const [z, y, mat, r] of [[-1.6, 7.2, m.pipeO, 0.12], [1.6, 7.2, m.pipeG, 0.15], [-2.4, 3.0, m.pipeG, 0.1], [2.4, 3.0, m.pipeO, 0.1]]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(r, r, X1 - X0, 12), mat); p.rotation.z = Math.PI / 2; p.position.set(0, y, z); root.add(p); }
  for (let x = X0 + 3.6; x < X1; x += 3.2) for (const y of [SL - 0.24, 7.55]) { const l = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 0.3), m.lamp); l.position.set(x, y, 0); root.add(l); }
  for (let x = X0 + 2.2; x < X1 - 1; x += 3.2) for (const sd of [1, -1]) for (const y of [1.6, SL + 1.6]) { const p = new THREE.Mesh(new THREE.CircleGeometry(0.3, 20), m.port); p.position.set(x, y, sd * (half(y) - 0.05)); p.rotation.y = sd > 0 ? Math.PI : 0; root.add(p); }
  const lvSign = [textSprite('ANDAR DE BAIXO', '#ffffff', 0.13, '#0A1226', true), textSprite('ANDAR DE CIMA', '#ffffff', 0.13, '#0A1226', true)];
  lvSign[0].position.set(X0 + 1.5, 2.7, 2.2); lvSign[1].position.set(X0 + 1.5, SL + 2.7, 2.2); root.add(...lvSign);

  // estações de conserto
  const stations = {};
  const repCol = '#38C6FF';
  for (const r of REPAIRS) {
    const g = new THREE.Group(); g.position.y = r.y; root.add(g);
    const wall = Math.abs(r.z) > 1;
    const sc = canvasTex(256, 160);
    const box = new THREE.Mesh(new RoundedBoxGeometry(wall ? 1.3 : 0.9, 1.3, wall ? 0.5 : 0.9, 3, 0.08), m.panel);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.62), new THREE.MeshBasicMaterial({ map: sc.t, toneMapped: false }));
    const hw = half(r.y + 1) - 0.35;
    if (r.id === 'motor') { box.position.set(X0 + 0.5, 0.9, 0); box.scale.set(0.5, 1.4, 2.4); face.position.set(X0 + 0.81, 1.25, 0); face.rotation.y = Math.PI / 2; }
    else if (wall) { const zw = Math.sign(r.z) * hw; box.position.set(r.x, 0.9, zw); face.position.set(r.x, 1.3, zw - Math.sign(r.z) * 0.26); face.rotation.y = r.z > 0 ? Math.PI : 0; }
    else { box.position.set(r.x - 1.0, 0.65, 0); face.position.set(r.x - 0.54, 1.0, 0); face.rotation.y = Math.PI / 2; face.rotateX(-0.3); }
    g.add(box, face);
    const disc = new THREE.Mesh(new THREE.RingGeometry(REPAIR_R - 0.1, REPAIR_R, 48), new THREE.MeshBasicMaterial({ color: repCol, transparent: true, opacity: 0.6, toneMapped: false }));
    disc.rotation.x = -Math.PI / 2; disc.position.set(r.x, 0.02, r.z); g.add(disc);
    const fill = new THREE.Mesh(new THREE.CircleGeometry(REPAIR_R, 48), new THREE.MeshBasicMaterial({ color: repCol, transparent: true, opacity: 0.08, toneMapped: false, depthWrite: false }));
    fill.rotation.x = -Math.PI / 2; fill.position.set(r.x, 0.015, r.z); g.add(fill);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(REPAIR_R, REPAIR_R, 3, 32, 1, true), new THREE.MeshBasicMaterial({ color: '#FFD23F', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    beam.position.set(r.x, 1.5, r.z); g.add(beam);
    const sign = textSprite(r.nome, repCol, 0.17, '#0A1226', true); sign.position.set(r.x, 2.35, r.z); g.add(sign);
    stations[r.id] = { sc, disc, fill, beam, sign, r };
  }
  // torretas (andar de cima, na proa)
  const turretObjs = [];
  TURRETS.forEach(tu => {
    const g = new THREE.Group(); g.position.y = tu.y; root.add(g);
    const chair = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.9, 0.6, 2, 0.08), m.panel); chair.position.set(tu.x - 0.3, 0.45, tu.z); g.add(chair);
    const cons = new THREE.Mesh(new RoundedBoxGeometry(0.5, 1.2, 1.0, 2, 0.08), new THREE.MeshStandardMaterial({ color: '#3a1d1d', roughness: 0.5 })); cons.position.set(tu.x + 0.75, 0.6, tu.z); g.add(cons);
    const ring = new THREE.Mesh(new THREE.RingGeometry(TURRET_R - 0.1, TURRET_R, 40), new THREE.MeshBasicMaterial({ color: '#FF4D4D', toneMapped: false })); ring.rotation.x = -Math.PI / 2; ring.position.set(tu.x, 0.02, tu.z); g.add(ring);
    const sign = textSprite(tu.nome, '#FF4D4D', 0.17, '#fff', true); sign.position.set(tu.x, 2.3, tu.z); g.add(sign);
    turretObjs.push({ ring, sign });
  });
  // telões de status (um em cada andar)
  const st = canvasTex(1200, 520);
  for (const y of [1.65, SL + 1.9]) { const sc = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 2.08), new THREE.MeshBasicMaterial({ map: st.t, toneMapped: false })); sc.position.set(X1 - 0.08, y, 0); sc.rotation.y = -Math.PI / 2; root.add(sc); }
  // vazamentos
  const spray = [];
  const sprayTex = puffTexture();
  for (let i = 0; i < 80; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprayTex, color: '#bfe6ff', transparent: true, opacity: 0, depthWrite: false })); sp.scale.setScalar(0.3); root.add(sp); spray.push({ sp, v: new THREE.Vector3(), life: 0 }); }
  let leakI = 0;
  function leak() {
    for (let n = 0; n < 2; n++) {
      const x = X0 + 2 + Math.random() * (X1 - X0 - 4), sd = Math.random() < 0.5 ? -1 : 1, y = Math.random() < 0.5 ? 2.2 : SL + 2.2;
      const o = new THREE.Vector3(x, y, sd * (half(y) - 0.2));
      for (let i = 0; i < 20; i++) { const d = spray[(leakI++) % spray.length]; d.sp.position.copy(o); d.v.set((Math.random() - 0.5) * 2, Math.random() * 1.5, -sd * (2 + Math.random() * 2)); d.life = 1.2 + Math.random(); }
    }
  }
  let lastHits = null, flash = 0;
  const avatars = new Map();
  function drawStatus(v) {
    const g = st.g, W = 1200, H = 520;
    g.fillStyle = '#07101F'; g.fillRect(0, 0, W, H); g.textAlign = 'center';
    g.fillStyle = '#FF8A2B'; g.font = '900 50px Rubik, Arial'; g.fillText('SUBMARINO HZ · STATUS', W / 2, 64);
    g.fillStyle = '#fff'; g.font = '800 32px Rubik, Arial'; g.fillText('CONSERTO', W / 2, 130);
    const pr = Math.min(1, (v.repairs || 0) / (v.repairTarget || 1));
    g.fillStyle = '#333c4f'; g.fillRect(250, 150, 700, 40); g.fillStyle = '#38C6FF'; g.fillRect(250, 150, 700 * pr, 40);
    g.fillStyle = '#fff'; g.font = '800 28px Rubik, Arial'; g.fillText(`${v.repairs || 0} / ${v.repairTarget || 0}`, W / 2, 228);
    const row = (y, k, nome) => {
      const c = v.cre && v.cre[k], h = v.hits ? v.hits[k] : 0;
      g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = '800 32px Rubik, Arial'; g.fillText(nome, 50, y);
      for (let i = 0; i < 4; i++) { g.fillStyle = i < h ? '#FF4D4D' : '#333c4f'; g.fillRect(330 + i * 62, y - 34, 50, 40); }
      g.fillStyle = '#A9B5D1'; g.font = '700 22px Rubik, Arial'; g.fillText('golpes', 330, y + 30);
      g.fillStyle = '#333c4f'; g.fillRect(620, y - 30, 420, 30); g.fillStyle = c && c.dead ? '#3DDC84' : '#FF4D4D'; g.fillRect(620, y - 30, 420 * ((c ? c.hp : 0) / 100), 30);
      g.textAlign = 'right'; g.fillStyle = '#fff'; g.font = '800 28px Rubik, Arial'; g.fillText(c && c.dead ? 'DERROTADO' : `vida ${c ? c.hp : 0}`, 1160, y);
    };
    row(330, 'mega', 'MEGALODON'); row(450, 'orca', 'ORCA');
    st.t.needsUpdate = true;
  }
  let drawT = 0;
  return {
    scene, root,
    update(t, dt, v, players, myId, myMission) {
      drawT -= dt; const redraw = drawT <= 0; if (redraw) { drawStatus(v); drawT = 0.2; }
      const hs = v.hits ? v.hits.mega + v.hits.orca : 0;
      if (lastHits != null && hs > lastHits) { leak(); flash = 1.4; }
      lastHits = hs;
      flash = Math.max(0, flash - dt * 0.8);
      const danger = v.cre && Object.values(v.cre).some(c => !c.dead && c.next < 3);
      red.intensity = flash * 30 + (danger ? 8 * (0.5 + 0.5 * Math.sin(t * 10)) : 0);
      const dark = flash > 0.7;
      m.lamp.emissive.set(dark ? '#220808' : '#fff3d6'); lowL.intensity = dark ? 0 : 18;
      root.position.y = flash > 0.2 ? (Math.random() - 0.5) * 0.18 * flash : 0;
      root.rotation.x = flash > 0.2 ? (Math.random() - 0.5) * 0.05 * flash : 0;
      for (const d of spray) { if (d.life <= 0) { d.sp.material.opacity = 0; continue; } d.life -= dt; d.v.y -= 6 * dt; d.sp.position.addScaledVector(d.v, dt); d.sp.material.opacity = Math.min(0.8, d.life); }
      for (const [id, s] of Object.entries(stations)) {
        const mine = myMission && myMission.station === id;
        s.beam.material.opacity = mine ? 0.12 + 0.06 * Math.sin(t * 4) : 0;
        s.fill.material.opacity = mine ? 0.3 : 0.08;
        s.sign.material.opacity = mine ? 1 : 0.6;
        const k = mine ? 1.2 + 0.1 * Math.sin(t * 5) : 0.9; s.sign.scale.set(0.17 * k, 0.17 / 4 * k, 1);
        if (redraw) { const g = s.sc.g; g.fillStyle = mine ? '#16324d' : '#07101F'; g.fillRect(0, 0, 256, 160); g.fillStyle = mine ? '#FFD23F' : '#38C6FF'; g.font = '800 30px Rubik, Arial'; g.textAlign = 'center'; g.fillText(s.r.nome, 128, 60); g.fillStyle = '#A9B5D1'; g.font = '700 22px Rubik, Arial'; g.fillText(s.r.tipo === 'codigo' ? 'digitar código' : 'sequência de setas', 128, 105); s.sc.t.needsUpdate = true; }
      }
      v.turrets && v.turrets.forEach((tu, i) => { turretObjs[i].ring.material.color.set(tu.pid ? '#3DDC84' : '#FF4D4D'); });
      const seen = new Set();
      for (const p of players) {
        if (p.id === myId || !p.inSub) continue;
        seen.add(p.id);
        let a = avatars.get(p.id);
        if (!a) {
          const stn = p.stations && p.stations[0], col = stn ? STATIONS[stn].cor : '#8C96AB';
          const grp = avatar(col, SKINS[p.look % SKINS.length], HAIRS[(p.look >> 3) % HAIRS.length]);
          const lb = nameLabel(p.name, col); lb.position.y = 2.0; grp.add(lb);
          root.add(grp); a = { grp, x: p.pos.x, z: p.pos.z, y: p.pos.y || 0, yaw: p.pos.yaw }; avatars.set(p.id, a);
        }
        const k = Math.min(1, dt * 10), px = a.x, pz = a.z;
        a.x = lerp(a.x, p.pos.x, k); a.z = lerp(a.z, p.pos.z, k); a.y = lerp(a.y, p.pos.y || 0, k);
        let dy = p.pos.yaw - a.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); a.yaw += dy * k;
        const sp = Math.hypot(a.x - px, a.z - pz) / Math.max(dt, 1e-3), u = a.grp.userData;
        u.walk += sp * dt * 7; const sw = Math.min(1, sp / 2.5);
        a.grp.position.set(a.x, a.y, a.z); a.grp.rotation.y = a.yaw;
        const busy = p.pos.op === 'rep' || p.pos.op === 'tur';
        const fallen = flash > 0.9;
        u.spine.rotation.z = lerp(u.spine.rotation.z, fallen ? -1.2 : 0, k);
        u.hips.position.y = lerp(u.hips.position.y, fallen ? 0.35 : 0.9, k);
        u.legs[0].rotation.z = Math.sin(u.walk) * 0.6 * sw; u.legs[1].rotation.z = -Math.sin(u.walk) * 0.6 * sw;
        const arm = busy ? 1.3 + Math.sin(t * 14 + u.phase) * 0.25 : 0.1 + Math.sin(u.walk) * 0.5 * sw;
        u.arms[0].rotation.z = lerp(u.arms[0].rotation.z, arm, k); u.arms[1].rotation.z = lerp(u.arms[1].rotation.z, busy ? 1.3 + Math.cos(t * 14 + u.phase) * 0.25 : 0.1 - Math.sin(u.walk) * 0.5 * sw, k);
        if (v.phase === 'salvos') { u.arms[0].rotation.z = u.arms[1].rotation.z = 2.9 + Math.sin(t * 8 + u.phase) * 0.3; }
      }
      for (const [id, a] of avatars) if (!seen.has(id)) { root.remove(a.grp); avatars.delete(id); }
    },
  };
}

// ================= FUNDO DO MAR (vista das torretas) =================
export function createUnderwater() {
  const scene = new THREE.Scene();
  const fogC = new THREE.Color('#0b4a6e');
  scene.background = fogC; scene.fog = new THREE.FogExp2(fogC, 0.022);
  scene.add(new THREE.HemisphereLight('#bfe6ff', '#02121f', 1.6));
  const sunL = new THREE.DirectionalLight('#d8f2ff', 1.4); sunL.position.set(5, 30, 8); scene.add(sunL);
  const sub = makeSub(); scene.add(sub);
  // raios de luz
  const rayM = new THREE.MeshBasicMaterial({ color: '#bfe9ff', transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  for (let i = 0; i < 14; i++) { const r = new THREE.Mesh(new THREE.PlaneGeometry(3 + Math.random() * 4, 70), rayM); r.position.set((Math.random() - 0.5) * 80, 10, (Math.random() - 0.5) * 80); r.rotation.set(0.2, Math.random() * Math.PI, 0.15); scene.add(r); }
  // partículas
  const N = 900, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 90; pos[i * 3 + 1] = (Math.random() - 0.5) * 40; pos[i * 3 + 2] = (Math.random() - 0.5) * 90; }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const motes = new THREE.Points(pg, new THREE.PointsMaterial({ color: '#cfefff', size: 0.12, transparent: true, opacity: 0.6, depthWrite: false })); scene.add(motes);
  const cre = { mega: makeMegalodon(), orca: makeOrca() };
  scene.add(cre.mega, cre.orca);
  // mísseis e explosões
  const misM = new THREE.MeshStandardMaterial({ color: '#dfe5ee', metalness: 0.6, roughness: 0.3 });
  const trailT = glow('#FFB25A'), boomT = glow('#FF7A1A');
  const missiles = new Map(), booms = [];
  const ports = sub.userData.turrets;
  return {
    scene, sub, cre, ports,
    creaturePositions: {},
    update(t, dt, v) {
      const T = v.t2 || 0;
      sub.userData.prop.rotation.x += dt * (v.phase === 'salvos' ? 6 : 1.5);
      if (v.phase === 'salvos') sub.position.y = Math.min(30, (v.endT || 0) * 4);
      else if (v.phase === 'afundou') { sub.position.y = -(v.endT || 0) * 2; sub.rotation.z = Math.min(0.5, (v.endT || 0) * 0.1); }
      else { sub.position.y = 0; sub.rotation.z = 0; }
      for (const k of ['mega', 'orca']) {
        const c = v.cre ? v.cre[k] : null;
        const p = creaturePos(k, c, T);
        const g = cre[k];
        g.position.set(p.x, p.y, p.z); g.rotation.y = p.yaw;
        g.rotation.z = c && c.dead ? Math.min(Math.PI, (T - c.deadT) * 1.5) : 0;
        animateCreature(g, t);
        this.creaturePositions[k] = p;
      }
      // mísseis
      const live = new Set();
      for (const mm of v.missiles || []) {
        live.add(mm.id);
        let o = missiles.get(mm.id);
        if (!o) {
          const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.9, 10), misM);
          const tr = new THREE.Sprite(new THREE.SpriteMaterial({ map: trailT, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); tr.scale.setScalar(1.4); mesh.add(tr); tr.position.y = -0.5;
          scene.add(mesh);
          const from = ports[mm.turret].clone().add(sub.position);
          let to;
          if (mm.target && this.creaturePositions[mm.target]) { const cp = this.creaturePositions[mm.target]; to = new THREE.Vector3(cp.x, cp.y, cp.z); }
          else if (mm.dir) to = from.clone().add(new THREE.Vector3(mm.dir[0], mm.dir[1], mm.dir[2]).multiplyScalar(40));
          else to = from.clone().add(new THREE.Vector3(0, 0, ports[mm.turret].z > 0 ? 40 : -40));
          o = { mesh, from, to, boomed: false, target: mm.target, t0: T }; missiles.set(mm.id, o);
        }
        const k = Math.min(1, (T - mm.t0) / 0.7);
        if (o.target && this.creaturePositions[o.target]) { const cp = this.creaturePositions[o.target]; o.to.set(cp.x, cp.y, cp.z); }
        o.mesh.position.lerpVectors(o.from, o.to, k);
        const d = o.to.clone().sub(o.from).normalize(); o.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
        o.mesh.visible = k < 1;
        if (k >= 1 && !o.boomed) {
          o.boomed = true;
          if (o.target) { const b = new THREE.Sprite(new THREE.SpriteMaterial({ map: boomT, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); b.position.copy(o.to); scene.add(b); booms.push({ b, life: 0.8 }); }
        }
      }
      for (const [id, o] of missiles) if (!live.has(id)) { scene.remove(o.mesh); missiles.delete(id); }
      for (const b of booms) { b.life -= dt; b.b.scale.setScalar(2 + (0.8 - b.life) * 14); b.b.material.opacity = Math.max(0, b.life / 0.8); if (b.life <= 0) scene.remove(b.b); }
      for (let i = booms.length - 1; i >= 0; i--) if (booms[i].life <= 0) booms.splice(i, 1);
      motes.rotation.y += dt * 0.01;
    },
  };
}
