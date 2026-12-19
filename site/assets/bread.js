/* The bakery: every job is a bread, one hour is one unit long. */
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const { PI, sin, cos, abs, min, max, sqrt, pow, ceil, floor } = Math;
const clamp = (v, a, b) => min(b, max(a, v)), mixN = (a, b, t) => a + (b - a) * t, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const bump = (x, y, z) => 0.5 + 0.25 * (sin(x * 3.1 + y * 2.3) * sin(z * 3.7 - x * 1.3) + sin(x * 7.7 - z * 5.1 + 1.7) * sin(y * 6.9 + x * 4.3)) + 0.12 * sin(x * 19 + z * 23) * sin(y * 21 - z * 13);

const SHAPE = {
  loaf: { h: 0.68, d: 0.56 }, baguette: { h: 0.5, d: 0.38 }, plait: { h: 0.6, d: 0.46 }, croissant: { h: 0.6, d: 0.44 }, iced: { h: 0.56, d: 0.44 }, bun: { h: 0.66, d: 0.6 },
};
const C = (h) => new THREE.Color(h), GOLD = C("#e0963a"), BROWN = C("#b25d1c"), DARK = C("#86390f"), PALE = C("#f8dca0"), CRUMB = C("#fff3d4"), ICE = C("#e5336c");

/* One bread, L hours long. A cut end shows the crumb: that job carries on elsewhere. */
export function shape(type, L, cutL = false, cutR = false) {
  const s = SHAPE[type], H = min(s.h, L * 0.52 + 0.12), D = min(s.d, L * 0.6 + 0.08), nu = ceil(L * 46) + 26, nv = 44, e = min(L * 0.48, type === "baguette" ? 0.5 : 0.4);
  const pos = [], col = [], idx = [], k = new THREE.Color(), end = [[], []];
  for (let i = 0; i <= nu; i++) {
    const q = i / nu, u = cutL || cutR ? q : 0.35 * q + 0.65 * (0.5 - 0.5 * cos(PI * q)), x = (u - 0.5) * L, dl = cutL ? 9 : u * L, dr = cutR ? 9 : (1 - u) * L, d = min(dl, dr);
    let r = d >= e ? 1 : sqrt(max(0, 1 - pow((e - d) / e, 2.2)));
    if (type === "croissant") { const m = cutL ? 1 - u : cutR ? u : 1 - abs(2 * u - 1); r = cutL || cutR ? pow(max(0, sin(m * PI / 2)), 0.7) : pow(max(0, sin(m * PI / 2)), 0.75); }
    for (let j = 0; j <= nv; j++) {
      const a = j / nv * 2 * PI - PI / 2, c = cos(a), si = sin(a), n = bump(x * 1.7 + L, si * 2, c * 2); let f = r * (0.965 + 0.07 * n), pale = 0, top = max(0, si);
      if (type === "loaf" || type === "baguette") { // slashes open up as it bakes
        const step = type === "loaf" ? 0.44 : 0.36, t = ((x + c * (type === "loaf" ? 0.22 : 0.3)) / step + 50.5) % 1, cut = (1 - smooth(0.05, 0.2, abs(t - 0.5))) * smooth(0.45, 0.75, si) * smooth(0.12, 0.3, d);
        f *= 1 - 0.09 * cut + 0.035 * smooth(0.2, 0.28, abs(t - 0.5)) * smooth(0.45, 0.75, si); pale = cut;
      }
      if (type === "plait") { const w = abs(sin(x * 5.2 + (c > 0 ? 1 : -1) * a * 1.15 + (c > 0 ? 0 : PI / 2))); f *= 0.8 + 0.24 * pow(w, 0.7); pale = (1 - smooth(0.05, 0.4, w)) * 0.5; }
      if (type === "croissant") { const m = abs(2 * (cutL ? 0.5 + (1 - u) / 2 : cutR ? 0.5 - u / 2 + 0.5 : u) - 1), w = (m * 2.9 + 4.45 - c * 0.22 - si * 0.1) % 1; f *= 0.9 + 0.16 * sqrt(1 - w); pale = smooth(0.8, 1, w) * 0.6; }
      let y = si > 0 ? H * f * pow(si, 0.86) : 0.2 * H * f * si, z = D * f * Math.sign(c) * pow(abs(c), 0.92);
      if (type === "croissant") z += 0.3 * (cutL || cutR ? 0 : pow(2 * u - 1, 2)) - 0.05;
      k.copy(GOLD).lerp(BROWN, clamp(top * 1.05 - 0.12, 0, 1)).lerp(DARK, pow(top, 5) * 0.35).lerp(PALE, clamp(pale * 0.85 + (si < 0 ? 0.25 : 0), 0, 1));
      if (type === "iced" && si > 0.42 + 0.16 * sin(x * 7 + c * 2) && d > 0.07) { k.copy(ICE); y += 0.035; }
      pos.push(x, y + 0.2 * H, z); col.push(k.r, k.g, k.b);
      if (i < nu && j < nv) { const b = i * (nv + 1) + j; idx.push(b, b + 1, b + nv + 1, b + 1, b + nv + 2, b + nv + 1); }
      if ((i === 0 && cutL) || (i === nu && cutR)) end[i ? 1 : 0].push([x, y + 0.2 * H, z]);
    }
  }
  end.forEach((ring, q) => { // the cut face
    if (!ring.length) return; const mid = [ring[0][0], H * 0.55, 0], b0 = pos.length / 3, rings = 7;
    for (let t = 0; t <= rings; t++) ring.forEach(([x, y, z]) => {
      const w = t / rings, yy = mixN(mid[1], y, w), zz = mixN(0, z, w); k.copy(CRUMB).lerp(BROWN, w > 0.97 ? 0.9 : 0);
      pos.push(x, yy, zz); col.push(k.r, k.g, k.b);
    });
    const m = ring.length; for (let t = 0; t < rings; t++) for (let j = 0; j < m - 1; j++) { const a = b0 + t * m + j; q ? idx.push(a, a + m, a + 1, a + 1, a + m, a + m + 1) : idx.push(a, a + 1, a + m, a + 1, a + m + 1, a + m); }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/* bake: 0 is raw dough, 1 is done, 2 is burnt. */
export function crust(type) {
  const bake = { value: 0 }, m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: type === "iced" ? 0.35 : 0.58, side: THREE.DoubleSide, envMapIntensity: 0.6 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uBake = bake;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
uniform float uBake; varying vec3 vAt;
float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y), mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }
float crusty(vec3 p){ return vn(p*7.)*.55 + vn(p*17.)*.3 + vn(p*41.)*.15; }`)
      .replace("#include <color_fragment>", `
  vec3 at = vAt + 20.; float n = crusty(at), done = clamp(uBake, 0., 1.);
  vec3 raw = vec3(.90, .74, .47) * (.94 + .1 * n), hot = vColor * mix(.62, 1.3, n);
  ${type === "loaf" ? "hot = mix(hot, vec3(.95,.86,.70), smoothstep(.52,.66, vn(at*5.)*.6+vn(at*26.)*.4) * smoothstep(.2,.45,vAt.y) * .6);" : ""}
  ${type === "iced" ? "bool ice = vColor.b > vColor.g * 1.25; if (ice) { hot = vColor; vec3 c = floor(at*15.); float q = h3(c); if (q > .86 && length(fract(at*15.)-.5) < .42) hot = q > .95 ? vec3(1.,.72,.12) : vec3(1.); }" : ""}
  float inside = smoothstep(.45, .6, vColor.b); // the cut face: pale, with air holes
  hot = mix(hot, mix(vec3(.96,.80,.50), vec3(.70,.43,.17), smoothstep(.58,.7, vn(at*13.)*.65 + vn(at*31.)*.35)), inside);
  diffuseColor.rgb = mix(mix(raw, hot, done), vec3(.05,.028,.02) * (.6 + n), clamp(uBake - 1., 0., 1.));`)
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += diffuseColor.rgb * inside * .42;")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
  { float b = crusty(at) * .035 * (.35 + done); vec3 dx = dFdx(vViewPosition), dy = dFdy(vViewPosition); vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1); normal = normalize(abs(det) * normal + sign(det) * (dFdx(b) * r1 + dFdy(b) * r2)); }`);
  };
  m.customProgramCacheKey = () => `bread-${type}`; // each bread has its own shader
  m.userData.bake = bake; return m;
}

const TILT = 0.3;
function studio(alphaCanvas) {
  const renderer = new THREE.WebGLRenderer({ canvas: alphaCanvas, antialias: true, alpha: true, preserveDrawingBuffer: !alphaCanvas });
  renderer.toneMapping = THREE.LinearToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(); scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(renderer), 0.04).texture;
  const sun = new THREE.DirectionalLight("#fff2d8", 2.3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02; scene.add(sun, sun.target);
  return { renderer, scene, sun, camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 60) };
}
const aim = (camera, x, y, w, h) => { camera.left = -w / 2; camera.right = w / 2; camera.top = h / 2; camera.bottom = -h / 2; camera.position.set(x, y + sin(TILT) * 20, cos(TILT) * 20); camera.lookAt(x, y, 0); camera.updateProjectionMatrix(); };

/* Still pictures, for the rows of buns and the bar charts. */
let still = null;
export function photo(type, L, bake, height = 90) {
  still ??= studio(); const { renderer, scene, sun, camera } = still, tall = type === "baguette" ? 0.72 : 1.02;
  const mat = crust(type); mat.userData.bake.value = bake; const m = new THREE.Mesh(shape(type, L), mat); scene.add(m);
  sun.position.set(-3, 7, 5); renderer.setPixelRatio(1); renderer.setSize(min(2400, height * L / tall), height, false); aim(camera, 0, tall * 0.44, L, tall); renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL("image/png"); scene.remove(m); m.geometry.dispose(); mat.dispose(); return url;
}
export function closeStudio() { if (still) { still.renderer.dispose(); still.renderer.forceContextLoss(); still = null; } }

/* A board or several with breads on them. Draws only while something moves. */
export function createShelves(canvas, { reduced }) {
  const { renderer, scene, sun, camera } = studio(canvas);
  renderer.setPixelRatio(min(devicePixelRatio, 2));
  const boards = new THREE.Group(), items = new Map(), marble = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.5, envMapIntensity: 0.75 }), brass = new THREE.MeshStandardMaterial({ color: "#d9a441", metalness: 1, roughness: 0.28 });
  scene.add(boards); let W = 1, H = 1, ppu = 100, cx = 0, cy = 0, frame = 0, last = 0, ready = () => {};
  const v = new THREE.Vector3();

  function board(x, y, w) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, 1.5), marble); b.position.set(x, y - 0.05, 0); b.receiveShadow = true;
    const r = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, 0.03), brass); r.position.set(x, y - 0.03, 0.76); boards.add(b, r);
  }
  function view(w, h, unit, x, y) {
    W = w; H = h; ppu = unit; cx = x; cy = y; renderer.setSize(w, h, false); aim(camera, x, y, w / unit, h / unit); camera.updateMatrixWorld();
    const s = max(w, h) / unit * 0.62, c = sun.shadow.camera; sun.position.set(x - 4, y + 9, 7); sun.target.position.set(x, y, 0); Object.assign(c, { left: -s, right: s, top: s, bottom: -s, near: 0.1, far: 30 }); c.updateProjectionMatrix();
  }
  function draw(now) {
    const dt = min(0.12, (now - last) / 1000 || 0.016); last = now; let live = false;
    for (const it of items.values()) {
      if (it.t < 1) {
        it.t = reduced ? 1 : min(1, it.t + dt / it.time); const t = clamp((it.t * (it.time) - it.delay) / (it.time - it.delay), 0, 1), k = t * t * (3 - 2 * t), a = it.a, b = it.b, m = it.mesh;
        const rise = smooth(0, 0.45, t), go = smooth(0.35, 1, t), far = Math.hypot(b.x - a.x, b.y - a.y);
        it.now = { x: mixN(a.x, b.x, go), y: mixN(a.y, b.y, go), l: mixN(a.l, b.l, rise), h: mixN(a.h, b.h, rise), bake: mixN(a.bake, b.bake, rise), yaw: mixN(a.yaw || 0, b.yaw || 0, go) };
        m.position.set(it.now.x, it.now.y + (far > 0.05 ? sin(go * PI) * min(0.75, 0.25 + far * 0.15) : 0), far > 1 ? sin(go * PI) * 1.2 : 0);
        m.rotation.z = far > 0.5 ? sin(go * PI * 2) * 0.12 : 0; live = true; if (k < 0) live = true;
      }
      const n = it.now, jelly = it.t < 1 ? 1 + 0.04 * sin(it.t * 40) * (1 - it.t) : 1;
      it.mesh.scale.set(max(0.001, n.l / it.L), n.h * jelly, n.h); it.mesh.visible = n.l > 0.02; it.mesh.rotation.y = n.yaw || 0; it.mesh.material.userData.bake.value = n.bake;
    }
    renderer.render(scene, camera); ready();
    if (live) frame = requestAnimationFrame(draw); else frame = 0;
  }
  const wake = () => { if (!frame) { last = performance.now(); frame = requestAnimationFrame(draw); } };
  return {
    clearBoards() { boards.clear(); }, board, view, wake,
    /* geometry is kept per length, so cutting a loaf only swaps the mesh */
    put(id, type, to, { cutL, cutR, delay = 0, time = 1.5, snap } = {}) {
      let it = items.get(id);
      if (!it) { const mesh = new THREE.Mesh(undefined, crust(type)); mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh); it = { mesh, geo: new Map(), now: { ...to, l: 0 }, t: 1 }; items.set(id, it); }
      if (to.l > 0) {
        const L = to.full ?? to.l, key = `${type}|${L.toFixed(3)}|${cutL}|${cutR}`; if (!it.geo.has(key)) { if (it.geo.size > 12) { for (const g of it.geo.values()) g.dispose(); it.geo.clear(); } it.geo.set(key, shape(type, L, cutL, cutR)); }
        it.mesh.geometry = it.geo.get(key); it.L = L;
      }
      it.L ??= 1; it.a = snap ? { ...to } : { ...it.now }; it.b = { ...to }; it.t = snap ? 0.999 : 0; it.delay = snap ? 0 : delay; it.time = time + (snap ? 0 : delay); wake();
    },
    px(x, y, z = 0) { v.set(x, y, z).project(camera); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; },
    settled() { return !frame; }, night(n) { renderer.toneMappingExposure = n ? 0.82 : 1; sun.color.set(n ? "#ffc98a" : "#fff2d8"); wake(); },
    get ppu() { return ppu; }, tilt: TILT, at: () => [cx, cy], onDraw(f) { ready = f; },
  };
}
