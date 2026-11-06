// Mundo externo: céu, mar, nuvens, respingo da queda
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { buildPlane } from './plane.js';

const FT = 0.3048;
const ALT_SCALE = 0.32;   // altitude visual (estilizada) para o mar ficar visível

export function puffTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export const oceanVert = `
varying vec3 vWorld;
void main(){ vec4 w = modelMatrix * vec4(position,1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const oceanFrag = `
uniform float uTime; uniform vec2 uOffset; uniform vec3 uSun; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uHorizon;
varying vec3 vWorld;
float uDetail;
float h(vec2 p){
  return sin(p.x*0.018+uTime*0.7)*0.6 + sin(p.y*0.027-uTime*0.9)*0.45 + sin((p.x+p.y)*0.05+uTime*1.3)*0.25*uDetail
       + sin((p.x*0.6-p.y)*0.11+uTime*1.9)*0.12*uDetail;
}
void main(){
  vec2 p = vWorld.xz + uOffset;
  float dist = length(vWorld.xz - cameraPosition.xz) + abs(cameraPosition.y - vWorld.y);
  uDetail = 1.0 - smoothstep(150.0, 900.0, dist);
  float e = 2.0;
  vec3 n = normalize(vec3(h(p-vec2(e,0.))-h(p+vec2(e,0.)), 2.2, h(p-vec2(0.,e))-h(p+vec2(0.,e))));
  vec3 V = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
  vec3 col = mix(uDeep, uShallow, 0.35 + 0.4*n.x);
  col = mix(col, uHorizon, fres*0.65);
  vec3 Hh = normalize(uSun + V);
  float spec = pow(max(dot(n, Hh), 0.0), 120.0) * 1.6 * (0.3 + 0.7*uDetail);
  col += vec3(1.0,0.95,0.85)*spec;
  float d = length(vWorld.xz - cameraPosition.xz);
  float fog = smoothstep(1500.0, 9000.0, d);
  col = mix(col, uHorizon, fog);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createWorld(renderer) {
  const scene = new THREE.Scene();
  const sun = new THREE.Vector3();
  const sky = new Sky(); sky.scale.setScalar(20000);
  const u = sky.material.uniforms;
  u.turbidity.value = 2.2; u.rayleigh.value = 1.1; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
  sun.setFromSphericalCoords(1, THREE.MathUtils.degToRad(62), THREE.MathUtils.degToRad(155));
  u.sunPosition.value.copy(sun);
  scene.add(sky);

  // ambiente para reflexos
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); envScene.add(sky.clone());
  scene.environment = pmrem.fromScene(envScene, 0.02).texture;

  scene.add(new THREE.HemisphereLight('#cfe6ff', '#3a6b8a', 0.9));
  const dir = new THREE.DirectionalLight('#fff4e0', 2.6); dir.position.copy(sun).multiplyScalar(100); scene.add(dir);

  // mar
  const oceanMat = new THREE.ShaderMaterial({
    vertexShader: oceanVert, fragmentShader: oceanFrag,
    uniforms: {
      uTime: { value: 0 }, uOffset: { value: new THREE.Vector2() }, uSun: { value: sun.clone().normalize() },
      uDeep: { value: new THREE.Color('#0b4f78') }, uShallow: { value: new THREE.Color('#1b86a8') }, uHorizon: { value: new THREE.Color('#a9cde6') },
    },
  });
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), oceanMat);
  ocean.rotation.x = -Math.PI / 2; scene.add(ocean);

  // nuvens
  const puff = puffTexture();
  const clouds = new THREE.Group(); scene.add(clouds);
  const cloudList = [];
  const rnd = (a, b) => a + Math.random() * (b - a);
  for (let i = 0; i < 46; i++) {
    const c = new THREE.Group();
    const n = 5 + Math.floor(Math.random() * 6);
    const sz = rnd(40, 90);
    for (let k = 0; k < n; k++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, toneMapped: false, opacity: rnd(0.55, 0.8), color: new THREE.Color().setHSL(0.6, 0.25, rnd(0.93, 1)) }));
      const s = sz * rnd(0.7, 1.4);
      sp.scale.set(s * 1.4, s, 1);
      sp.position.set(rnd(-sz, sz) * 1.2, rnd(-sz * 0.15, sz * 0.25), rnd(-sz, sz) * 0.8);
      c.add(sp);
    }
    const altFt = rnd(1500, 7500);
    const zz = rnd(160, 1400) * (Math.random() < 0.5 ? -1 : 1);
    c.userData = { altFt, x: rnd(-1800, 1800), z: zz };
    clouds.add(c); cloudList.push(c);
  }

  // avião
  const plane = buildPlane();
  scene.add(plane.group);

  // respingo
  const splash = new THREE.Group(); scene.add(splash);
  const drops = [];
  for (let i = 0; i < 90; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 }));
    splash.add(sp); drops.push({ sp, v: new THREE.Vector3(), life: 0 });
  }
  let splashOn = false;
  function triggerSplash(at) {
    splashOn = true;
    for (const d of drops) {
      d.sp.position.copy(at).add(new THREE.Vector3(rnd(-12, 12), 0, rnd(-6, 6)));
      d.v.set(rnd(-18, 18), rnd(14, 48), rnd(-14, 14)); d.life = rnd(1.4, 2.6);
      d.sp.scale.setScalar(rnd(6, 14)); d.sp.material.opacity = 0.95;
    }
  }

  let scroll = 0;
  return {
    scene, plane, sun,
    update(t, dt, v) {
      // v: {alt, speed, pitch, trim, throttle, phase, endT, shake}
      const oceanY = -Math.max(0, v.alt) * FT * ALT_SCALE - 4;
      ocean.position.y = oceanY;
      const spd = v.speed * 0.5144 * 0.9;
      scroll += spd * dt;
      oceanMat.uniforms.uTime.value = t;
      oceanMat.uniforms.uOffset.value.set(scroll, 0);
      for (const c of cloudList) {
        const d = c.userData;
        d.x -= spd * dt * 1.4;
        if (d.x < -2000) { d.x += 4000; d.z = rnd(160, 1400) * (Math.random() < 0.5 ? -1 : 1); }
        c.position.set(d.x, oceanY + d.altFt * FT * ALT_SCALE, d.z);
      }
      const g = plane.group;
      let pitch = THREE.MathUtils.degToRad(v.pitch);
      let y = Math.sin(t * 0.8) * 0.4;
      if (v.phase === 'queda') {
        const e = v.endT;
        pitch = THREE.MathUtils.lerp(pitch, -0.55, Math.min(1, e * 1.5));
        y = -Math.min(18, e * e * 6);
        if (!splashOn && e > 0.15) triggerSplash(new THREE.Vector3(8, oceanY, 0));
      } else splashOn = splashOn && false;
      g.rotation.z = THREE.MathUtils.lerp(g.rotation.z, pitch, 0.08);
      g.rotation.x = Math.sin(t * 0.5) * 0.03 + (v.shake ? (Math.random() - 0.5) * 0.02 : 0);
      g.position.y = y + (v.shake ? (Math.random() - 0.5) * 0.12 : 0);
      plane.update(t, v);
      for (const d of drops) {
        if (d.life <= 0) { d.sp.material.opacity = 0; continue; }
        d.life -= dt; d.v.y -= 30 * dt; d.sp.position.addScaledVector(d.v, dt);
        d.sp.material.opacity = Math.max(0, Math.min(0.95, d.life));
        d.sp.scale.multiplyScalar(1 + dt * 0.6);
      }
    },
    resetSplash() { splashOn = false; for (const d of drops) { d.life = 0; d.sp.material.opacity = 0; } },
  };
}
