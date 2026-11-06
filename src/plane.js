// Modelo 3D procedural de um Boeing 737 MAX 8 (proporções reais aproximadas, em metros)
// Eixos: nariz para +X, cima +Y, asa direita para +Z.
import * as THREE from 'three';

export const NAVY = '#14224A';
export const ORANGE = '#FF7A1A';

const L = 39.5;          // comprimento da fuselagem
const R = 1.9;           // raio
const X0 = -L / 2;       // cauda
const smooth = t => t * t * (3 - 2 * t);

// Perfil da fuselagem: s=0 cauda, s=1 nariz -> {cy, ry, rz}
function profile(s) {
  let ry = R * 1.04, rz = R, cy = 0;
  if (s > 0.84) {                     // nariz arredondado e levemente caído
    const t = (s - 0.84) / 0.16;
    const k = Math.pow(Math.max(0, 1 - Math.pow(t, 2.3)), 0.5);
    ry *= k; rz *= k;
    cy = -0.28 * R * t * t;
  } else if (s < 0.3) {               // cone de cauda com "upsweep"
    const t = (0.3 - s) / 0.3;
    ry = R * 1.04 * (1 - 0.8 * Math.pow(t, 1.4));
    rz = R * (1 - 0.84 * Math.pow(t, 1.3));
    cy = R * 0.6 * Math.pow(t, 1.5);
  }
  return { cy, ry: Math.max(ry, 0.02), rz: Math.max(rz, 0.02) };
}
export function fuselageTop(x) { const s = (x - X0) / L; const p = profile(s); return p.cy + p.ry; }
export function fuselageBottom(x) { const s = (x - X0) / L; const p = profile(s); return p.cy - p.ry; }

function fuselageGeometry() {
  const NS = 160, NA = 64;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= NS; i++) {
    const s = i / NS;
    const x = X0 + s * L;
    const { cy, ry, rz } = profile(s);
    for (let j = 0; j <= NA; j++) {
      const th = (j / NA) * Math.PI * 2;
      pos.push(x, cy + Math.cos(th) * ry, Math.sin(th) * rz);
      uv.push(s, j / NA);
    }
  }
  for (let i = 0; i < NS; i++) for (let j = 0; j < NA; j++) {
    const a = i * (NA + 1) + j, b = a + NA + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Pintura (livery) desenhada em canvas: janelas, portas, faixa, nome da companhia
function liveryTexture() {
  const W = 4096, H = 1280;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const yOf = th => (th / (Math.PI * 2)) * H;      // ângulo -> y
  const xOf = s => s * W;                           // comprimento -> x
  // base
  g.fillStyle = '#F7F9FC'; g.fillRect(0, 0, W, H);
  // barriga cinza-clara
  g.fillStyle = '#D9DEE7'; g.fillRect(0, yOf(Math.PI * 0.72), W, yOf(Math.PI * 0.56));
  // faixa azul-marinho e laranja abaixo das janelas
  for (const side of [1, -1]) {
    const base = side > 0 ? Math.PI / 2 : Math.PI * 1.5;
    const off = th => base + side * th;
    const band = (th, h, col, s0 = 0.04, s1 = 0.93) => {
      g.fillStyle = col;
      const y0 = yOf(off(th)), y1 = yOf(off(th + h));
      g.fillRect(xOf(s0), Math.min(y0, y1), xOf(s1 - s0), Math.abs(y1 - y0));
    };
    band(0.16, 0.10, NAVY, 0.05, 0.9);
    band(0.27, 0.035, ORANGE, 0.05, 0.9);
    // janelas
    g.fillStyle = '#1B2436';
    const wy = yOf(off(-0.2));
    for (let s = 0.315; s < 0.815; s += 0.0078) {
      if (Math.abs(s - 0.5) < 0.012 || Math.abs(s - 0.525) < 0.006) continue; // saídas sobre a asa
      roundRect(g, xOf(s) - 9, wy - 15, 18, 30, 8); g.fill();
    }
    // portas
    g.strokeStyle = '#9AA3B5'; g.lineWidth = 4;
    for (const s of [0.84, 0.29]) { roundRect(g, xOf(s) - 30, wy - 45, 60, 150 * side > 0 ? 150 : 150, 14); g.stroke(); }
    for (const s of [0.5, 0.525]) { roundRect(g, xOf(s) - 16, wy - 26, 32, 52, 8); g.stroke(); }
    // nome da companhia
    g.save();
    const ty = yOf(off(-0.62)), tx = xOf(0.62);
    g.translate(tx, ty);
    if (side < 0) g.rotate(Math.PI);
    g.fillStyle = NAVY; g.font = '900 120px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('HORIZONTE', 0, 0);
    g.fillStyle = ORANGE; g.beginPath(); g.arc(-420, 0, 46, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#F7F9FC'; g.fillRect(-470, 6, 100, 9); g.fillRect(-470, 24, 100, 9);
    g.restore();
    // matrícula
    g.save(); g.translate(xOf(0.17), yOf(off(-0.25))); if (side < 0) g.rotate(Math.PI);
    g.fillStyle = '#5A6378'; g.font = '700 46px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('PR-HZM', 0, 0); g.restore();
  }
  // janelas da cabine de comando (envolvem o topo do nariz)
  g.fillStyle = '#121A2A';
  const s0 = 0.954, s1 = 0.967;
  const panes = [[0.04, 0.15], [0.17, 0.28], [0.3, 0.37]];
  for (const [a, b] of panes) {
    for (const side of [1, -1]) {
      const y0 = side > 0 ? yOf(a * Math.PI) : yOf(Math.PI * 2 - b * Math.PI);
      const y1 = side > 0 ? yOf(b * Math.PI) : yOf(Math.PI * 2 - a * Math.PI);
      g.beginPath();
      g.moveTo(xOf(s0 + a * 0.01), y0); g.lineTo(xOf(s1 - a * 0.006), y0);
      g.lineTo(xOf(s1 - b * 0.012), y1); g.lineTo(xOf(s0 + 0.002), y1); g.closePath(); g.fill();
    }
  }
  // cone da cauda (APU) cinza
  g.fillStyle = '#B9C0CC'; g.fillRect(0, 0, xOf(0.012), H);
  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

// Superfície tipo asa: planform (x,z) -> placa com espessura afinando, diedro
function liftingSurface(pts, { root = 0.42, tipScale = 0.35, dihedral = 0, zRoot, zTip, bevel = 0.1 }) {
  const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: root, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 3, curveSegments: 4 });
  g.rotateX(Math.PI / 2);         // forma Y -> Z (envergadura), extrusão -> -Y
  g.translate(0, root / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    const f = Math.min(1, Math.max(0, (z - zRoot) / (zTip - zRoot)));
    p.setY(i, p.getY(i) * (1 - (1 - tipScale) * f) + (z - zRoot) * Math.tan(dihedral));
  }
  g.computeVertexNormals();
  return g;
}
function mirrorZ(geo) {
  const g = geo.clone();
  g.scale(1, 1, -1);
  const idx = g.index;
  if (idx) { for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i + 1); idx.setX(i + 1, idx.getX(i + 2)); idx.setX(i + 2, a); } }
  else {
    for (const name of Object.keys(g.attributes)) {
      const at = g.attributes[name], n = at.itemSize;
      for (let i = 0; i < at.count; i += 3) for (let k = 0; k < n; k++) {
        const a = at.array[(i + 1) * n + k]; at.array[(i + 1) * n + k] = at.array[(i + 2) * n + k]; at.array[(i + 2) * n + k] = a;
      }
    }
  }
  g.computeVertexNormals();
  return g;
}

function logoTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = ORANGE; g.beginPath(); g.arc(128, 128, 110, 0, Math.PI * 2); g.fill();
  g.fillStyle = NAVY; g.fillRect(0, 140, 256, 22); g.fillRect(0, 182, 256, 22);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function glowTexture(color) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.25, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function engine(mats) {
  const grp = new THREE.Group();
  const prof = [[0.48, 0], [0.62, 0.5], [0.93, 1.7], [1.06, 2.8], [1.04, 3.7], [0.97, 4.3], [0.88, 4.45], [0.8, 4.3], [0.78, 3.6]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const nac = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), mats.navy);
  nac.rotation.z = -Math.PI / 2; grp.add(nac);
  // anel da entrada (lip) metálico
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.075, 12, 48), mats.metal);
  lip.rotation.y = Math.PI / 2; lip.position.x = 4.4; grp.add(lip);
  // ventilador
  const fan = new THREE.Group(); fan.position.x = 3.65;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.79, 40), mats.dark); disc.rotation.y = Math.PI / 2; disc.position.x = -0.05; fan.add(disc);
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.6, 24), mats.metal); spinner.rotation.z = -Math.PI / 2; spinner.position.x = 0.25; fan.add(spinner);
  const bladeGeo = new THREE.BoxGeometry(0.03, 0.56, 0.2);
  for (let i = 0; i < 22; i++) {
    const b = new THREE.Mesh(bladeGeo, mats.blade);
    const a = (i / 22) * Math.PI * 2;
    b.position.set(0, Math.cos(a) * 0.5, Math.sin(a) * 0.5); b.rotation.x = -a; b.rotation.y = 0.75;
    fan.add(b);
  }
  grp.add(fan); grp.userData.fan = fan;
  // bocal de escape
  const plug = new THREE.Mesh(new THREE.LatheGeometry([[0.001, -1.1], [0.2, -0.65], [0.42, 0.05]].map(([r, y]) => new THREE.Vector2(r, y)), 24), mats.metal);
  plug.rotation.z = -Math.PI / 2; grp.add(plug);
  // faixa laranja na nacele
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.065, 1.065, 0.18, 48, 1, true), mats.orange);
  ring.rotation.z = Math.PI / 2; ring.position.x = 2.9; grp.add(ring);
  return grp;
}

export function buildPlane() {
  const plane = new THREE.Group();
  const mats = {
    body: new THREE.MeshPhysicalMaterial({ map: liveryTexture(), roughness: 0.32, metalness: 0.15, clearcoat: 0.6, clearcoatRoughness: 0.25 }),
    wing: new THREE.MeshStandardMaterial({ color: '#C9CFD9', roughness: 0.45, metalness: 0.35 }),
    navy: new THREE.MeshPhysicalMaterial({ color: NAVY, roughness: 0.35, metalness: 0.2, clearcoat: 0.5 }),
    orange: new THREE.MeshStandardMaterial({ color: ORANGE, roughness: 0.4 }),
    metal: new THREE.MeshStandardMaterial({ color: '#B8BEC8', roughness: 0.25, metalness: 0.9 }),
    dark: new THREE.MeshStandardMaterial({ color: '#0B0F18', roughness: 0.8 }),
    blade: new THREE.MeshStandardMaterial({ color: '#2A303C', roughness: 0.4, metalness: 0.7 }),
  };

  const fus = new THREE.Mesh(fuselageGeometry(), mats.body);
  plane.add(fus);

  // ----- asas -----
  const wy = -R * 0.62;
  const wingPts = [[3.2, 1.2], [-3.6, 16.6], [-5.2, 16.6], [-3.4, 6.2], [-4.6, 1.2]];
  const wingGeo = liftingSurface(wingPts, { root: 0.5, tipScale: 0.3, dihedral: THREE.MathUtils.degToRad(6), zRoot: 1.2, zTip: 16.6, bevel: 0.14 });
  const wingR = new THREE.Mesh(wingGeo, mats.wing); wingR.position.y = wy;
  const wingL = new THREE.Mesh(mirrorZ(wingGeo), mats.wing); wingL.position.y = wy;
  plane.add(wingR, wingL);
  // carenagem asa-fuselagem
  const fair = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mats.body);
  fair.scale.set(6.2, 0.9, 1.75); fair.position.set(-0.8, -R * 0.7, 0); plane.add(fair);
  fair.material = new THREE.MeshStandardMaterial({ color: '#D9DEE7', roughness: 0.4, metalness: 0.15 });

  // winglets "AT" (divididos para cima e para baixo) — marca do 737 MAX
  const tipY = wy + (16.6 - 1.2) * Math.tan(THREE.MathUtils.degToRad(6));
  for (const side of [1, -1]) {
    const up = new THREE.Shape([[-3.4, 0], [-4.9, 2.7], [-5.6, 2.75], [-5.15, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
    const upG = new THREE.ExtrudeGeometry(up, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 });
    const m = new THREE.Mesh(upG, mats.navy); m.position.set(0, tipY + 0.05, side * 16.55 - 0.05); m.rotation.x = side * -0.1; plane.add(m);
    const dn = new THREE.Shape([[-3.7, 0], [-4.6, -1.15], [-5.0, -1.15], [-4.9, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
    const dnG = new THREE.ExtrudeGeometry(dn, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 });
    const m2 = new THREE.Mesh(dnG, mats.navy); m2.position.set(0, tipY, side * 16.55 - 0.04); m2.rotation.x = side * 0.15; plane.add(m2);
  }

  // ----- motores LEAP-1B -----
  const engines = [];
  for (const side of [1, -1]) {
    const e = engine(mats);
    const ez = side * 5.0;
    const ey = wy + (5.0 - 1.2) * Math.tan(THREE.MathUtils.degToRad(6)) - 1.15;
    e.position.set(0.1, ey, ez);
    plane.add(e); engines.push(e);
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.9, 0.28), mats.wing);
    pylon.position.set(0.4, ey + 0.95, ez); pylon.rotation.z = 0.08; plane.add(pylon);
  }

  // ----- deriva (cauda vertical) -----
  const finPts = [[-11.2, -0.2], [-13.2, 0.9], [-17.4, 7.1], [-19.4, 7.1], [-20.1, 0.2], [-19.6, -0.2]];
  const finShape = new THREE.Shape(finPts.map(([x, y]) => new THREE.Vector2(x, y)));
  const finG = new THREE.ExtrudeGeometry(finShape, { depth: 0.26, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.09, bevelSegments: 3 });
  finG.translate(0, 0, -0.13);
  const fin = new THREE.Mesh(finG, mats.navy);
  fin.position.y = fuselageTop(-15.5) - 0.35; plane.add(fin);
  const logoMat = new THREE.MeshStandardMaterial({ map: logoTexture(), transparent: true, roughness: 0.4 });
  for (const side of [1, -1]) {
    const lg = new THREE.Mesh(new THREE.CircleGeometry(1.15, 40), logoMat);
    lg.position.set(-17.0, fin.position.y + 3.4, side * 0.25); if (side < 0) lg.rotation.y = Math.PI;
    plane.add(lg);
  }

  // ----- estabilizador horizontal (gira com o compensador / MCAS!) -----
  const stab = new THREE.Group();
  const hx = -16.6, hy = fuselageBottom(-17) + 1.15;
  stab.position.set(hx, hy, 0);
  const stabPts = [[1.6, 0.3], [-2.0, 7.0], [-3.2, 7.0], [-2.5, 0.3]];
  const stabGeo = liftingSurface(stabPts, { root: 0.26, tipScale: 0.4, dihedral: THREE.MathUtils.degToRad(7), zRoot: 0.3, zTip: 7, bevel: 0.08 });
  const sR = new THREE.Mesh(stabGeo, mats.wing), sL = new THREE.Mesh(mirrorZ(stabGeo), mats.wing);
  stab.add(sR, sL);
  // ponteiras laranjas para destacar o movimento
  for (const side of [1, -1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.2, 0.14), mats.orange);
    tip.position.set(-2.6, 6.7 * Math.tan(THREE.MathUtils.degToRad(7)), side * 7.0); stab.add(tip);
  }
  plane.add(stab);

  // ----- luzes de navegação -----
  const lights = [];
  const addLight = (color, pos, size, blink) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(color), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    sp.position.copy(pos); sp.scale.setScalar(size); plane.add(sp); lights.push({ sp, blink, size });
  };
  addLight('#ff2a2a', new THREE.Vector3(-4.4, tipY + 0.1, -16.7), 1.6, 0);
  addLight('#22ff6a', new THREE.Vector3(-4.4, tipY + 0.1, 16.7), 1.6, 0);
  addLight('#ffffff', new THREE.Vector3(-5.0, tipY + 0.1, -16.7), 2.6, 1);
  addLight('#ffffff', new THREE.Vector3(-5.0, tipY + 0.1, 16.7), 2.6, 1);
  addLight('#ff3030', new THREE.Vector3(-2, R * 1.05, 0), 2.0, 2);
  addLight('#ff3030', new THREE.Vector3(-2, -R * 1.1, 0), 2.0, 2);
  addLight('#ffffff', new THREE.Vector3(-19.9, 0.75, 0), 1.2, 0);

  plane.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });

  return {
    group: plane, stab, engines, lights,
    update(t, { trim = 5, throttle = 90 } = {}) {
      stab.rotation.z = THREE.MathUtils.lerp(stab.rotation.z, (5 - trim) * 0.035, 0.2);
      for (const e of engines) e.userData.fan.rotation.x += 0.15 + throttle * 0.004;
      for (const l of lights) {
        let a = 1;
        if (l.blink === 1) a = (t % 1.2) < 0.08 ? 1 : 0;
        if (l.blink === 2) a = 0.25 + 0.75 * Math.max(0, Math.sin(t * 6));
        l.sp.material.opacity = a; l.sp.scale.setScalar(l.size * (0.6 + 0.4 * a));
      }
    },
  };
}
