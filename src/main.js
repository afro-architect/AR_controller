import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { ARButton } from 'three/addons/webxr/ARButton.js';

// Add ?pick to the URL to click the model and read out coordinates for annotations.json
const PICK_MODE = new URLSearchParams(location.search).has('pick');

const data = await (await fetch('src/annotations.json')).json();
// Examples live once in data.examples; each part lists the ids it uses (an inline object still works).
for (const h of data.hotspots) h.exampleList = (h.examples || []).map((e) => (typeof e === 'string' ? data.examples[e] : e)).filter(Boolean);

// ---------- scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.01, 100);
camera.position.set(0, 0.5, 0.42);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 0, 0);
const qp = new URLSearchParams(location.search);   // optional: ?cam=x,y,z&tgt=x,y,z to open at a chosen view
if (qp.get('cam')) camera.position.fromArray(qp.get('cam').split(',').map(Number));
if (qp.get('tgt')) controls.target.fromArray(qp.get('tgt').split(',').map(Number));

scene.add(new THREE.HemisphereLight(0xffffff, 0x444455, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(1, 2, 1.5);
scene.add(sun);

// Everything (model + markers) lives in this group, so it can be scaled/placed for AR together.
const rig = new THREE.Group();
scene.add(rig);

// ---------- load model ----------
const progressEl = document.getElementById('progress');
const onProgress = (e) => { if (e.total) progressEl.textContent = Math.round(e.loaded / e.total * 100) + '%'; };

async function loadModel() {
  const objLoader = new OBJLoader();
  let haveMtl = false;
  try {
    const mtl = await new MTLLoader().loadAsync(data.material);
    mtl.preload();
    objLoader.setMaterials(mtl);
    haveMtl = true;
  } catch { /* no .mtl file: use a plain wood color */ }
  const obj = await objLoader.loadAsync(data.model, onProgress);
  if (!haveMtl) {
    const wood = new THREE.MeshStandardMaterial({ color: 0xc9a276, roughness: 0.75, side: THREE.DoubleSide });
    obj.traverse((m) => { if (m.isMesh) m.material = wood; });
  }
  return obj;
}

const model = await loadModel();
// Inner group keeps original Rhino coordinates, so hotspot positions match the file.
const modelSpace = new THREE.Group();
modelSpace.add(model);
const box = new THREE.Box3().setFromObject(model);
const size = box.getSize(new THREE.Vector3());
const center = box.getCenter(new THREE.Vector3());
const scale = 0.5 / Math.max(size.x, size.y, size.z); // fit to ~50 cm
modelSpace.scale.setScalar(scale);
modelSpace.position.copy(center).multiplyScalar(-scale);
rig.add(modelSpace);
document.getElementById('loading').remove();

// ---------- floating text labels (like the 8th Wall version) ----------
try { await Promise.race([document.fonts.load('600 80px Nunito'), new Promise((r) => setTimeout(r, 2500))]); } catch {}
const LABEL_H = 0.7;            // base text height; control names use 1.3x, headings 1.0x (see makeLabel)            // text height in model units
const _q = new URLSearchParams(location.search);
const LABEL_LEAN_DEG = +(_q.get('lean') ?? 26);       // degrees the text leans up from lying flat (original look)
const LABEL_OPACITY = +(_q.get('op') ?? 1);      // 1 = solid, lower = softer
const LABEL_LIFT = 1.45;         // how far above the surface the text hovers
function labelTexture(text, fill, shadow = true) {
  // Matches the 8th Wall look: light, thin, all-caps, plain white text, multi-word names stacked on two lines.
  const px = 52, pad = 14, lead = 1.08;
  const words = text.split(' ');
  let lines = [text];
  if (words.length > 1 && text.length > 5) { // split at the most even point
    let best = 1, diff = 1e9;
    for (let i = 1; i < words.length; i++) {
      const d = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length);
      if (d < diff) { diff = d; best = i; }
    }
    lines = [words.slice(0, best).join(' '), words.slice(best).join(' ')];
  }
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = `600 ${px}px Nunito, \"Avenir Next\", \"Segoe UI\", system-ui, sans-serif`;
  g.font = font; g.letterSpacing = '4px';
  const w = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width))) + pad * 2;
  const h = Math.ceil(px * lead * lines.length) + pad * 2;
  c.width = w; c.height = h;
  g.font = font; g.letterSpacing = '4px';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (shadow) { g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = 6; g.shadowOffsetY = 1; } // soft shadow for white text only; purple stays flat so it stays crisp
  g.fillStyle = fill;
  lines.forEach((l, i) => g.fillText(l, w / 2 + 2, pad + px * lead * (i + 0.5) + 2));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return { tex, aspect: w / h, hUnits: h / (px + pad * 2) };
}
function makeLabel(text, tone = 'white', sizeMul = 1) {
  const tex = { white: labelTexture(text, '#ffffff'), heading: labelTexture(text, '#8f3ff5', false), gold: labelTexture(text, '#ffd98a') };
  const a = tex.white;
  const mat = new THREE.MeshBasicMaterial({ map: a.tex, transparent: true, opacity: 0, depthWrite: false, depthTest: false });
  const K = LABEL_H * (tone === 'heading' ? 1.0 : 1.3) * sizeMul;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(K * a.hUnits * a.aspect, K * a.hUnits), mat);
  mesh.rotation.x = -Math.PI / 2 + THREE.MathUtils.degToRad(LABEL_LEAN_DEG); // only used if ?lean is set
  mesh.renderOrder = 5;
  mesh.userData.size = [K * a.hUnits * a.aspect, K * a.hUnits];
  mesh.userData.active = false; mesh.userData.tone = tone === 'heading' ? 'heading' : 'white';
  const apply = () => { mat.map = tex[mesh.userData.active ? 'gold' : mesh.userData.tone].tex; };
  mesh.userData.setActive = (on) => { mesh.userData.active = on; apply(); };
  mesh.userData.setTone = (t) => { if (mesh.userData.tone !== t) { mesh.userData.tone = t; apply(); } };
  mesh.userData.mat = mat;
  apply();
  return mesh;
}

// ---------- hotspots ----------
// Each hotspot can have several positions (for example, four channel faders share one explanation).
// The first position gets the numbered button; the others get small dots that open the same panel.
const labelsEl = document.getElementById('labels');
const PIN_LIFT = 1.1; 
const PIN_TILT_DEG = +(_q.get('pintilt') ?? 35); // stems lean this far from vertical, all the same direction
const PIN_LEAN = PIN_LIFT * Math.tan(THREE.MathUtils.degToRad(PIN_TILT_DEG)); // sideways shift of the dot (model units, leans toward the back edge, away from the user)
const surfRay = new THREE.Raycaster(); modelSpace.updateMatrixWorld(true);
function snapToSurface(a) { // drop each pin base onto the model surface so every stem touches its control
  const w = a.getWorldPosition(new THREE.Vector3()); w.y += 5 * scale;
  surfRay.set(w, new THREE.Vector3(0, -1, 0));
  const hit = surfRay.intersectObject(model, true)[0];
  if (hit) a.position.y = modelSpace.worldToLocal(hit.point.clone()).y + 0.02;
}           // how high each pin floats above its control (model units)
const markerGeo = new THREE.SphereGeometry(0.005, 16, 16);
const leadersEl = document.getElementById('leaders');
const SVGNS = 'http://www.w3.org/2000/svg';
const hotspots = data.hotspots.map((h, i) => {
  const points = h.positions.map((pos, k) => {
    const anchor = new THREE.Object3D();
    anchor.position.fromArray(pos);
    modelSpace.add(anchor);
    snapToSurface(anchor);

    // 3D marker (visible in VR/AR, where HTML overlays don't show)
    const marker = new THREE.Mesh(markerGeo, new THREE.MeshBasicMaterial({ color: 0x1f5b57 }));
    marker.scale.setScalar(1 / scale);
    marker.userData.hotspot = i;
    marker.userData.point = k;
    marker.position.set(0, PIN_LIFT, -PIN_LEAN);
    anchor.add(marker);
    const stem = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, PIN_LIFT, -PIN_LEAN)]),
      new THREE.LineBasicMaterial({ color: 0xf4ecdc }));
    anchor.add(stem);

    // Flat 2D pin: a thin stem and a tiny base point on the control, with the dot floating above
    const line = document.createElementNS(SVGNS, 'line');
    const base = document.createElementNS(SVGNS, 'circle');
    base.setAttribute('r', 1.8);
    leadersEl.append(line, base);

    // HTML button (desktop + phone)
    const btn = document.createElement('button');
    btn.className = 'hotspot';
    btn.setAttribute('aria-label', h.title);
    if (!k) {
    }
    if (k) btn.tabIndex = -1;
    btn.addEventListener('click', () => { openPanel(i, k); playCurrent(); });
    btn.addEventListener('pointerenter', () => { hotspots[i].points.forEach((p) => p.btn.classList.add('hover')); hotspots[i].label?.userData.setActive(true); });
    btn.addEventListener('pointerleave', () => { hotspots[i].points.forEach((p) => p.btn.classList.remove('hover')); if (current !== i) hotspots[i].label?.userData.setActive(false); });
    labelsEl.append(btn);
    return { anchor, marker, stem, btn, line, base };
  });
  let label = null;
  if (h.label) {
    label = makeLabel(h.label, h.labelTone, h.labelScale || 1);
    const [dx, dz] = h.labelOffset || [0, -0.8];
    const p0 = h.positions[0];
    label.position.set(p0[0] + dx, LABEL_LIFT, p0[2] + dz);
    modelSpace.add(label);
  }
  return { ...h, points, label };
});
const allMarkers = hotspots.flatMap((h) => h.points.map((p) => p.marker));

// Parts list (keyboard- and phone-friendly way to reach every part)
const partsEl = document.getElementById('parts-list');
hotspots.forEach((h, i) => {
  const b = document.createElement('button');
  b.textContent = h.title;
  b.addEventListener('click', () => { openPanel(i); playCurrent(); document.getElementById('parts').open = false; });
  partsEl.append(b);
});
let labelsAlways = new URLSearchParams(location.search).has('labels');
document.getElementById('toggle-labels').addEventListener('click', (e) => {
  labelsAlways = !labelsAlways;
  e.target.textContent = labelsAlways ? 'Labels: always on' : 'Labels: on hover';
});

// ---------- panel + audio ----------
const panel = document.getElementById('panel');
const playBtn = document.getElementById('play');
const audio = new Audio();
let current = -1;

let anchorBtn = null;
function openPanel(i, k = 0) {
  const h = hotspots[i];
  current = i;
  anchorBtn = h.points[k].btn;
  hotspots.forEach((x, j) => { x.points.forEach((p) => p.btn.classList.toggle('active', j === i)); x.label?.userData.setActive(j === i); });
  document.getElementById('p-title').textContent = h.title;
  document.getElementById('p-text').textContent = h.text;
  document.getElementById('p-transcript').textContent = h.transcript || '';
  setTranscript(false);
  stopAudio();
  buildExamples(h);
  panel.hidden = false;
  showXRLabel(h);
}
function stopAudio() {
  playToken++;
  audio.pause();
  if (typeof exVideo !== 'undefined') { exVideo.pause(); exVideo.hidden = true; }
  if (typeof resetExamples === 'function' && exList) resetExamples();
  speechSynthesis.cancel();
  playBtn.textContent = '▶ Play';
}
let playToken = 0;
function playCurrent() {
  const h = hotspots[current];
  if (!h) return;
  if (!audio.paused || speechSynthesis.speaking) return stopAudio();
  const my = ++playToken;
  audio.src = h.audio;
  audio.onended = () => (playBtn.textContent = '▶ Play');
  audio.play().then(() => { if (my === playToken) playBtn.textContent = '❚❚ Pause'; })
    .catch((err) => {
      // Never speak if the clip was only interrupted (new click) or this request is out of date.
      if (my !== playToken || err?.name === 'AbortError') return;
      // Optional robot voice, off by default. Turn on with "speechFallback": true in annotations.json.
      if (!data.speechFallback) return;
      const u = new SpeechSynthesisUtterance(h.transcript || h.text);
      u.onend = () => (playBtn.textContent = '▶ Play');
      speechSynthesis.speak(u);
      playBtn.textContent = '■ Stop';
    });
}
audio.onended = () => (playBtn.textContent = '▶ Play');
playBtn.addEventListener('click', playCurrent);
// ---------- "Hear the effect" examples (only files that exist are shown) ----------
const exBox = document.getElementById('ex');
const exList = document.getElementById('ex-list');
const exCaption = document.getElementById('ex-caption');
const exVideo = document.getElementById('ex-video');
const exists = new Map();
function fileExists(url) {
  if (!exists.has(url)) exists.set(url, fetch(url, { method: 'HEAD' }).then((r) => r.ok && !/text\/html/.test(r.headers.get('content-type') || '')).catch(() => false));
  return exists.get(url);
}
import { createWaveform } from './waveform.js';
const wf = createWaveform(document.getElementById('wf'), audio);
let exToken = 0;
async function buildExamples(h) {
  const token = ++exToken;
  exBox.hidden = true; exVideo.pause(); exVideo.hidden = true; exList.innerHTML = ''; exCaption.textContent = ''; wf.clear();
  if (!h.exampleList?.length) return;
  const ok = await Promise.all(h.exampleList.map((e) => fileExists(e.audio || e.video)));
  if (token !== exToken) return;
  const list = h.exampleList.filter((_, n) => ok[n]);
  if (!list.length) return;
  for (const e of list) {
    const b = document.createElement('button');
    b.className = 'ex-btn';
    b.textContent = '▶ ' + e.label;
    if (e.video) {   // diagram video instead of audio
      b.textContent = '▶ ' + e.label;
      b.addEventListener('click', () => {
        const on = b.classList.contains('on'); stopAudio();
        if (on) return;
        exVideo.src = e.video; exVideo.hidden = false; exVideo.play().catch(() => {});
        b.classList.add('on'); b.textContent = '❚❚ ' + e.label; exCaption.textContent = e.caption || '';
      });
      exList.append(b); continue;
    }
    b.addEventListener('click', () => {
      const playing = b.classList.contains('on');
      stopAudio();
      if (playing) return;
      audio.src = e.audio;
      audio.play().then(() => { b.classList.add('on'); b.textContent = '❚❚ ' + e.label; exCaption.textContent = (e.caption || '') + (e.credit ? `  Audio: ${e.credit} (${e.license}).` : ''); wf.load(e); }).catch(() => {});
      audio.onended = () => resetExamples();
    });
    exList.append(b);
  }
  exBox.hidden = false;
  const pickEx = _q.get('ex');   // ?ex=beatmatch opens that example's waveform (for screenshots)
  const first = list.find((e) => e.bpm && (!pickEx || (e.audio || '').includes(pickEx)));
  if (first) wf.load(first);
}
function resetExamples() {
  exList.querySelectorAll('.ex-btn').forEach((b) => { b.classList.remove('on'); b.textContent = '▶ ' + b.textContent.replace(/^[▶❚ ]+/, ''); });
  exCaption.textContent = '';
  playBtn.textContent = '▶ Play';
}

const moreBtn = document.getElementById('more');
const txBox = document.getElementById('tx');
function setTranscript(open) {
  txBox.hidden = !open;
  moreBtn.setAttribute('aria-expanded', open);
  moreBtn.textContent = open ? '<< Hide transcript' : '>> Transcript';
}
moreBtn.addEventListener('click', () => setTranscript(txBox.hidden));

// Keep the callout next to its dot (on small screens CSS turns it into a bottom sheet).
function placeCallout() {
  if (panel.hidden || !anchorBtn || matchMedia('(max-width: 700px)').matches) return;
  const x = parseFloat(anchorBtn.style.left), y = parseFloat(anchorBtn.style.top);
  if (Number.isNaN(x) || anchorBtn.style.display === 'none') return;
  const w = panel.offsetWidth, hgt = panel.offsetHeight, gap = 20;
  const flip = x + gap + w > innerWidth - 12;
  panel.classList.toggle('flip', flip);
  panel.style.left = Math.max(12, flip ? x - gap - w : x + gap) + 'px';
  panel.style.top = Math.min(Math.max(70, y - 30), innerHeight - hgt - 12) + 'px';
  panel.style.setProperty('--notch', Math.min(Math.max(y - parseFloat(panel.style.top), 14), hgt - 14) + 'px');
}

document.getElementById('close').addEventListener('click', () => {
  panel.hidden = true; stopAudio(); current = -1;
  hotspots.forEach((x) => { x.points.forEach((p) => p.btn.classList.remove('active')); x.label?.userData.setActive(false); });
});

// ---------- hover / tap on 3D markers ----------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
function pick(clientX, clientY, objects) {
  pointer.set((clientX / innerWidth) * 2 - 1, -(clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  return raycaster.intersectObjects(objects, true)[0];
}
renderer.domElement.addEventListener('pointermove', (e) => {
  const hit = pick(e.clientX, e.clientY, allMarkers);
  renderer.domElement.style.cursor = hit ? 'pointer' : '';
});
renderer.domElement.addEventListener('click', (e) => {
  if (PICK_MODE) {
    const hit = pick(e.clientX, e.clientY, [model]);
    if (hit) {
      const p = modelSpace.worldToLocal(hit.point.clone());
      const pos = [+p.x.toFixed(2), 1.2, +p.z.toFixed(2)];
      pickedPos = pos;
      readout.querySelector('#pick-pos').textContent = JSON.stringify(pos);
    }
    return;
  }
  if (!renderer.xr.isPresenting) return;
  const hit = pick(e.clientX, e.clientY, allMarkers);
  if (hit) { openPanel(hit.object.userData.hotspot, hit.object.userData.point); playCurrent(); }
});

// Pick mode (?pick): choose a part, click the model, and the marker moves there.
// "Copy JSON" copies the updated annotations.json so you can paste it over the file.
let readout, pickedPos;
if (PICK_MODE) {
  readout = document.createElement('div');
  readout.className = 'pick-readout';
  readout.innerHTML = '<b>Pick mode</b><br>1. Choose a part<br>2. Click the model<br>3. Press Set<br>' +
    '<select id="pick-part"></select> <select id="pick-idx"></select><br>' +
    'Clicked: <span id="pick-pos">none</span><br><button id="pick-set">Set position</button> ' +
    '<button id="pick-copy">Copy JSON</button>';
  document.body.append(readout);
  const sel = readout.querySelector('#pick-part'), idx = readout.querySelector('#pick-idx');
  hotspots.forEach((h, i) => sel.add(new Option(`${i + 1}. ${h.title}`, i)));
  const fillIdx = () => { idx.innerHTML = ''; hotspots[sel.value].points.forEach((_, k) => idx.add(new Option('point ' + (k + 1), k))); };
  sel.onchange = fillIdx; fillIdx();
  readout.querySelector('#pick-set').onclick = () => {
    if (!pickedPos) return;
    const h = hotspots[sel.value];
    h.positions[idx.value] = pickedPos;
    h.points[idx.value].anchor.position.fromArray(pickedPos);
  };
  readout.querySelector('#pick-copy').onclick = () => {
    const out = { ...data, hotspots: hotspots.map(({ points, exampleList, ...rest }) => rest) };
    navigator.clipboard?.writeText(JSON.stringify(out, null, 1));
    readout.querySelector('#pick-pos').textContent = 'JSON copied';
  };
}

// ---------- WebXR (VR headsets, Android AR) ----------
const xrBox = document.getElementById('xr-buttons');
xrBox.append(VRButton.createButton(renderer));
if (navigator.xr && await navigator.xr.isSessionSupported('immersive-ar').catch(() => false)) {
  xrBox.append(ARButton.createButton(renderer, { optionalFeatures: ['local-floor'] }));
}

// In XR, place the controller in front of the user and use controller/tap "select" on markers.
let xrLabel;
function makeTextSprite(text) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = '#f4ecdc'; g.strokeStyle = '#16302f'; g.lineWidth = 3;
  g.beginPath(); g.roundRect(2, 2, 1020, 156, 8); g.fill(); g.stroke();
  g.fillStyle = '#16302f'; g.font = '600 64px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 512, 80);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
  s.scale.set(0.24, 0.0375, 1);
  return s;
}
function showXRLabel(h) {
  if (xrLabel) xrLabel.removeFromParent();
  if (!renderer.xr.isPresenting) return;
  xrLabel = makeTextSprite(h.title);
  xrLabel.position.copy(h.points[0].anchor.getWorldPosition(new THREE.Vector3())).add(new THREE.Vector3(0, 0.05, 0));
  scene.add(xrLabel);
}
renderer.xr.addEventListener('sessionstart', () => {
  hotspots.forEach((h) => h.points.forEach((p) => { p.marker.visible = true; p.stem.visible = true; })); rig.position.set(0, 1.0, -0.6); });
renderer.xr.addEventListener('sessionend', () => { rig.position.set(0, 0, 0); if (xrLabel) xrLabel.removeFromParent(); });

const tmpMatrix = new THREE.Matrix4();
for (let i = 0; i < 2; i++) {
  const ctrl = renderer.xr.getController(i);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]));
  line.scale.z = 2;
  ctrl.add(line);
  ctrl.addEventListener('select', () => {
    tmpMatrix.identity().extractRotation(ctrl.matrixWorld);
    raycaster.ray.origin.setFromMatrixPosition(ctrl.matrixWorld);
    raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tmpMatrix);
    const hit = raycaster.intersectObjects(allMarkers)[0];
    if (hit) { openPanel(hit.object.userData.hotspot); stopAudio(); playCurrent(); }
  });
  scene.add(ctrl);
}

// ---------- render loop: keep HTML labels glued to 3D points ----------
const tq = new THREE.Quaternion();
const v = new THREE.Vector3();
const camDir = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  controls.update();
  placeCallout();
  // Text shows on hover (or when a part is selected). The Labels button can pin them all on.
  for (const h of hotspots) if (h.label) {
    const on = h.points.some((p) => p.btn.classList.contains('hover') || p.btn.classList.contains('active'));
    const target = labelsAlways || on ? LABEL_OPACITY : 0;
    const m = h.label.userData.mat;
    m.opacity = labelsAlways ? target : m.opacity + (target - m.opacity) * 0.25;
    h.label.visible = m.opacity > 0.02;
    if (!_q.has('lean')) h.label.quaternion.copy(h.label.parent.getWorldQuaternion(tq).invert()).multiply(camera.quaternion); // text always faces the viewer, upright
  }
  if (!renderer.xr.isPresenting) {
    camera.getWorldDirection(camDir);
    for (const h of hotspots) for (const p of h.points) {
      p.marker.visible = false; p.stem.visible = false; // 3D pins are only for VR/AR
      const world = p.anchor.getWorldPosition(new THREE.Vector3());
      const dist = camera.position.distanceTo(world);
      const head = world.clone(); head.y += PIN_LIFT * scale; head.z -= PIN_LEAN * scale;
      v.copy(world).project(camera);
      const gx = ((v.x + 1) / 2) * innerWidth, gy = ((1 - v.y) / 2) * innerHeight, visible = v.z < 1;
      v.copy(head).project(camera);
      const hx = ((v.x + 1) / 2) * innerWidth, hy = ((1 - v.y) / 2) * innerHeight;
      p.btn.style.display = visible ? '' : 'none';
      p.btn.style.left = hx + 'px';
      p.btn.style.top = hy + 'px';
      p.line.setAttribute('x1', hx); p.line.setAttribute('y1', hy);
      p.line.setAttribute('x2', gx); p.line.setAttribute('y2', gy);
      p.base.setAttribute('cx', gx); p.base.setAttribute('cy', gy);
      // Dim pins whose control is hidden behind the model
      raycaster.set(camera.position, world.clone().sub(camera.position).normalize());
      const blocker = raycaster.intersectObject(model, true)[0];
      const hidden = !!blocker && blocker.distance < dist - 0.01;
      p.btn.classList.toggle('hidden', hidden);
      const state = (p.btn.classList.contains('active') ? ' active' : '') + (p.btn.classList.contains('hover') ? ' hover' : '') + (hidden ? ' hidden' : '') + (visible ? '' : ' off');
      p.line.setAttribute('class', 'stem' + state); p.base.setAttribute('class', 'base' + state);
    }
  }
  renderer.render(scene, camera);
});
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// Deep link: ?part=crossfader opens that part's callout (no audio); add &transcript to expand it.
const deep = qp.get('part');
const deepIdx = hotspots.findIndex((h) => h.id === deep);
if (deepIdx >= 0) { openPanel(deepIdx); if (qp.has('transcript')) setTranscript(true); }
