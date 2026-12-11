// CHRISTMAS CITY RP - client (Three.js r128 + Socket.IO)
(() => {
'use strict';
const SERVER = window.SERVER_URL || '';
const $ = id => document.getElementById(id);
const isTouch = matchMedia('(pointer:coarse)').matches || ('ontouchstart' in window);
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const PI = Math.PI;
function mulberry(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const RW = mulberry(77), rr = (a, b) => a + RW() * (b - a);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function lerpAngle(a, b, t) { const d = ((b - a + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI; return a + d * t; }
if (isTouch) document.body.classList.add('touch');

// ================= RENDERER / SCENE =================
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, powerPreference: 'high-performance' });
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a1030);
scene.fog = new THREE.Fog(0x0a1030, 70, 300);
const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 700);
scene.add(new THREE.HemisphereLight(0x7088d8, 0x20284a, 0.8));
const moon = new THREE.DirectionalLight(0xaabfff, 0.85);
moon.position.set(-60, 100, -40);
Object.assign(moon.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 10, far: 260 });
moon.shadow.bias = -0.0006;
scene.add(moon, moon.target);

const Q = { low: { dpr: 1, shadow: 0, snow: 500 }, medium: { dpr: 1.25, shadow: 1024, snow: 1200 }, high: { dpr: 2, shadow: 2048, snow: 2500 } };
let quality = store.get('ccq'); if (!Q[quality]) quality = isTouch ? 'medium' : 'high';
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);

// ================= HELPERS =================
const M = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
const SNOW = M(0xf4f8ff), WOOD = M(0x6b4423), DARK = M(0x2a2f45), REDM = M(0xc62828);
const cols = [], circs = [];
const addCol = (x, z, w, d) => cols.push({ x1: x - w / 2, x2: x + w / 2, z1: z - d / 2, z2: z + d / 2 });
const addCirc = (x, z, r) => circs.push({ x, z, r });
function box(w, h, d, mat, x, y, z, cast = true, parent = scene) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m;
}
function canvasTex(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  t.anisotropy = 4; return t;
}
const GLOW = canvasTex(64, 64, (g) => {
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.3, 'rgba(255,255,255,.6)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
});
const facCache = {};
function wallMat(base, cw, rh) {
  cw = Math.max(2, cw); rh = Math.max(2, rh);
  const k = base + cw + 'x' + rh;
  if (facCache[k]) return facCache[k];
  const W = cw * 16, H = rh * 16;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const c2 = document.createElement('canvas'); c2.width = W; c2.height = H; const g2 = c2.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, W, H); g2.fillStyle = '#000'; g2.fillRect(0, 0, W, H);
  const rnd = mulberry(cw * 31 + rh * 7 + base.length);
  for (let i = 0; i < cw; i++) for (let j = 0; j < rh; j++) {
    const lit = rnd() > 0.3;
    g.fillStyle = lit ? '#ffd98a' : '#1b2238'; g.fillRect(i * 16 + 3, j * 16 + 3, 10, 10);
    if (lit) { g2.fillStyle = '#b8893a'; g2.fillRect(i * 16 + 3, j * 16 + 3, 10, 10); }
  }
  const em = new THREE.CanvasTexture(c2);
  const mat = new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(c), emissive: 0xffffff, emissiveMap: em });
  const top = M(0x3a3f5a);
  return facCache[k] = [mat, mat, top, top, mat, mat];
}
function signMesh(text, w, h, x, y, z, ry, bg, fg, font) {
  const t = canvasTex(256, Math.round(256 * h / w), (g, cw, ch) => {
    g.fillStyle = bg || '#7a1218'; g.fillRect(0, 0, cw, ch);
    g.strokeStyle = '#ffd24a'; g.lineWidth = 6; g.strokeRect(3, 3, cw - 6, ch - 6);
    g.fillStyle = fg || '#fff'; g.font = 'bold ' + (font || 36) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, cw / 2, ch / 2 + 2);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t }));
  m.position.set(x, y, z); m.rotation.y = ry || 0; scene.add(m); return m;
}
function pyramid(x, y, z, w, d, hh, mat) {
  const g = new THREE.Group(); g.position.set(x, y + hh / 2, z); g.scale.z = d / w;
  const m = new THREE.Mesh(new THREE.ConeGeometry(w * 0.78, hh, 4), mat); m.rotation.y = PI / 4; m.castShadow = true; g.add(m); scene.add(g);
}

// ---- Christmas bulbs (cheap glowing points, 3 twinkle groups) ----
const XC = [0xff3b3b, 0xffd24a, 0x4aa8ff, 0x4dff88, 0xff7ad9, 0xffffff];
const LG = [[], [], []]; let lgi = 0;
function bulb(x, y, z, c) { LG[lgi % 3].push(x, y, z, c === undefined ? XC[lgi % XC.length] : c); lgi++; }
function lightLine(a, b, sp, sag) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz), n = Math.max(2, Math.round(L / (sp || 1.6)));
  for (let i = 0; i <= n; i++) { const t = i / n; bulb(a[0] + dx * t, a[1] + dy * t - Math.sin(t * PI) * (sag === undefined ? 0.5 : sag), a[2] + dz * t); }
}
function outline(cx, y, cz, w, d, sp) {
  const x1 = cx - w / 2, x2 = cx + w / 2, z1 = cz - d / 2, z2 = cz + d / 2;
  lightLine([x1, y, z1], [x2, y, z1], sp); lightLine([x2, y, z1], [x2, y, z2], sp); lightLine([x2, y, z2], [x1, y, z2], sp); lightLine([x1, y, z2], [x1, y, z1], sp);
}
const lightMats = [];
function buildBulbs() {
  LG.forEach(arr => {
    const n = arr.length / 4, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), c = new THREE.Color();
    for (let i = 0; i < n; i++) { pos.set([arr[i * 4], arr[i * 4 + 1], arr[i * 4 + 2]], i * 3); c.setHex(arr[i * 4 + 3]); col.set([c.r, c.g, c.b], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({ size: 1.5, map: GLOW, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const p = new THREE.Points(g, mat); p.frustumCulled = false; scene.add(p); lightMats.push(mat);
  });
}

// ================= GROUND, ROADS, SKY =================
const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshLambertMaterial({
  map: canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#dfe8ff'; g.fillRect(0, 0, w, h); for (let i = 0; i < 600; i++) { g.fillStyle = RW() < .5 ? '#fff' : '#c4d2f4'; g.fillRect(RW() * w, RW() * h, 2, 2); } }, [90, 90]) }));
ground.rotation.x = -PI / 2; ground.receiveShadow = true; scene.add(ground);
const roadTex = canvasTex(64, 128, (g, w, h) => {
  g.fillStyle = '#8e9ab3'; g.fillRect(0, 0, w, h); g.fillStyle = '#a9b4cb'; g.fillRect(0, 0, 8, h); g.fillRect(w - 8, 0, 8, h);
  g.fillStyle = '#f4f8ff'; g.fillRect(0, 0, 3, h); g.fillRect(w - 3, 0, 3, h); g.fillStyle = '#6f7b96'; g.fillRect(17, 0, 6, h); g.fillRect(41, 0, 6, h);
  g.fillStyle = '#ffd24a'; g.fillRect(w / 2 - 1.5, 0, 3, h / 2);
}, [1, 13]);
const roadMat = new THREE.MeshLambertMaterial({ map: roadTex });
const r1 = new THREE.Mesh(new THREE.PlaneGeometry(12, 214), roadMat); r1.rotation.x = -PI / 2; r1.position.y = 0.03; r1.receiveShadow = true; scene.add(r1);
const r2 = new THREE.Mesh(new THREE.PlaneGeometry(12, 214), roadMat); r2.rotation.set(-PI / 2, 0, PI / 2); r2.position.y = 0.06; r2.receiveShadow = true; scene.add(r2);
const plaza = new THREE.Mesh(new THREE.CircleGeometry(17, 48), M(0xc9d4ec)); plaza.rotation.x = -PI / 2; plaza.position.y = 0.09; plaza.receiveShadow = true; scene.add(plaza);
[[14, 15, 0xc62828, .11], [15, 15.8, 0xffffff, .12], [15.8, 16.6, 0x2e8b4a, .11]].forEach(([a, b, c, y]) => { const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 64), M(c)); m.rotation.x = -PI / 2; m.position.y = y; scene.add(m); });
for (let i = 0; i < 72; i++) { const a = i / 72 * 2 * PI; bulb(Math.cos(a) * 16.3, 0.5, Math.sin(a) * 16.3); }

// stars, moon, hills
{
  const n = 700, p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const th = RW() * 2 * PI, ph = Math.acos(RW() * 0.95 + 0.05); p.set([450 * Math.sin(ph) * Math.cos(th), 450 * Math.cos(ph), 450 * Math.sin(ph) * Math.sin(th)], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.8, sizeAttenuation: false, fog: false })));
  const mo = new THREE.Mesh(new THREE.SphereGeometry(18, 24, 16), new THREE.MeshBasicMaterial({ color: 0xf2f6ff, fog: false })); mo.position.set(-220, 230, -320); scene.add(mo);
  const mg = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0x9fb4ff, blending: THREE.AdditiveBlending, fog: false, depthWrite: false })); mg.scale.set(130, 130, 1); mg.position.copy(mo.position); scene.add(mg);
  const hm = M(0xc3d0ee);
  for (let i = 0; i < 16; i++) { const a = i / 16 * 2 * PI, h = rr(40, 90), m = new THREE.Mesh(new THREE.ConeGeometry(rr(40, 70), h, 6), hm); m.position.set(Math.cos(a) * 250, h / 2 - 2, Math.sin(a) * 250); scene.add(m); }
}

// ================= INSTANCED PROPS =================
function forest(list, cast) {
  const parts = [[new THREE.CylinderGeometry(.35, .5, 3, 6), M(0x5a3a22), 1.5], [new THREE.ConeGeometry(3.4, 4.5, 8), M(0x1f6b3a), 4.5], [new THREE.ConeGeometry(2.6, 4, 8), M(0x2a7a46), 7], [new THREE.ConeGeometry(1.8, 3.4, 8), M(0x338a52), 9.2], [new THREE.ConeGeometry(1.05, 1.5, 8), SNOW, 10.8]];
  const o = new THREE.Object3D();
  parts.forEach(([geo, mat, y]) => {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((p, i) => { o.position.set(p[0], y * p[2], p[1]); o.scale.setScalar(p[2]); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    im.castShadow = cast; im.frustumCulled = false; scene.add(im);
  });
}
{ // outer forest
  const l = []; for (let i = 0; i < 160; i++) { const a = RW() * 2 * PI, d = rr(118, 190); l.push([Math.cos(a) * d, Math.sin(a) * d, rr(1.2, 2.2)]); }
  forest(l, false);
  // snow drifts
  const o = new THREE.Object3D(), im = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), SNOW, 90);
  for (let i = 0; i < 90; i++) { let x, z; do { x = rr(-105, 105); z = rr(-105, 105); } while (Math.abs(x) < 9 || Math.abs(z) < 9 || Math.hypot(x, z) < 20); o.position.set(x, 0, z); o.scale.set(rr(1.5, 3.5), rr(.4, .9), rr(1.5, 3.5)); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }
  im.frustumCulled = false; scene.add(im);
}
{ // street lamps with light pools
  const pts = [];
  for (let v = -90; v <= 90; v += 20) { if (Math.abs(v) < 18) continue; [7, -7].forEach(s => { pts.push([v, s]); pts.push([s, v]); }); }
  const o = new THREE.Object3D(), n = pts.length;
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(.15, .2, 6, 6), DARK, n);
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(.45, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe2a8 }), n);
  const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshBasicMaterial({ map: GLOW, color: 0xffcf90, transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false }), n);
  pts.forEach((p, i) => {
    o.scale.set(1, 1, 1); o.rotation.set(0, 0, 0);
    o.position.set(p[0], 3, p[1]); o.updateMatrix(); pole.setMatrixAt(i, o.matrix);
    o.position.set(p[0], 6.2, p[1]); o.updateMatrix(); head.setMatrixAt(i, o.matrix);
    o.position.set(p[0], 0.14, p[1]); o.rotation.x = -PI / 2; o.updateMatrix(); pool.setMatrixAt(i, o.matrix);
    bulb(p[0], 6.4, p[1], 0xffe2a8);
  });
  [pole, head, pool].forEach(m => { m.frustumCulled = false; scene.add(m); });
}

// ================= BUILDINGS =================
function house(x, z, w, d, h, col) {
  const wm = wallMat(col, Math.round(w / 2.6), Math.round(h / 2.6));
  box(w, h, d, wm, x, h / 2, z); addCol(x, z, w, d);
  pyramid(x, h, z, w + 1.2, d + 1.2, h * 0.6, SNOW);
  box(1.3, 2.6, 1.3, M(0x7a4a3a), x + w * 0.25, h + 1.8, z - d * 0.2); box(1.7, .4, 1.7, SNOW, x + w * 0.25, h + 3.2, z - d * 0.2, false);
  if (Math.abs(z) < 20) { const s = -Math.sign(z); box(2.2, 3.4, .25, M(0x8b1a1a), x, 1.7, z + s * (d / 2 + .05), false); lightLine([x - 1.3, 3.6, z + s * (d / 2 + .3)], [x + 1.3, 3.6, z + s * (d / 2 + .3)], .7, 0); }
  else { const s = -Math.sign(x); box(.25, 3.4, 2.2, M(0x8b1a1a), x + s * (w / 2 + .05), 1.7, z, false); lightLine([x + s * (w / 2 + .3), 3.6, z - 1.3], [x + s * (w / 2 + .3), 3.6, z + 1.3], .7, 0); }
  outline(x, h, z, w + .3, d + .3, 1.5);
}
function tower(x, z, w, h, d, col) {
  box(w, h, d, wallMat(col, Math.round(w / 2.4), Math.round(h / 2.6)), x, h / 2, z); addCol(x, z, w, d);
  box(w + 1, 1, d + 1, SNOW, x, h + .5, z); outline(x, h + 1, z, w + 1, d + 1, 1.6);
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(c => lightLine([x + c[0] * (w / 2 + .2), 1, z + c[1] * (d / 2 + .2)], [x + c[0] * (w / 2 + .2), h, z + c[1] * (d / 2 + .2)], 2, 0));
}
const DIRS = { '+x': [1, 0, PI / 2], '-x': [-1, 0, -PI / 2], '+z': [0, 1, 0], '-z': [0, -1, PI] };
function hall(cx, cz, w, d, h, door, wm, sign, peak) {
  const t = 1, dw = 7, dh = 5;
  [['+x', cx + w / 2, cz, t, d, true], ['-x', cx - w / 2, cz, t, d, true], ['+z', cx, cz + d / 2, w, t, false], ['-z', cx, cz - d / 2, w, t, false]].forEach(([n, x, z, sw, sd, alongZ]) => {
    if (n !== door) { box(sw, h, sd, wm, x, h / 2, z); addCol(x, z, sw, sd); return; }
    const len = alongZ ? sd : sw, seg = (len - dw) / 2, off = (dw + seg) / 2;
    [-1, 1].forEach(s => { const px = alongZ ? x : x + s * off, pz = alongZ ? z + s * off : z, bw = alongZ ? sw : seg, bd = alongZ ? seg : sd; box(bw, h, bd, wm, px, h / 2, pz); addCol(px, pz, bw, bd); });
    box(alongZ ? sw : dw, h - dh, alongZ ? dw : sd, wm, x, dh + (h - dh) / 2, z);
  });
  box(w, .2, d, M(0x6a5a7a), cx, .12, cz, false);
  box(w + 2, 1, d + 2, M(0x3a3f5a), cx, h + .5, cz); box(w + 2.4, .8, d + 2.4, SNOW, cx, h + 1.3, cz);
  if (peak) pyramid(cx, h + 1.7, cz, w + 3, d + 3, 7, SNOW);
  outline(cx, h, cz, w + 1.2, d + 1.2, 1.5);
  const dv = DIRS[door], dx = cx + dv[0] * (w / 2 + .6), dz = cz + dv[1] * (d / 2 + .6);
  signMesh(sign, 9, 2.4, dx, h - 1.8 + 0 * dz, dz, dv[2], '#7a1218', '#fff', 30);
  const e = door === '+x' || door === '-x';
  lightLine(e ? [dx, dh + .3, cz - dw / 2] : [cx - dw / 2, dh + .3, dz], e ? [dx, dh + .3, cz + dw / 2] : [cx + dw / 2, dh + .3, dz], .6, 0);
  return { dv };
}
function smallTree(x, z, s) {
  box(.6 * s, 1.2 * s, .6 * s, WOOD, x, .6 * s, z);
  [[2.4, 3.2, 2], [1.8, 2.6, 3.7], [1.2, 2.2, 5.2]].forEach(([r, h, y]) => { const m = new THREE.Mesh(new THREE.ConeGeometry(r * s, h * s, 10), M(0x1f6b3a)); m.position.set(x, y * s, z); m.castShadow = true; scene.add(m); });
  const st = new THREE.Mesh(new THREE.SphereGeometry(.35 * s, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe27a })); st.position.set(x, 6.6 * s, z); scene.add(st);
  for (let i = 0; i < 26; i++) { const t = i / 26, a = i * 2.4; bulb(x + Math.cos(a) * (2.2 * s) * (1 - t), (1.5 + t * 4.4) * s, z + Math.sin(a) * (2.2 * s) * (1 - t)); }
  addCirc(x, z, 1.2 * s);
}
const inter = [];
const addInter = (x, z, r, label, fn) => inter.push({ x, z, r, label, fn });
const lights = {};
function addLight(name, color, inten, dist, x, y, z) { const l = new THREE.PointLight(color, inten, dist); l.position.set(x, y, z); scene.add(l); lights[name] = l; return l; }
let toast, addProg, socket, myId, doSnowmanHi, doStall, doSanta, doSled, doStartRace;
const T = (...a) => toast(...a);

// ---- Houses & towers ----
const HC = ['#8a3b3b', '#3b6a8a', '#5a7a3b', '#8a6a3b', '#6a3b8a', '#3b8a7a'];
[[-70, 14], [-90, 14], [-70, -14], [-90, -14], [70, 14], [90, 14], [70, -14], [90, -14],
 [16, -62], [-16, -62], [16, -82], [-16, -82], [16, 62], [-16, 62], [16, 82], [-16, 82], [-16, 100], [16, 100]].forEach((p, i) => {
  const w = [9, 10, 11][i % 3], d = [8, 9, 10][(i + 1) % 3];
  house(p[0], p[1], Math.abs(p[0]) < 20 ? 9 : w, Math.abs(p[0]) < 20 ? 9 : d, 6 + (i % 3) * 1.5, HC[i % HC.length]);
});
tower(-75, 65, 16, 38, 14, '#3a4a7a'); tower(78, -62, 15, 32, 14, '#6a3a4a'); tower(80, 75, 14, 26, 13, '#3a6a5a');

// ---- Shopping mall (enterable) ----
{
  const cx = -34, cz = -30;
  hall(cx, cz, 36, 16, 12, '+x', wallMat('#2d4a7a', 14, 5), '🎁 CHRISTMAS MALL', false);
  signMesh('CHRISTMAS MALL', 14, 3, cx, 12.5, cz + 8.7, 0, '#7a1218', '#ffd24a', 30);
  addLight('mall', 0xffe0b0, 1.0, 45, cx, 9, cz);
  [['TOYS', 0xe0343a], ['SWEETS', 0xff7ad9], ['COATS', 0x4aa8ff], ['CAFE', 0x8b5a2b], ['BOOKS', 0x4dff88]].forEach((s, i) => {
    const x = cx - 14 + i * 7; box(5, 1.3, 1.8, M(s[1]), x, .7, cz - 5.8); signMesh(s[0], 4.2, 1.2, x, 3.2, cz - 7.3, 0, '#1b2a55', '#fff', 40);
    for (let k = 0; k < 4; k++) box(.6, .6, .6, M(XC[(i + k) % 6]), x - 1.5 + k, 1.6, cz - 5.8, false);
    addCol(x, cz - 5.8, 5, 1.8);
  });
  smallTree(cx - 3, cz + 1, 1.5);
  addInter(cx - 3, cz + 1, 4, '🎄 Mall tree', () => T('🎄 The mall tree sparkles with a thousand lights!'));
  [[-8, 4], [8, 4], [-12, 3], [12, 3]].forEach(p => { box(3, .6, 1, WOOD, cx + p[0], .5, cz + p[1], false); addCol(cx + p[0], cz + p[1], 3, 1); });
}
// ---- Santa's house (enterable) ----
{
  const cx = 36, cz = -30;
  hall(cx, cz, 18, 16, 10, '+z', wallMat('#a82a32', 7, 4), "🎅 SANTA'S HOUSE", true);
  box(2, 5, 2, M(0x8b1a1a), cx + 5, 14, cz - 4); box(2.4, .5, 2.4, SNOW, cx + 5, 16.7, cz - 4, false);
  addLight('santa', 0xffb070, 1.1, 38, cx, 7, cz);
  box(5, 3, .6, M(0x3a2a2a), cx, 1.6, cz - 7.6); const fire = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.8), new THREE.MeshBasicMaterial({ color: 0xff8a2a })); fire.position.set(cx, 1.2, cz - 7.25); scene.add(fire);
  smallTree(cx + 6, cz + 1, 1.3); smallTree(cx - 6.5, cz - 4, 1);
  // Santa NPC on his chair
  const sg = new THREE.Group(); sg.position.set(cx - 1, 0, cz - 3);
  box(2.4, 3, 1.4, M(0x6b1a1a), 0, 1.5, -.9, true, sg);
  box(1.3, 1.6, 1, REDM, 0, 1.3, 0, true, sg);
  const hd = new THREE.Mesh(new THREE.SphereGeometry(.5, 12, 10), M(0xffd2b0)); hd.position.set(0, 2.5, 0); sg.add(hd);
  const bd = new THREE.Mesh(new THREE.SphereGeometry(.55, 10, 8), M(0xffffff)); bd.position.set(0, 2.15, .15); bd.scale.set(1, 1, .8); sg.add(bd);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(.55, 1.1, 10), REDM); hat.position.set(0, 3.3, 0); sg.add(hat);
  const pom = new THREE.Mesh(new THREE.SphereGeometry(.2, 8, 6), M(0xffffff)); pom.position.set(0, 3.9, 0); sg.add(pom);
  scene.add(sg); addCirc(cx - 1, cz - 3, 1.5);
  addInter(cx - 1, cz - 1, 5, '🎅 Talk to Santa', () => doSanta());
  for (let i = 0; i < 9; i++) { const g = box(1 + (i % 3) * .3, 1, 1, M(XC[i % 6]), cx + 5 + (i % 3) * 1.2, .5, cz + 4 + Math.floor(i / 3) * 1.2, false); }
  // sleigh + reindeer outside
  const sx = 54, sz = -26;
  box(5, .5, 2.2, REDM, sx, .9, sz); box(5, 1.4, .3, REDM, sx, 1.6, sz - 1.1); box(5, 1.4, .3, REDM, sx, 1.6, sz + 1.1); box(.5, 2, 2.2, REDM, sx - 2.4, 2, sz); box(5.5, .15, .2, GOLDM(), sx, .3, sz - 1); box(5.5, .15, .2, GOLDM(), sx, .3, sz + 1);
  for (let i = 0; i < 6; i++) box(.8 + (i % 2) * .3, .8, .8, M(XC[i % 6]), sx + 1.2 - (i % 3) * 1.2, 1.5, sz - .4 + Math.floor(i / 3) * .9, false);
  addCol(sx, sz, 5.5, 2.4);
  for (let r = 0; r < 3; r++) {
    const rx = sx + 5 + r * 3.4, g = new THREE.Group(); g.position.set(rx, 0, sz);
    box(2, 1, .9, M(0x7a4a2a), 0, 1.6, 0, true, g); [[-.8, -.3], [-.8, .3], [.8, -.3], [.8, .3]].forEach(l => box(.2, 1.1, .2, M(0x5a3a1a), l[0], .55, l[1], true, g));
    box(.5, .5, .5, M(0x7a4a2a), 1.3, 2.4, 0, true, g); const nose = new THREE.Mesh(new THREE.SphereGeometry(.14, 8, 6), new THREE.MeshBasicMaterial({ color: r === 0 ? 0xff2020 : 0x3a2a1a })); nose.position.set(1.6, 2.4, 0); g.add(nose);
    box(.1, .8, .1, M(0x5a3a1a), 1.2, 3, -.2, false, g); box(.1, .8, .1, M(0x5a3a1a), 1.2, 3, .2, false, g); scene.add(g);
  }
  addInter(sx, sz + 3, 5, '🔔 Ring sleigh bells', () => { T('🔔 Jingle bells, jingle bells!'); ping(1200); setTimeout(() => ping(1500), 140); });
}
function GOLDM() { return M(0xd4a72c); }
// ---- Grand hotel (enterable) ----
{
  const cx = -38, cz = 36;
  hall(cx, cz, 20, 16, 16, '+x', wallMat('#3a4a7a', 8, 6), '🏨 GRAND HOTEL', false);
  addLight('hotel', 0xffe8c0, 0.9, 40, cx, 12, cz);
  box(6, 1.3, 1.6, M(0x5a3a1a), cx - 5, .7, cz); addCol(cx - 5, cz, 6, 1.6);
  const bell = new THREE.Mesh(new THREE.SphereGeometry(.3, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd24a })); bell.position.set(cx - 5, 1.6, cz); scene.add(bell);
  addInter(cx - 4, cz, 4, '🛎️ Ring the bell', () => { T('🛎️ Ding! Welcome to the Grand Hotel!'); ping(1800); });
  smallTree(cx + 3, cz - 5, 1.4);
  [[-3, 5], [3, 5]].forEach(p => { box(4, 1, 1.4, M(0x8a2a3a), cx + p[0], .6, cz + p[1], false); addCol(cx + p[0], cz + p[1], 4, 1.4); });
}
// ---- Christmas market (along the east road) ----
{
  const defs = [['HOT COCOA', 0xc62828], ['TOYS', 0x2e7bd6], ['COOKIES', 0xd68a2e], ['CANDY', 0xd62e9a], ['GIFTS', 0x2e8b4a]];
  let n = 0;
  [-9, 9].forEach(z => [24, 32, 40, 48, 56].forEach((x, i) => {
    const [label, col] = defs[(i + (z > 0 ? 2 : 0)) % 5], g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = z > 0 ? PI : 0; scene.add(g);
    box(5, 1.2, 2, WOOD, 0, .6, 0, true, g);
    [[-2.4, -.9], [2.4, -.9], [-2.4, .9], [2.4, .9]].forEach(p => box(.25, 3.6, .25, WOOD, p[0], 1.8, p[1], true, g));
    const roof = box(5.8, .3, 3, M(col), 0, 3.7, 0, true, g); roof.rotation.x = .15; box(5.8, .2, 1, SNOW, 0, 3.95, -.6, false, g);
    for (let k = 0; k < 6; k++) box(.55, .55, .55, M(XC[(k + i) % 6]), -2 + k * .8, 1.45, .2, false, g);
    const sg = signMesh(label, 3.6, 1, 0, 2.7, 1.2, 0, '#1b2a55', '#fff', 34); scene.remove(sg); g.add(sg);
    const fz = z + (z > 0 ? -1.5 : 1.5); lightLine([x - 2.9, 3.4, fz], [x + 2.9, 3.4, fz], .8, .4);
    addCol(x, z, 5, 2);
    addInter(x, z + (z > 0 ? -3.2 : 3.2), 4.2, '🛍️ ' + label, () => doStall(label));
    n++;
  }));
}
// ---- Park ----
{
  const pond = new THREE.Mesh(new THREE.CircleGeometry(6, 32), new THREE.MeshLambertMaterial({ color: 0x9fd4ff, emissive: 0x1a3a5a })); pond.rotation.x = -PI / 2; pond.position.set(50, .1, 50); pond.receiveShadow = true; scene.add(pond);
  const ring = new THREE.Mesh(new THREE.RingGeometry(6, 6.8, 32), SNOW); ring.rotation.x = -PI / 2; ring.position.set(50, .12, 50); scene.add(ring);
  addCirc(50, 50, 6.5);
  const keep = [[40, 40], [58, 40], [40, 58], [58, 58], [50, 50]], sm = [[36, 46], [46, 36], [60, 47], [47, 60]];
  const list = [];
  for (let i = 0; i < 30 && list.length < 20; i++) {
    const x = rr(31, 59), z = rr(31, 59);
    if (Math.hypot(x - 50, z - 50) < 10) continue;
    if (keep.concat(sm).some(k => Math.hypot(k[0] - x, k[1] - z) < 5)) continue;
    list.push([x, z, rr(.9, 1.4)]); addCirc(x, z, 1);
  }
  forest(list, true);
  list.forEach(p => { for (let k = 0; k < 14; k++) { const a = k * .9, t = k / 14; bulb(p[0] + Math.cos(a) * 2.6 * p[2] * (1 - t), 1.5 + t * 8 * p[2], p[1] + Math.sin(a) * 2.6 * p[2] * (1 - t)); } });
  [[44, 30.8, 0], [56, 69.2 - 8.4, PI]].forEach(b => { box(3, .5, 1, WOOD, b[0], .6, b[1], false); box(3, 1, .2, WOOD, b[0], 1.2, b[1] + (b[2] ? .4 : -.4), false); });
}
// ---- Snowmen ----
const snowmen = [], sMet = new Set();
[[36, 46], [46, 36], [60, 47], [47, 60]].forEach((p, idx) => {
  const g = new THREE.Group(); g.position.set(p[0], 0, p[1]); g.rotation.y = Math.atan2(-p[0], -p[1]);
  [[1.1, 1.1], [.8, 2.7], [.55, 3.8]].forEach(s => { const m = new THREE.Mesh(new THREE.SphereGeometry(s[0], 12, 10), SNOW); m.position.y = s[1]; m.castShadow = true; g.add(m); });
  const nose = new THREE.Mesh(new THREE.ConeGeometry(.1, .6, 6), M(0xff8a1a)); nose.rotation.x = PI / 2; nose.position.set(0, 3.8, .65); g.add(nose);
  [-.2, .2].forEach(x => { const e = new THREE.Mesh(new THREE.SphereGeometry(.07, 6, 5), DARK); e.position.set(x, 3.95, .5); g.add(e); });
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(.35, .4, .7, 10), DARK); hat.position.y = 4.5; g.add(hat);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(.6, .6, .08, 12), DARK); brim.position.y = 4.18; g.add(brim);
  const sc = new THREE.Mesh(new THREE.TorusGeometry(.55, .13, 6, 14), REDM); sc.rotation.x = PI / 2; sc.position.y = 3.3; g.add(sc);
  scene.add(g); addCirc(p[0], p[1], 1.3); snowmen.push({ g, t: 0 });
  addInter(p[0], p[1], 3.8, '⛄ Say hi', () => doSnowmanHi(idx));
});
// ---- Candy canes & gift piles ----
{
  const stripe = canvasTex(32, 64, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#d62828'; for (let i = -2; i < 6; i++) { g.beginPath(); g.moveTo(0, i * 16); g.lineTo(w, i * 16 - 16); g.lineTo(w, i * 16); g.lineTo(0, i * 16 + 16); g.fill(); } }, [1, 2]);
  const cm = new THREE.MeshLambertMaterial({ map: stripe });
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * 2 * PI, x = Math.cos(a) * 19.5, z = Math.sin(a) * 19.5;
    if (Math.abs(x) < 7 || Math.abs(z) < 7) continue;
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = -a;
    const p = new THREE.Mesh(new THREE.CylinderGeometry(.25, .25, 4, 10), cm); p.position.y = 2; p.castShadow = true; g.add(p);
    const h = new THREE.Mesh(new THREE.TorusGeometry(.8, .25, 8, 14, PI), cm); h.position.set(-.8, 4, 0); g.add(h); scene.add(g);
    bulb(x, 4.8, z);
  }
  for (let i = 0; i < 16; i++) { const a = i / 16 * 2 * PI, d = 5 + (i % 3) * 1.6; const s = 1 + (i % 3) * .5; box(s, s, s, M(XC[i % 6]), Math.cos(a) * d, s / 2, Math.sin(a) * d, true); box(s + .05, s * .15, .25, M(0xffe27a), Math.cos(a) * d, s / 2, Math.sin(a) * d, false); }
}
// ---- GIANT CHRISTMAS TREE ----
const tree = { mats: [], star: null, mode: 1, light: null };
{
  box(2.6, 6, 2.6, WOOD, 0, 3, 0); addCirc(0, 0, 3.4);
  const L = [{ y: 4, h: 12, r: 11 }, { y: 10, h: 11, r: 9 }, { y: 16, h: 10, r: 7.6 }, { y: 22, h: 9, r: 6 }, { y: 27, h: 8, r: 4.3 }, { y: 32, h: 6, r: 2.6 }];
  const groups = [[], [], []]; let k = 0;
  const orn = new THREE.InstancedMesh(new THREE.SphereGeometry(.45, 8, 6), M(0xffffff, { emissive: 0x222222 }), 90), o = new THREE.Object3D(); let oi = 0;
  L.forEach((l, li) => {
    const m = new THREE.Mesh(new THREE.ConeGeometry(l.r, l.h, 20), M(li % 2 ? 0x1f6b3a : 0x2a7a46)); m.position.y = l.y + l.h / 2; m.castShadow = li < 3; scene.add(m);
    const n = Math.round(50 + l.r * 9);
    for (let i = 0; i < n; i++) { const t = i / n, a = i * 0.75 + li, rad = l.r * (1 - t) * 1.01 + .2; groups[k++ % 3].push(Math.cos(a) * rad, l.y + t * l.h, Math.sin(a) * rad, XC[(i + li) % 6]); }
    for (let i = 0; i < 15 && oi < 90; i++) { const t = RW() * .85, a = RW() * 2 * PI, rad = l.r * (1 - t) + .4; o.position.set(Math.cos(a) * rad, l.y + t * l.h, Math.sin(a) * rad); o.updateMatrix(); orn.setMatrixAt(oi, o.matrix); orn.setColorAt(oi, new THREE.Color(XC[oi % 5])); oi++; }
  });
  orn.count = oi; orn.frustumCulled = false; scene.add(orn);
  groups.forEach(arr => {
    const n = arr.length / 4, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), c = new THREE.Color();
    for (let i = 0; i < n; i++) { pos.set([arr[i * 4], arr[i * 4 + 1], arr[i * 4 + 2]], i * 3); c.setHex(arr[i * 4 + 3]); col.set([c.r, c.g, c.b], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({ size: 2.1, map: GLOW, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const p = new THREE.Points(g, mat); p.frustumCulled = false; scene.add(p); tree.mats.push(mat);
  });
  const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * 2 * PI + PI / 2, r = i % 2 ? 1.1 : 2.6; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const star = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: .8, bevelEnabled: false }), new THREE.MeshBasicMaterial({ color: 0xffe27a })); star.position.set(0, 39.5, -.4); scene.add(star);
  const sg = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xffe27a, blending: THREE.AdditiveBlending, depthWrite: false })); sg.scale.set(14, 14, 1); sg.position.set(0, 40, 0); scene.add(sg);
  tree.star = sg; tree.light = addLight('tree', 0xffc890, 1.4, 95, 0, 18, 8);
  addInter(0, 6, 8, '🎄 Light the Giant Tree', () => { socket.emit('tree'); addProg('tree'); });
}
// ---- Race gate & sled ----
{
  box(.5, 7, .5, REDM, 10, 3.5, 20); box(.5, 7, .5, REDM, 18, 3.5, 20); signMesh('SNOW RACE · START', 8.5, 1.6, 14, 6.5, 20, 0, '#1b2a55', '#7dffb0', 28);
  lightLine([10, 7.2, 20], [18, 7.2, 20], .7, .3);
  addInter(14, 20, 5, '🏁 Start Snow Race', () => doStartRace());
  const sl = new THREE.Group(); sl.position.set(8, 0, 25);
  box(1.6, .3, 2.6, REDM, 0, .5, 0, true, sl); box(.15, .15, 3, GOLDM(), -.7, .2, 0, false, sl); box(.15, .15, 3, GOLDM(), .7, .2, 0, false, sl); scene.add(sl);
  addInter(8, 25, 4, '🛷 Use sled', () => doSled());
}
// signs
signMesh('WELCOME TO CHRISTMAS CITY', 12, 2, 0, 5, 40, 0, '#7a1218', '#ffd24a', 26);
buildBulbs();

// ================= SNOWFALL =================
const SN = 2500, snowPos = new Float32Array(SN * 3);
for (let i = 0; i < SN; i++) snowPos.set([rr(-40, 40), rr(0, 40), rr(-40, 40)], i * 3);
const snowGeo = new THREE.BufferGeometry(); snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const snowPts = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xffffff, size: .55, map: GLOW, transparent: true, opacity: .9, depthWrite: false }));
snowPts.frustumCulled = false; scene.add(snowPts);
function updateSnow(dt, t) {
  const cx = camera.position.x, cz = camera.position.z, a = snowGeo.attributes.position.array, n = Q[quality].snow;
  for (let i = 0; i < n; i++) {
    const j = i * 3; a[j + 1] -= (2 + (i % 5) * .5) * dt; a[j] += Math.sin(t + i) * .3 * dt;
    if (a[j + 1] < 0) a[j + 1] += 40;
    if (a[j] < cx - 40) a[j] += 80; else if (a[j] > cx + 40) a[j] -= 80;
    if (a[j + 2] < cz - 40) a[j + 2] += 80; else if (a[j + 2] > cz + 40) a[j + 2] -= 80;
  }
  snowGeo.attributes.position.needsUpdate = true;
}
function applyQuality() {
  const q = Q[quality]; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, q.dpr));
  renderer.shadowMap.enabled = q.shadow > 0; moon.castShadow = q.shadow > 0;
  if (q.shadow) { moon.shadow.mapSize.set(q.shadow, q.shadow); if (moon.shadow.map) { moon.shadow.map.dispose(); moon.shadow.map = null; } }
  snowGeo.setDrawRange(0, q.snow); scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); });
  store.set('ccq', quality); resize();
}

// ================= AVATARS =================
function nameSprite(name) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(6, 10, 244, 44); g.fillStyle = '#fff'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, 128, 33);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
  s.scale.set(3.6, .9, 1); s.position.y = 4.2; s.renderOrder = 10; return s;
}
function makeAvatar(hue, name) {
  const g = new THREE.Group(), col = new THREE.Color().setHSL(hue / 360, .65, .5);
  const cloth = new THREE.MeshLambertMaterial({ color: col }), skin = M(0xffd2b0), white = M(0xffffff);
  const part = (geo, mat, x, y, z, p) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; (p || g).add(m); return m; };
  const body = part(new THREE.CylinderGeometry(.5, .55, 1.2, 10), cloth, 0, 1.6, 0);
  part(new THREE.SphereGeometry(.4, 12, 10), skin, 0, 2.5, 0);
  part(new THREE.ConeGeometry(.43, .9, 10), REDM, 0, 3.15, 0); part(new THREE.CylinderGeometry(.48, .48, .15, 10), white, 0, 2.77, 0); part(new THREE.SphereGeometry(.14, 8, 6), white, 0, 3.65, 0);
  [-.15, .15].forEach(x => part(new THREE.SphereGeometry(.05, 6, 5), DARK, x, 2.55, .36));
  const sc = part(new THREE.TorusGeometry(.4, .11, 6, 12), white, 0, 2.15, 0); sc.rotation.x = PI / 2;
  const mk = (x, y, w, h) => { const pv = new THREE.Group(); pv.position.set(x, y, 0); g.add(pv); part(new THREE.BoxGeometry(w, h, w), y > 1.5 ? cloth : DARK, 0, -h / 2, 0, pv); return pv; };
  const legL = mk(-.25, 1.0, .3, 1), legR = mk(.25, 1.0, .3, 1), armL = mk(-.65, 2.0, .22, .95), armR = mk(.65, 2.0, .22, .95);
  const sled = new THREE.Group(); sled.visible = false; g.add(sled);
  const sp = new THREE.Mesh(new THREE.BoxGeometry(1.6, .25, 3), REDM); sp.position.y = .25; sled.add(sp);
  [-.7, .7].forEach(x => { const r = new THREE.Mesh(new THREE.BoxGeometry(.12, .12, 3.4), M(0xd4a72c)); r.position.set(x, .06, 0); sled.add(r); });
  g.userData = { legL, legR, armL, armR, body, sled, ph: 0 };
  if (name) g.add(nameSprite(name));
  scene.add(g); return g;
}
function animAvatar(av, spd, sled, dt) {
  const u = av.userData; u.ph += dt * spd * 1.15; u.sled.visible = !!sled;
  const sw = sled ? 0 : Math.sin(u.ph) * clamp(spd / 5, 0, 1.2) * .9;
  u.legL.rotation.x = sled ? -1.3 : sw; u.legR.rotation.x = sled ? -1.3 : -sw; u.armL.rotation.x = sled ? -.8 : -sw; u.armR.rotation.x = sled ? -.8 : sw;
  u.body.position.y = 1.6 + (sled ? 0 : Math.abs(Math.sin(u.ph)) * .06 * clamp(spd / 5, 0, 1));
}

// ================= GAME STATE =================
const me = { x: 0, y: 0, z: 24, vx: 0, vz: 0, vy: 0, ry: 0, onGround: true, sled: false, gifts: 0, av: null };
let camYaw = 0, camPitch = .4, camDist = 10;
let playing = false, paused = false, roomCode = '', maxP = 10;
const players = new Map(), remotes = new Map(), giftObjs = [];
const doneM = {}, prog = {};
const MIS = [{ id: 'gifts', t: 'Collect 10 gifts', n: 10, pts: 100 }, { id: 'santa', t: 'Meet Santa in his house', n: 1, pts: 50 }, { id: 'tree', t: 'Light the Giant Tree', n: 1, pts: 50 }, { id: 'market', t: 'Buy a treat at the market', n: 1, pts: 50 }, { id: 'snowmen', t: 'Greet all 4 snowmen', n: 4, pts: 75 }, { id: 'race', t: 'Finish the Snow Race in time', n: 1, pts: 150 }];
MIS.forEach(m => prog[m.id] = 0);
let missionsOpen = false;

// ---- audio (tiny synth pings) ----
let actx;
function ping(f) { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); const o = actx.createOscillator(), g = actx.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(.12, actx.currentTime); g.gain.exponentialRampToValueAtTime(.001, actx.currentTime + .35); o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + .36); } catch (e) {} }

// ---- UI helpers ----
let toastT;
toast = msg => { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2800); };
function renderMissions() {
  const next = MIS.find(m => !doneM[m.id]);
  const line = m => `<div class="${doneM[m.id] ? 'd' : ''}">${doneM[m.id] ? '✅' : '⬜'} ${m.t}${m.n > 1 ? ` (${prog[m.id]}/${m.n})` : ''}</div>`;
  $('missions').innerHTML = missionsOpen ? '<b>📋 MISSIONS</b>' + MIS.map(line).join('') : (next ? '📋 ' + next.t + (next.n > 1 ? ` (${prog[next.id]}/${next.n})` : '') + ' ▾' : '🏆 All missions done!');
}
addProg = (id, by = 1) => {
  const m = MIS.find(x => x.id === id); if (!m || doneM[id]) return;
  prog[id] = Math.min(m.n, prog[id] + by);
  if (prog[id] >= m.n) { doneM[id] = true; toast('✅ Mission complete: ' + m.t + ' (+' + m.pts + ')'); socket.emit('mission', { id }); ping(660); setTimeout(() => ping(880), 150); }
  renderMissions();
};
function renderScore() {
  const arr = [...players.values()].sort((a, b) => b.score - a.score).slice(0, 6);
  $('score').innerHTML = arr.map(p => `<div class="${p.id === myId ? 'me' : ''}">${esc(p.name)}<b>${p.score}</b></div>`).join('') + `<div class="cnt">👥 ${players.size}/${maxP}</div>`;
}

// ---- interactions ----
doSanta = () => { toast('🎅 Ho ho ho! Merry Christmas, ' + (players.get(myId) || {}).name + '! Keep collecting gifts!'); addProg('santa'); ping(520); };
doStall = label => {
  const t = { 'HOT COCOA': '☕ You enjoy a steaming hot cocoa!', TOYS: '🧸 You got a tiny wooden toy!', COOKIES: '🍪 Gingerbread cookie. Yum!', CANDY: '🍬 A sweet candy cane!', GIFTS: '🎁 A shiny little souvenir!' };
  toast(t[label] || 'Merry Christmas!'); addProg('market'); ping(700);
};
doSnowmanHi = i => { snowmen[i].t = 1; toast('⛄ "Happy holidays!" the snowman says.'); ping(600 + i * 80); if (!sMet.has(i)) { sMet.add(i); addProg('snowmen'); } };
doSled = () => { me.sled = !me.sled; toast(me.sled ? '🛷 Sled on! Push the joystick and glide!' : 'You hop off the sled.'); };
const CPS = [[70, 0], [0, 70], [-70, 0], [0, -70], [0, 16]], RACE_LIMIT = 75, race = { on: false, t: 0, i: 0, best: null };
const beacon = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 40, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0x66ffaa, transparent: true, opacity: .35, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
beacon.visible = false; scene.add(beacon);
doStartRace = () => { race.on = true; race.t = 0; race.i = 0; beacon.visible = true; $('race').classList.remove('hidden'); toast('🏁 GO! Reach the glowing checkpoints in order!'); ping(900); };
function updateRace(dt) {
  if (!race.on) return;
  race.t += dt; const c = CPS[race.i]; beacon.position.set(c[0], 20, c[1]);
  $('race').textContent = `🏁 ${race.t.toFixed(1)}s / ${RACE_LIMIT}s · CP ${race.i + 1}/${CPS.length}`;
  if (Math.hypot(me.x - c[0], me.z - c[1]) < 6) {
    race.i++; ping(880);
    if (race.i >= CPS.length) {
      race.on = false; beacon.visible = false; $('race').classList.add('hidden');
      if (race.best === null || race.t < race.best) race.best = race.t;
      toast(`🏆 Finished in ${race.t.toFixed(1)}s! Best: ${race.best.toFixed(1)}s`); addProg('race');
    }
  } else if (race.t > RACE_LIMIT) { race.on = false; beacon.visible = false; $('race').classList.add('hidden'); toast("⏰ Time's up! Try again (hint: use the sled!)"); }
}
let nearest = null;
function doInteract() { if (!playing || paused) return; if (me.sled && !nearest) { doSled(); return; } if (nearest) nearest.fn(); }
function updateInteract() {
  let best = null, bd = 1e9;
  for (const it of inter) { const d = Math.hypot(me.x - it.x, me.z - it.z); if (d < it.r && d < bd) { bd = d; best = it; } }
  nearest = best; const b = $('bAct');
  if (best) { b.classList.add('show'); b.textContent = 'USE'; b.title = best.label; } else if (me.sled) { b.classList.add('show'); b.textContent = 'OFF'; } else b.classList.remove('show');
  $('roomlbl').textContent = 'ROOM ' + roomCode + (best ? '  ·  ' + best.label + (isTouch ? '' : ' [E]') : '');
}

// ================= GIFTS =================
function buildGifts(list) {
  if (giftObjs.length) { list.forEach((g, i) => { giftObjs[i].on = g[2]; giftObjs[i].pending = 0; }); return; }
  const bg = new THREE.BoxGeometry(1.1, 1.1, 1.1), rg = new THREE.BoxGeometry(1.15, 1.15, .22), rg2 = new THREE.BoxGeometry(.22, 1.15, 1.15);
  const ribbon = new THREE.MeshBasicMaterial({ color: 0xffe27a }), beamM = new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: .22, blending: THREE.AdditiveBlending, depthWrite: false }), bgeo = new THREE.CylinderGeometry(.35, .35, 14, 8, 1, true);
  list.forEach((g, i) => {
    const grp = new THREE.Group(); grp.position.set(g[0], 1.1, g[1]);
    const b = new THREE.Mesh(bg, M(XC[i % 5], { emissive: 0x331111 })); b.castShadow = true; grp.add(b);
    grp.add(new THREE.Mesh(rg, ribbon), new THREE.Mesh(rg2, ribbon));
    const beam = new THREE.Mesh(bgeo, beamM); beam.position.y = 7; grp.add(beam);
    scene.add(grp); giftObjs.push({ grp, on: g[2], x: g[0], z: g[1], pending: 0, ph: i });
  });
}
function updateGifts(dt, t) {
  giftObjs.forEach((g, i) => {
    g.grp.visible = g.on; if (!g.on) return;
    g.grp.rotation.y = t * 1.5 + g.ph; g.grp.position.y = 1.2 + Math.sin(t * 2 + g.ph) * .25;
    if (g.pending > 0) g.pending -= dt;
    if (playing && g.pending <= 0 && Math.hypot(me.x - g.x, me.z - g.z) < 2.6) { g.pending = 1.5; socket.emit('collect', i); }
  });
}

// ================= NETWORK =================
socket = io(SERVER, { transports: ['websocket', 'polling'] });
let counts = [];
function renderRooms() {
  const box = $('rooms'); box.innerHTML = '';
  counts.forEach(r => {
    const full = r.count >= r.max, d = document.createElement('div'); d.className = 'room' + (full ? ' full' : '');
    d.innerHTML = `<div class="rc">ROOM ${r.code}</div><div class="rn">${r.count}/${r.max}</div>`;
    const b = document.createElement('button'); b.textContent = full ? 'ROOM IS FULL' : 'JOIN'; b.onclick = () => joinRoom(r.code); d.appendChild(b); box.appendChild(d);
  });
}
socket.on('rooms', c => { counts = c; renderRooms(); });
socket.on('connect', () => { $('err').textContent = ''; socket.emit('rooms'); });
socket.on('connect_error', () => { $('err').textContent = 'CANNOT REACH SERVER'; });
socket.on('disconnect', () => { if (playing) leaveToMenu('CONNECTION LOST'); });
function joinRoom(code) {
  if (playing) return;
  const name = $('name').value.trim(); store.set('ccn', name);
  if (isTouch) { try { const p = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); if (p && p.then) p.then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape')).catch(() => {}); } catch (e) {} }
  socket.emit('join', { code, name }, res => {
    if (!res || !res.ok) { $('err').textContent = (res && res.error) || 'ERROR'; return; }
    startGame(res);
  });
}
function addRemote(p) {
  if (p.id === myId || remotes.has(p.id)) return;
  const av = makeAvatar(p.color, p.name); av.visible = false;
  remotes.set(p.id, { av, cur: { x: 0, y: 0, z: 0 }, t: { x: 0, y: 0, z: 0, ry: 0 }, ry: 0, a: 0, s: 0, init: false });
}
function removeRemote(id) { const r = remotes.get(id); if (!r) return; scene.remove(r.av); r.av.traverse(o => { if (o.material && o.material.map) o.material.map.dispose(); }); remotes.delete(id); }
socket.on('pjoin', p => { players.set(p.id, p); addRemote(p); renderScore(); toast('🎅 ' + p.name + ' joined'); });
socket.on('pleave', id => { const p = players.get(id); players.delete(id); removeRemote(id); renderScore(); if (p) toast(p.name + ' left'); });
socket.on('snap', arr => {
  for (const [id, x, y, z, ry, a, s] of arr) {
    const r = remotes.get(id); if (!r) continue;
    r.t.x = x; r.t.y = y; r.t.z = z; r.t.ry = ry; r.a = a; r.s = s;
    if (!r.init) { r.init = true; r.cur.x = x; r.cur.y = y; r.cur.z = z; r.ry = ry; r.av.visible = true; }
  }
});
socket.on('gift', d => {
  const g = giftObjs[d.i]; if (g) g.on = false;
  const p = players.get(d.by); if (p) p.score = d.s; renderScore();
  if (d.by === myId) { me.gifts++; toast('🎁 +10 gift points!'); ping(1000); addProg('gifts'); }
});
socket.on('giftBack', i => { if (giftObjs[i]) giftObjs[i].on = true; });
socket.on('scores', o => { for (const id in o) { const p = players.get(id); if (p) p.score = o[id]; } renderScore(); });
socket.on('tree', m => { tree.mode = m; const msg = ['🌑 Tree lights off', '✨ Warm twinkle', '🌈 Chasing lights', '🎆 Party flash'][m]; toast(msg); ping(500 + m * 150); });

function startGame(res) {
  showLoading(2200);
  myId = res.id; roomCode = res.code; maxP = res.max; tree.mode = res.treeMode;
  players.clear(); [...remotes.keys()].forEach(removeRemote);
  res.players.forEach(p => { players.set(p.id, p); addRemote(p); });
  buildGifts(res.gifts); me.gifts = 0; MIS.forEach(m => { prog[m.id] = 0; doneM[m.id] = false; }); sMet.clear(); race.on = false; beacon.visible = false;
  Object.assign(me, { x: rr(-3, 3), y: 0, z: 26, vx: 0, vz: 0, vy: 0, sled: false, ry: PI }); camYaw = 0; camPitch = .4;
  if (me.av) scene.remove(me.av); me.av = makeAvatar(((players.get(myId) || {}).color) || 0, null);
  playing = true; paused = false; $('menu').classList.add('hidden'); $('hud').classList.remove('hidden'); $('pause').classList.add('hidden'); $('race').classList.add('hidden');
  renderMissions(); renderScore(); toast('🎄 Welcome to Christmas City, ' + (players.get(myId) || {}).name + '!');
}
function leaveToMenu(msg) {
  playing = false; paused = false; [...remotes.keys()].forEach(removeRemote); players.clear();
  if (me.av) { scene.remove(me.av); me.av = null; }
  $('hud').classList.add('hidden'); $('pause').classList.add('hidden'); $('menu').classList.remove('hidden'); $('err').textContent = msg || '';
  try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) {} socket.emit('rooms');
}

// ================= INPUT =================
const keys = {}; let jumpReq = false, runTog = false;
const joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 }, look = { id: null, lx: 0, ly: 0 };
const jb = $('joyBase'), jk = $('joyKnob');
function joyVisual(active) {
  if (active) { jb.style.left = (joy.ox - 60) + 'px'; jb.style.top = (joy.oy - 60) + 'px'; jb.style.opacity = '.7'; jk.style.transform = `translate(${joy.x * 45}px,${-joy.y * 45}px)`; }
  else { jb.style.left = '30px'; jb.style.top = (innerHeight - 150) + 'px'; jb.style.opacity = '.3'; jk.style.transform = ''; }
}
function hold(el, on, off) {
  const d = e => { e.preventDefault(); e.stopPropagation(); on(); }, u = e => { e.preventDefault(); e.stopPropagation(); if (off) off(); };
  el.addEventListener('touchstart', d, { passive: false }); el.addEventListener('touchend', u, { passive: false }); el.addEventListener('touchcancel', u, { passive: false });
  el.addEventListener('mousedown', d); el.addEventListener('mouseup', u);
}
hold($('bJump'), () => { jumpReq = true; });
hold($('bRun'), () => { runTog = !runTog; $('bRun').classList.toggle('on', runTog); });
hold($('bAct'), () => doInteract());
document.addEventListener('touchstart', e => {
  if (!playing || paused) return;
  for (const t of e.changedTouches) {
    if (t.target.closest && t.target.closest('.ui,.btn')) continue;
    e.preventDefault();
    if (t.clientX < innerWidth * 0.45 && joy.id === null) { joy.id = t.identifier; joy.ox = t.clientX; joy.oy = t.clientY; joy.x = joy.y = 0; joyVisual(true); }
    else if (look.id === null) { look.id = t.identifier; look.lx = t.clientX; look.ly = t.clientY; }
  }
}, { passive: false });
document.addEventListener('touchmove', e => {
  if (!playing) return;
  for (const t of e.changedTouches) {
    if (t.identifier === joy.id) { let dx = (t.clientX - joy.ox) / 50, dy = (t.clientY - joy.oy) / 50; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } joy.x = dx; joy.y = -dy; joyVisual(true); e.preventDefault(); }
    else if (t.identifier === look.id) { camYaw -= (t.clientX - look.lx) * .006; camPitch = clamp(camPitch + (t.clientY - look.ly) * .005, .05, 1.25); look.lx = t.clientX; look.ly = t.clientY; e.preventDefault(); }
  }
}, { passive: false });
const endT = e => { for (const t of e.changedTouches) { if (t.identifier === joy.id) { joy.id = null; joy.x = joy.y = 0; joyVisual(false); } if (t.identifier === look.id) look.id = null; } };
document.addEventListener('touchend', endT); document.addEventListener('touchcancel', endT);
// desktop
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  keys[e.code] = true;
  if (!playing) return;
  if (e.code === 'Space') { jumpReq = true; e.preventDefault(); }
  if (e.code === 'KeyE') doInteract();
  if (e.code === 'Escape') setPause(!paused);
});
addEventListener('keyup', e => { keys[e.code] = false; });
let drag = false;
canvas.addEventListener('mousedown', () => { drag = true; }); addEventListener('mouseup', () => { drag = false; });
addEventListener('mousemove', e => { if (drag && playing && !paused) { camYaw -= e.movementX * .005; camPitch = clamp(camPitch + e.movementY * .004, .05, 1.25); } });
canvas.addEventListener('wheel', e => { camDist = clamp(camDist + e.deltaY * .01, 5, 18); });
// UI buttons
$('missions').addEventListener('click', () => { missionsOpen = !missionsOpen; renderMissions(); });
$('missions').addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
function setPause(v) { paused = v; $('pause').classList.toggle('hidden', !v); $('pQual').textContent = 'QUALITY: ' + quality.toUpperCase(); if (v) { joy.id = look.id = null; joy.x = joy.y = 0; joyVisual(false); } }
$('pausebtn').addEventListener('click', () => setPause(true));
$('pResume').addEventListener('click', () => setPause(false));
$('pQual').addEventListener('click', () => { quality = quality === 'low' ? 'medium' : quality === 'medium' ? 'high' : 'low'; applyQuality(); $('pQual').textContent = 'QUALITY: ' + quality.toUpperCase(); });
$('pLeave').addEventListener('click', () => { socket.emit('leave'); leaveToMenu(''); });
$('codeJoin').addEventListener('click', () => joinRoom($('code').value.trim()));
$('code').addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom($('code').value.trim()); });
$('name').value = store.get('ccn') || '';

// ================= SIMULATION =================
function collide(p) {
  const r = .55;
  for (const c of cols) {
    const cx = clamp(p.x, c.x1, c.x2), cz = clamp(p.z, c.z1, c.z2), dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      if (d2 > 1e-6) { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
      else { const l = p.x - c.x1, rt = c.x2 - p.x, tp = p.z - c.z1, bt = c.z2 - p.z, m = Math.min(l, rt, tp, bt); if (m === l) p.x = c.x1 - r; else if (m === rt) p.x = c.x2 + r; else if (m === tp) p.z = c.z1 - r; else p.z = c.z2 + r; }
    }
  }
  for (const c of circs) { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + r; if (d < m && d > 1e-6) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; } }
}
function updateMe(dt) {
  let ix = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.x, iz = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + joy.y;
  const l = Math.hypot(ix, iz); if (l > 1) { ix /= l; iz /= l; }
  const sy = Math.sin(camYaw), cy = Math.cos(camYaw), dx = -sy * iz + cy * ix, dz = -cy * iz - sy * ix;
  const run = runTog || keys.ShiftLeft || keys.ShiftRight, sp = me.sled ? 18 : run ? 11 : 6.2;
  const acc = (me.sled ? 6 : me.onGround ? 45 : 14) * dt;
  me.vx += clamp(dx * sp - me.vx, -acc, acc); me.vz += clamp(dz * sp - me.vz, -acc, acc);
  if (jumpReq && me.onGround) { me.vy = 9; me.onGround = false; ping(400); }
  jumpReq = false;
  me.vy -= 26 * dt; me.y += me.vy * dt; if (me.y <= 0) { me.y = 0; me.vy = 0; me.onGround = true; }
  me.x += me.vx * dt; me.z += me.vz * dt; collide(me);
  me.x = clamp(me.x, -106, 106); me.z = clamp(me.z, -106, 106);
  const spd = Math.hypot(me.vx, me.vz);
  if (spd > .5) me.ry = lerpAngle(me.ry, Math.atan2(me.vx, me.vz), 1 - Math.exp(-12 * dt));
  const av = me.av; av.position.set(me.x, me.y + (me.sled ? .35 : 0), me.z); av.rotation.y = me.ry; animAvatar(av, spd, me.sled, dt);
  me.spd = spd;
}
const _v = new THREE.Vector3();
function updateCam(dt) {
  const cp = Math.cos(camPitch), sp = Math.sin(camPitch);
  _v.set(me.x + Math.sin(camYaw) * cp * camDist, Math.max(me.y + 2 + sp * camDist, .8), me.z + Math.cos(camYaw) * cp * camDist);
  camera.position.lerp(_v, 1 - Math.exp(-14 * dt)); camera.lookAt(me.x, me.y + 2.3, me.z);
}
function updateRemotes(dt) {
  const k = 1 - Math.exp(-10 * dt);
  remotes.forEach(r => {
    if (!r.init) return;
    r.cur.x += (r.t.x - r.cur.x) * k; r.cur.y += (r.t.y - r.cur.y) * k; r.cur.z += (r.t.z - r.cur.z) * k; r.ry = lerpAngle(r.ry, r.t.ry, k);
    r.av.position.set(r.cur.x, r.cur.y + (r.s ? .35 : 0), r.cur.z); r.av.rotation.y = r.ry; animAvatar(r.av, r.a, r.s, dt);
  });
}
let sendT = 0;
function sendState(dt) {
  sendT += dt; if (sendT < .066 || !socket.connected) return; sendT = 0;
  socket.volatile.emit('st', { x: +me.x.toFixed(2), y: +me.y.toFixed(2), z: +me.z.toFixed(2), r: +me.ry.toFixed(2), a: +(me.spd || 0).toFixed(1), s: me.sled ? 1 : 0 });
}
function updateDecor(t, dt) {
  const m = tree.mode, pulse = .5 + .5 * Math.sin(t * 3);
  tree.mats.forEach((mat, i) => {
    mat.opacity = m === 0 ? .08 : m === 1 ? .6 + .4 * Math.sin(t * 2 + i * 2.1) : m === 2 ? (Math.floor(t * 4) % 3 === i ? 1 : .12) : (Math.floor(t * 8) % 2 ? 1 : .15);
  });
  tree.star.material.opacity = m === 0 ? .25 : .7 + pulse * .3; tree.star.scale.setScalar(m === 3 ? 12 + pulse * 8 : 14);
  tree.light.intensity = m === 0 ? .25 : 1.2 + pulse * (m === 3 ? 1 : .3);
  lightMats.forEach((mat, i) => { mat.opacity = .6 + .4 * Math.sin(t * 2.4 + i * 2.1); });
  snowmen.forEach(s => { if (s.t > 0) { s.t -= dt * 1.5; s.g.scale.y = 1 + Math.sin(Math.max(s.t, 0) * PI * 3) * .12; if (s.t <= 0) s.g.scale.y = 1; } });
}
const mini = $('mini').getContext('2d');
function drawMini() {
  const S = 100, k = S / 230, c = mini; c.clearRect(0, 0, S, S); c.save(); c.beginPath(); c.arc(50, 50, 50, 0, 2 * PI); c.clip();
  c.fillStyle = 'rgba(30,40,90,.9)'; c.fillRect(0, 0, S, S);
  const P = (x, z) => [50 + (x - me.x) * k * 1.6, 50 + (z - me.z) * k * 1.6];
  c.fillStyle = '#8e9ab3'; let a = P(-110, -6), b = P(110, 6); c.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); a = P(-6, -110); b = P(6, 110); c.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
  c.fillStyle = '#4a5a8a'; cols.forEach(q => { if (q.x2 - q.x1 > 4) { const p = P(q.x1, q.z1); c.fillRect(p[0], p[1], (q.x2 - q.x1) * k * 1.6, (q.z2 - q.z1) * k * 1.6); } });
  c.fillStyle = '#2e8b4a'; let p = P(0, 0); c.beginPath(); c.arc(p[0], p[1], 4, 0, 2 * PI); c.fill();
  c.fillStyle = '#ffd24a'; giftObjs.forEach(g => { if (g.on) { const q = P(g.x, g.z); c.fillRect(q[0] - 1, q[1] - 1, 3, 3); } });
  if (race.on) { c.fillStyle = '#66ffaa'; const q = P(CPS[race.i][0], CPS[race.i][1]); c.beginPath(); c.arc(q[0], q[1], 4, 0, 2 * PI); c.fill(); }
  c.fillStyle = '#4ad7ff'; remotes.forEach(r => { if (r.init) { const q = P(r.cur.x, r.cur.z); c.beginPath(); c.arc(q[0], q[1], 3, 0, 2 * PI); c.fill(); } });
  c.fillStyle = '#fff'; c.beginPath(); c.arc(50, 50, 3.5, 0, 2 * PI); c.fill(); c.restore();
}

// ================= MAIN LOOP =================
let last = performance.now(), tAcc = 0, miniT = 0, orbit = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now; tAcc += dt;
  if (playing && !paused) {
    updateMe(dt); updateRemotes(dt); updateCam(dt); updateGifts(dt, tAcc); updateRace(dt); updateInteract(); sendState(dt);
    miniT += dt; if (miniT > .12) { miniT = 0; drawMini(); }
    moon.position.set(me.x - 50, 100, me.z - 30); moon.target.position.set(me.x, 0, me.z);
  } else if (!playing) {
    orbit += dt * .08; camera.position.set(Math.cos(orbit) * 62, 24, Math.sin(orbit) * 62); camera.lookAt(0, 16, 0); updateGifts(0, tAcc);
  } else { updateRemotes(dt); }
  updateDecor(tAcc, dt); updateSnow(dt, tAcc);
  renderer.render(scene, camera);
}

// ================= LOADING SCREEN =================
function showLoading(ms, done) {
  window.__ccStarted = true;
  const L = $('loading'), bar = $('lbar'), txt = $('ltxt'); const t0 = performance.now();
  L.style.display = 'flex'; L.classList.remove('hide'); bar.style.width = '0%';
  const msgs = ['Hanging the lights…', 'Baking gingerbread…', 'Waking up Santa…', 'Wrapping the gifts…', 'Welcome to Christmas City!'];
  (function tick() {
    const p = Math.min(1, (performance.now() - t0) / ms); bar.style.width = (p * 100) + '%'; txt.textContent = msgs[Math.min(4, Math.floor(p * 5))].toUpperCase();
    if (p < 1) requestAnimationFrame(tick); else { if (done) done(); L.classList.add('hide'); setTimeout(() => { if (L.classList.contains('hide')) L.style.display = 'none'; }, 800); }
  })();
}
applyQuality(); joyVisual(false);
showLoading(4000);
requestAnimationFrame(frame);
})();
