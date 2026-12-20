import * as THREE from 'three';
import { Figure, JOINT_INFO, HINGE_AXIS, DEFAULT_PARAMS, SKIN_COLORS, limitRange, FIGURE_HOOKS } from './body.js';
import { solveTwoBone } from './ik.js';
import { BODY_POSES, HAND_POSES } from './poses.js';
import { STR } from './i18n.js';
import { lib, addItem, updateItem, removeItem, findChar } from './library.js';
import { HELP } from './help.js';

const D2R = Math.PI / 180;
const SAVE_KEY = 'pm1-scene';
const LANG_KEY = 'pm1-lang';
const VIEW_KEY = 'pm1-view';
const MAX_FIGS = 5;

// ---------------------------------------------------------------- state
const app = {
  lang: 'ja',
  figs: [],
  sel: 0,
  joint: null,
  modes: {}, // per joint name: 'ik' | 'rot' | 'floor' | 'free'
  fingerMode: false,
  handSide: 'B',
  tab: 'pose',
  view: { fov: 35, light: 35, shadow: true, grid: true, dots: true, bg: 'dark' },
};
try {
  const l = localStorage.getItem(LANG_KEY);
  if (l === 'ja' || l === 'en') app.lang = l;
  const v = JSON.parse(localStorage.getItem(VIEW_KEY) || 'null');
  if (v) Object.assign(app.view, v);
} catch (e) { /* ignore */ }

const t = (k) => STR[app.lang][k] ?? STR.en[k] ?? k;

// ---------------------------------------------------------------- scene
const canvas = document.getElementById('c');
const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(app.view.fov, 1, 0.05, 100);

const hemi = new THREE.HemisphereLight(0xffffff, 0x8b909c, 1.15);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -4; sun.shadow.camera.right = 4;
sun.shadow.camera.top = 4; sun.shadow.camera.bottom = -4;
sun.shadow.camera.near = 0.5; sun.shadow.camera.far = 20;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(sun);
scene.add(sun.target);

const floor = new THREE.Mesh(new THREE.CircleGeometry(12, 48), new THREE.ShadowMaterial({ opacity: 0.28 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);
let grid = null;
function buildGrid() {
  if (grid) { scene.remove(grid); grid.geometry.dispose(); }
  const light = app.view.bg === 'light' || app.view.bg === 'white';
  grid = new THREE.GridHelper(12, 24, light ? 0xa9afba : 0x4a505c, light ? 0xcfd3da : 0x2f343d);
  grid.position.y = 0.001;
  scene.add(grid);
  grid.visible = app.view.grid;
}
const ring = new THREE.Mesh(
  new THREE.RingGeometry(0.30, 0.33, 48),
  new THREE.MeshBasicMaterial({ color: 0xff375f, transparent: true, opacity: 0.8, depthWrite: false })
);
ring.rotation.x = -Math.PI / 2;
ring.position.y = 0.004;
scene.add(ring);

const BGS = { dark: 0x1c1f26, gray: 0x6b7280, light: 0xd9dde3, white: 0xffffff };
function applyView() {
  const v = app.view;
  camera.fov = v.fov;
  camera.updateProjectionMatrix();
  const az = v.light * D2R;
  sun.position.set(Math.sin(az) * 5, 6.5, Math.cos(az) * 5);
  sun.castShadow = v.shadow;
  floor.visible = v.shadow;
  Figure.hideDots = v.dots === false;
  for (const f of app.figs) f.setHandlesVisible(!!f._handlesOn, !!f._fingersOn, f._fingerSide || 'B');
  buildGrid();
  if (v.bg === 'clear') renderer.setClearColor(0x000000, 0);
  else renderer.setClearColor(BGS[v.bg] ?? BGS.dark, 1);
  stage.style.background = v.bg === 'clear' ? '#1c1f26' : '#' + (BGS[v.bg] ?? BGS.dark).toString(16).padStart(6, '0');
  try { localStorage.setItem(VIEW_KEY, JSON.stringify(v)); } catch (e) { /* ignore */ }
  requestRender();
}

// ---------------------------------------------------------------- camera
const cam = { target: new THREE.Vector3(0, 0.9, 0), theta: 0.35, phi: 1.42, dist: 4.4 };
function applyCam() {
  const s = Math.sin(cam.phi);
  camera.position.set(
    cam.target.x + cam.dist * s * Math.sin(cam.theta),
    cam.target.y + cam.dist * Math.cos(cam.phi),
    cam.target.z + cam.dist * s * Math.cos(cam.theta)
  );
  camera.lookAt(cam.target);
  camera.updateMatrixWorld(true);
}
function frameFigures(keepAngles = true) {
  if (!app.figs.length) return;
  const box = new THREE.Box3();
  let maxH = 1;
  for (const f of app.figs) {
    const p = f.group.position;
    box.expandByPoint(new THREE.Vector3(p.x - 0.5, 0, p.z - 0.5));
    box.expandByPoint(new THREE.Vector3(p.x + 0.5, f.d.H, p.z + 0.5));
    maxH = Math.max(maxH, f.d.H);
  }
  const c = box.getCenter(new THREE.Vector3());
  cam.target.set(c.x, maxH * 0.52, c.z);
  const w = box.max.x - box.min.x;
  const vf = camera.fov * D2R;
  const asp = camera.aspect;
  const needH = maxH * 1.35 / (2 * Math.tan(vf / 2));
  const needW = (w * 1.2) / (2 * Math.tan(vf / 2) * asp);
  cam.dist = Math.max(needH, needW, 1.2);
  if (!keepAngles) { cam.theta = 0; cam.phi = 1.45; }
  applyCam();
  requestRender();
}
function setView(name) {
  const m = { front: [0, 1.45], side: [Math.PI / 2, 1.45], back: [Math.PI, 1.45], top: [0.0, 0.12] };
  const [th, ph] = m[name];
  cam.theta = th; cam.phi = ph;
  frameFigures(true);
}

// ---------------------------------------------------------------- render loop
let dirty = true;
function requestRender() { dirty = true; }
function loop() {
  requestAnimationFrame(loop);
  if (!dirty) return;
  dirty = false;
  const f = curFig();
  for (const fig of app.figs) fig.refreshHandleScale(camera, fig === f ? app.joint : null);
  if (f) {
    ring.visible = app.figs.length > 1;
    ring.position.x = f.group.position.x;
    ring.position.z = f.group.position.z;
  }
  renderer.render(scene, camera);
}
function resize() {
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  requestRender();
}
new ResizeObserver(resize).observe(stage);

// ---------------------------------------------------------------- figures
const curFig = () => app.figs[app.sel] || null;
const SLOTS = [0, 0.9, -0.9, 1.8, -1.8];

function addFigure(state, select = true) {
  const f = new Figure(state);
  scene.add(f.group);
  app.figs.push(f);
  f.ground();
  if (select) selectFigure(app.figs.length - 1);
  return f;
}
function clearFigures() {
  for (const f of app.figs) { scene.remove(f.group); f.dispose(); }
  app.figs = [];
}
function freeSlotX() {
  for (const x of SLOTS) if (!app.figs.some((f) => Math.abs(f.group.position.x - x) < 0.5)) return x;
  return 0;
}
function selectFigure(i) {
  app.sel = Math.max(0, Math.min(app.figs.length - 1, i));
  app.joint = null;
  app.fingerMode = false;
  app.figs.forEach((f, k) => f.setHandlesVisible(k === app.sel, false, app.handSide));
  renderAll();
  requestRender();
}

// ---------------------------------------------------------------- history
const history = { stack: [], idx: -1 };
function snapshot() {
  return JSON.stringify({ figs: app.figs.map((f) => f.getState()), sel: app.sel });
}
function commit() {
  const s = snapshot();
  if (history.stack[history.idx] === s) return;
  history.stack = history.stack.slice(0, history.idx + 1);
  history.stack.push(s);
  if (history.stack.length > 80) history.stack.shift();
  history.idx = history.stack.length - 1;
  try { localStorage.setItem(SAVE_KEY, s); } catch (e) { /* ignore */ }
  renderTop();
}
function restore(s) {
  const o = JSON.parse(s);
  clearFigures();
  for (const st of o.figs) addFigure(st, false);
  selectFigure(Math.min(o.sel, app.figs.length - 1));
  requestRender();
}
function undo() { if (history.idx > 0) { history.idx--; restore(history.stack[history.idx]); try { localStorage.setItem(SAVE_KEY, history.stack[history.idx]); } catch (e) { /* */ } } }
function redo() { if (history.idx < history.stack.length - 1) { history.idx++; restore(history.stack[history.idx]); try { localStorage.setItem(SAVE_KEY, history.stack[history.idx]); } catch (e) { /* */ } } }

// ---------------------------------------------------------------- interaction
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function setRay(cx, cy) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
}
function screenOf(v3) {
  const r = canvas.getBoundingClientRect();
  const p = v3.clone().project(camera);
  return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height, z: p.z };
}
function pickHandle(cx, cy) {
  const f = curFig();
  if (!f) return null;
  let best = null;
  let bestScore = Infinity;
  const wp = new THREE.Vector3();
  const r = canvas.getBoundingClientRect();
  for (const h of Object.values(f.handles)) {
    if (!h.visible) continue;
    h.getWorldPosition(wp);
    const sp = screenOf(wp);
    const dist = camera.position.distanceTo(wp);
    const rw = dist * (h.userData.finger ? 0.0075 : 0.0165);
    const rpx = (rw / (2 * dist * Math.tan((camera.fov * D2R) / 2))) * r.height;
    const dd = Math.hypot(sp.x - cx, sp.y - cy);
    const reach = Math.max(rpx * 1.25, h.userData.finger ? 9 : 20);
    if (dd <= reach && dd / reach < bestScore) { best = h; bestScore = dd / reach; }
  }
  return best;
}
function pickFigure(cx, cy) {
  setRay(cx, cy);
  const hits = raycaster.intersectObjects(app.figs.map((f) => f.group), true);
  for (const h of hits) {
    if (h.object.userData.handle) continue;
    const fig = h.object.userData.figure;
    if (fig) return fig;
  }
  return null;
}

let drag = null;
const _wq = new THREE.Quaternion();
const _pq = new THREE.Quaternion();
const _v = new THREE.Vector3();

function defaultMode(name, type) {
  if (type === 'ik') return 'ik';
  if (type === 'root') return 'floor';
  return type; // rotate | hinge
}
function modeOf(name, type) { return app.modes[name] || defaultMode(name, type); }

function startDrag(h, e) {
  const fig = h.userData.figure;
  const name = h.userData.handle;
  const type = h.userData.type;
  selectJoint(name);
  const mode = modeOf(name, type);
  const jointObj = fig.j[name];
  drag = { fig, name, type, mode, last: { x: e.clientX, y: e.clientY }, moved: false };
  if (mode === 'ik') {
    const eff = jointObj.getWorldPosition(new THREE.Vector3());
    const camDir = camera.getWorldDirection(new THREE.Vector3());
    drag.plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir, eff);
    setRay(e.clientX, e.clientY);
    const hit = raycaster.ray.intersectPlane(drag.plane, new THREE.Vector3()) || eff.clone();
    drag.offset = eff.clone().sub(hit);
    const m = /^(wrist|ankle)([LR])$/.exec(name);
    drag.limb = m[1] === 'wrist' ? 'arm' : 'leg';
    drag.S = m[2];
  } else if (mode === 'floor' || mode === 'free') {
    const eff = h.getWorldPosition(new THREE.Vector3());
    const camDir = camera.getWorldDirection(new THREE.Vector3());
    const n = mode === 'floor' ? new THREE.Vector3(0, 1, 0) : camDir;
    drag.plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, eff);
    setRay(e.clientX, e.clientY);
    const hit = raycaster.ray.intersectPlane(drag.plane, new THREE.Vector3()) || eff.clone();
    drag.offset = eff.clone().sub(hit);
    drag.handle = h;
  }
}

function moveDrag(e) {
  const d = drag;
  if (!d) return;
  const fig = d.fig;
  const dx = e.clientX - d.last.x;
  const dy = e.clientY - d.last.y;
  if (Math.abs(dx) + Math.abs(dy) > 0) d.moved = true;
  if (d.mode === 'ik') {
    setRay(e.clientX, e.clientY);
    const hit = raycaster.ray.intersectPlane(d.plane, _v);
    if (hit) solveTwoBone(fig, d.limb, d.S, hit.clone().add(d.offset));
  } else if (d.mode === 'floor' || d.mode === 'free') {
    setRay(e.clientX, e.clientY);
    const hit = raycaster.ray.intersectPlane(d.plane, new THREE.Vector3());
    if (hit) {
      const want = hit.add(d.offset);
      const cur = d.handle.getWorldPosition(new THREE.Vector3());
      fig.group.position.add(want.sub(cur));
      fig.group.updateMatrixWorld(true);
    }
  } else if (d.mode === 'hinge') {
    const j = fig.j[d.name];
    const jp = j.getWorldPosition(new THREE.Vector3());
    const sp = screenOf(jp);
    const v0 = { x: d.last.x - sp.x, y: -(d.last.y - sp.y) };
    const v1 = { x: e.clientX - sp.x, y: -(e.clientY - sp.y) };
    if (Math.hypot(v0.x, v0.y) > 5 && Math.hypot(v1.x, v1.y) > 5) {
      const phi = Math.atan2(v0.x * v1.y - v0.y * v1.x, v0.x * v1.x + v0.y * v1.y);
      const axL = new THREE.Vector3(...HINGE_AXIS[fig.defs[d.name].base]);
      const jq = j.getWorldQuaternion(_wq);
      const axW = axL.clone().applyQuaternion(jq);
      const toCam = camera.position.clone().sub(jp).normalize();
      const dd = axW.dot(toCam);
      const th = (phi * (dd >= 0 ? 1 : -1)) / Math.max(Math.abs(dd), 0.35);
      j.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(axL, th));
      fig.clampJoint(d.name);
      fig.group.updateMatrixWorld(true);
    }
  } else {
    // trackball rotate in camera space
    const j = fig.j[d.name];
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const k = d.name === 'hips' ? 0.012 : 0.011;
    const qd = new THREE.Quaternion().setFromAxisAngle(up, dx * k).multiply(new THREE.Quaternion().setFromAxisAngle(right, dy * k));
    j.getWorldQuaternion(_wq);
    const nw = qd.multiply(_wq);
    j.parent.getWorldQuaternion(_pq);
    j.quaternion.copy(_pq.invert().multiply(nw));
    fig.clampJoint(d.name);
    fig.group.updateMatrixWorld(true);
  }
  d.last = { x: e.clientX, y: e.clientY };
  refreshJointSliders();
  requestRender();
}

function endDrag() {
  if (drag && drag.moved) commit();
  drag = null;
}

const ptrs = new Map();
let gesture = null;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
  if (ptrs.size === 1) {
    const h = e.button === 0 || e.pointerType === 'touch' ? pickHandle(e.clientX, e.clientY) : null;
    if (h) {
      startDrag(h, e);
      gesture = { type: 'drag' };
    } else {
      gesture = {
        type: 'orbit', moved: false,
        pan: e.button === 2 || e.button === 1 || e.shiftKey,
        tap: pickFigure(e.clientX, e.clientY),
      };
    }
  } else if (ptrs.size === 2) {
    endDrag();
    const [a, b] = [...ptrs.values()];
    gesture = { type: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }
});
canvas.addEventListener('pointermove', (e) => {
  const p = ptrs.get(e.pointerId);
  if (!p || !gesture) return;
  const dx = e.clientX - p.x;
  const dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (gesture.type === 'drag') {
    moveDrag(e);
  } else if (gesture.type === 'orbit') {
    if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 5) gesture.moved = true;
    if (!gesture.moved) return;
    if (gesture.pan) panCam(dx, dy);
    else {
      cam.theta -= dx * 0.008;
      cam.phi = Math.max(0.05, Math.min(Math.PI - 0.05, cam.phi - dy * 0.006));
    }
    applyCam();
    requestRender();
  } else if (gesture.type === 'pinch' && ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()];
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    if (gesture.dist > 0) cam.dist = Math.max(0.35, Math.min(14, cam.dist * (gesture.dist / dist)));
    panCam(mx - gesture.mx, my - gesture.my);
    gesture.dist = dist; gesture.mx = mx; gesture.my = my;
    applyCam();
    requestRender();
  }
});
function panCam(dx, dy) {
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const k = (cam.dist * 2 * Math.tan((camera.fov * D2R) / 2)) / canvas.clientHeight;
  cam.target.addScaledVector(right, -dx * k).addScaledVector(up, dy * k);
}
function pointerEnd(e) {
  const p = ptrs.get(e.pointerId);
  if (!p) return;
  ptrs.delete(e.pointerId);
  if (gesture && gesture.type === 'drag') endDrag();
  else if (gesture && gesture.type === 'orbit' && !gesture.moved && ptrs.size === 0) {
    if (gesture.tap) {
      const i = app.figs.indexOf(gesture.tap);
      if (i >= 0 && i !== app.sel) selectFigure(i);
      else if (app.joint) { app.joint = null; renderJointBox(); requestRender(); }
    } else if (app.joint) { app.joint = null; renderJointBox(); requestRender(); }
  }
  if (ptrs.size === 0) gesture = null;
  else if (gesture && gesture.type === 'pinch' && ptrs.size === 1) gesture = { type: 'none' };
}
canvas.addEventListener('pointerup', pointerEnd);
canvas.addEventListener('pointercancel', pointerEnd);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  cam.dist = Math.max(0.35, Math.min(14, cam.dist * Math.exp(e.deltaY * 0.0012)));
  applyCam();
  requestRender();
}, { passive: false });
window.addEventListener('keydown', (e) => {
  if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'range') return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
});

// ---------------------------------------------------------------- joints
function selectJoint(name) {
  app.joint = name;
  renderJointBox();
  requestRender();
}
function jointLabel(name) {
  const def = curFig().defs[name];
  const ja = {
    hips: '腰', spine: '背骨', chest: '胸', neck: '首', head: '頭', clav: '鎖骨', shoulder: '肩', elbow: 'ひじ',
    wrist: '手首', hip: '股関節', knee: 'ひざ', ankle: '足首', toe: 'つま先',
    f1: '指（付け根）', f2: '指（中）', f3: '指（先）', t1: '親指（付け根）', t2: '親指（中）', t3: '親指（先）',
  };
  const en = {
    hips: 'Pelvis', spine: 'Spine', chest: 'Chest', neck: 'Neck', head: 'Head', clav: 'Collarbone', shoulder: 'Shoulder', elbow: 'Elbow',
    wrist: 'Wrist', hip: 'Hip', knee: 'Knee', ankle: 'Ankle', toe: 'Toes',
    f1: 'Finger base', f2: 'Finger middle', f3: 'Finger tip', t1: 'Thumb base', t2: 'Thumb middle', t3: 'Thumb tip',
  };
  const side = def.side > 0 ? (app.lang === 'ja' ? '左' : 'Left ') : def.side < 0 ? (app.lang === 'ja' ? '右' : 'Right ') : '';
  const fingerNames = { thumb: '親指', index: '人差し指', middle: '中指', ring: '薬指', pinky: '小指' };
  const fingerEn = { thumb: 'Thumb', index: 'Index', middle: 'Middle', ring: 'Ring', pinky: 'Pinky' };
  const m = /^(thumb|index|middle|ring|pinky)[LR](\d)$/.exec(name);
  if (m) {
    const part = ['', app.lang === 'ja' ? '付け根' : 'base', app.lang === 'ja' ? '中' : 'middle', app.lang === 'ja' ? '先' : 'tip'][+m[2]];
    return `${side}${app.lang === 'ja' ? fingerNames[m[1]] : fingerEn[m[1]]} ${part}`;
  }
  return side + (app.lang === 'ja' ? ja : en)[def.base];
}

// ---------------------------------------------------------------- UI helpers
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat(3)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
function slider({ label, min, max, step, value, onInput, onChange, fmt }) {
  const out = h('span', { class: 'val' }, fmt ? fmt(value) : String(value));
  const input = h('input', { type: 'range', min, max, step, value });
  input.addEventListener('input', () => {
    const v = parseFloat(input.value);
    out.textContent = fmt ? fmt(v) : String(v);
    onInput(v);
  });
  input.addEventListener('change', () => onChange && onChange(parseFloat(input.value)));
  const row = h('label', { class: 'slider' }, h('span', { class: 'lbl' }, label), input, out);
  row.input = input; row.out = out;
  return row;
}
const chip = (label, onclick, active = false, extra = '') => h('button', { class: 'chip' + (active ? ' on' : '') + extra, onclick, type: 'button' }, label);

let rafPending = null;
function schedule(fn) {
  if (rafPending) { rafPending.fn = fn; return; }
  rafPending = { fn };
  requestAnimationFrame(() => { const f = rafPending.fn; rafPending = null; f(); });
}

// ---------------------------------------------------------------- top bar
const topEl = document.getElementById('top');
function renderTop() {
  topEl.replaceChildren(
    h('div', { class: 'brand' }, t('title')),
    h('div', { class: 'figs' },
      app.figs.map((f, i) => h('button', {
        class: 'fig' + (i === app.sel ? ' on' : ''), type: 'button',
        style: `--c:#${f.color.toString(16).padStart(6, '0')}`,
        onclick: () => selectFigure(i),
      }, String(i + 1))),
      h('button', { class: 'fig add', type: 'button', title: t('add_fig'), onclick: onAdd }, '+'),
      h('button', { class: 'fig add', type: 'button', title: t('dup_fig'), onclick: onDup, disabled: app.figs.length >= 5 }, '\u29C9'),
      h('button', { class: 'fig add', type: 'button', title: t('del_fig'), onclick: onDel, disabled: app.figs.length <= 1 }, '\u2212'),
    ),
    h('div', { class: 'tools' },
      h('button', { class: 'tb', type: 'button', title: t('undo'), disabled: history.idx <= 0, onclick: undo }, '↶'),
      h('button', { class: 'tb', type: 'button', title: t('redo'), disabled: history.idx >= history.stack.length - 1, onclick: redo }, '↷'),
      h('button', { class: 'tb', type: 'button', title: t('help'), onclick: openHelp }, '?'),
      h('button', { class: 'tb lang', type: 'button', onclick: toggleLang }, t('lang')),
    ),
  );
}
function toggleLang() {
  app.lang = app.lang === 'ja' ? 'en' : 'ja';
  try { localStorage.setItem(LANG_KEY, app.lang); } catch (e) { /* ignore */ }
  document.documentElement.lang = app.lang;
  document.title = t('title');
  renderAll();
}
function onAdd() {
  if (app.figs.length >= MAX_FIGS) { toast(t('max_figs')); return; }
  const f = addFigure({ color: SKIN_COLORS[app.figs.length % SKIN_COLORS.length], pos: [freeSlotX(), 0, 0] });
  f.applyPoseDef(BODY_POSES[0].joints);
  f.setHand('L', HAND_POSES[1]); f.setHand('R', HAND_POSES[1]);
  f.ground();
  frameFigures();
  commit();
}
function onDup() {
  if (app.figs.length >= MAX_FIGS) { toast(t('max_figs')); return; }
  const src = curFig().getState();
  src.id = undefined;
  src.pos = [freeSlotX(), src.pos[1], 0];
  src.color = SKIN_COLORS[app.figs.length % SKIN_COLORS.length];
  addFigure(src);
  frameFigures();
  commit();
}
function onDel() {
  if (app.figs.length <= 1) return;
  const f = curFig();
  scene.remove(f.group);
  f.dispose();
  app.figs.splice(app.sel, 1);
  selectFigure(Math.max(0, app.sel - 1));
  frameFigures();
  commit();
}
let toastEl = null;
function toast(msg) {
  if (!toastEl) { toastEl = h('div', { id: 'toast' }); document.body.append(toastEl); }
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastEl._t);
  toastEl._t = setTimeout(() => toastEl.classList.remove('show'), 1800);
}


// ---------------------------------------------------------------- dialogs
function modal(build) {
  return new Promise((resolve) => {
    const back = h('div', { class: 'modal-back' });
    const close = (v) => { back.remove(); resolve(v); };
    back.addEventListener('pointerdown', (e) => { if (e.target === back) close(null); });
    back.append(h('div', { class: 'modal' }, build(close)));
    document.body.append(back);
    const inp = back.querySelector('input');
    if (inp) setTimeout(() => { inp.focus(); inp.select(); }, 30);
  });
}
function askText(title, initial = '') {
  return modal((close) => {
    const inp = h('input', { type: 'text', class: 'modal-input', value: initial, maxlength: '40', enterkeyhint: 'done' });
    const ok = () => { const v = inp.value.trim(); close(v || null); };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); if (e.key === 'Escape') close(null); });
    return [h('div', { class: 'modal-title' }, title), inp,
      h('div', { class: 'modal-btns' }, chip(t('cancel'), () => close(null)), chip(t('ok'), ok, false, ' primary'))];
  });
}
function askConfirm(msg, yes) {
  return modal((close) => [h('div', { class: 'modal-title' }, msg),
    h('div', { class: 'modal-btns' }, chip(t('cancel'), () => close(false)), chip(yes, () => close(true), true))]);
}
const fmtT = (k, n) => t(k).replace('{n}', n);
const nextName = (base, list) => { let i = list.length + 1; while (list.some((x) => x.name === base + ' ' + i)) i++; return base + ' ' + i; };

// ---------------------------------------------------------------- my characters / my poses
app.manageChars = false;
app.managePoses = false;
function charState(f) {
  return { params: { ...f.params }, hair: { ...f.hair }, color: f.color };
}
function applyChar(c) {
  const f = curFig();
  f.setParams({ ...DEFAULT_PARAMS, ...c.params });
  f.setHair(c.hair?.style ?? null, c.hair?.color ?? null);
  if (c.color != null) f.setColor(c.color);
  f.charId = c.id;
  f.ground();
  renderAll();
  commit();
  requestRender();
  toast(fmtT('char_applied', c.name));
}
async function saveChar() {
  const f = curFig();
  const name = await askText(t('name_char'), nextName(t('default_char'), lib.chars));
  if (!name) return;
  const c = addItem('char', { name, ...charState(f) });
  if (!c) { toast(t('save_failed')); return; }
  f.charId = c.id;
  commit();
  renderPanel();
  toast(t('saved'));
}
function itemRow(kind, it, onApply, active) {
  const f = curFig();
  return h('div', { class: 'lib-row' + (active ? ' on' : '') },
    h('button', { class: 'lib-name', type: 'button', onclick: onApply }, it.name),
    h('button', { class: 'lib-act', type: 'button', title: t('rename'), onclick: async () => {
      const n = await askText(t('rename'), it.name);
      if (n) { updateItem(kind, it.id, { name: n }); renderPanel(); }
    } }, t('rename')),
    h('button', { class: 'lib-act', type: 'button', onclick: async () => {
      if (!(await askConfirm(fmtT('confirm_over', it.name), t('overwrite')))) return;
      updateItem(kind, it.id, kind === 'char' ? charState(f) : { joints: f.getJoints() });
      if (kind === 'char') { f.charId = it.id; commit(); }
      renderPanel();
      toast(t('saved'));
    } }, t('overwrite')),
    h('button', { class: 'lib-act del', type: 'button', onclick: async () => {
      if (!(await askConfirm(fmtT('confirm_del', it.name), t('delete')))) return;
      removeItem(kind, it.id);
      for (const g of app.figs) if (kind === 'char' && g.charId === it.id) g.charId = null;
      renderPanel();
    } }, t('delete')));
}
function sectionChars(f) {
  const head = h('div', { class: 'lib-head' }, h('h4', {}, t('my_chars')),
    lib.chars.length ? h('button', { class: 'lib-manage', type: 'button', onclick: () => { app.manageChars = !app.manageChars; renderPanel(); } },
      app.manageChars ? t('manage_done') : t('manage')) : null);
  let body;
  if (!lib.chars.length) body = h('div', { class: 'hint' }, t('no_chars'));
  else if (app.manageChars) body = h('div', { class: 'lib-list' }, lib.chars.map((c) => itemRow('char', c, () => applyChar(c), f.charId === c.id)));
  else body = h('div', { class: 'chips' }, lib.chars.map((c) => chip(c.name, () => applyChar(c), f.charId === c.id)));
  return h('div', { class: 'section' }, head, body, chip('＋ ' + t('save_char'), saveChar, false, ' wide'));
}

function applySavedPose(p) {
  const f = curFig();
  f.setJoints(p.joints);
  f.ground();
  app.joint = null;
  renderJointBox();
  commit();
  requestRender();
}
async function savePose() {
  const f = curFig();
  const name = await askText(t('name_pose'), nextName(t('default_pose'), lib.poses));
  if (!name) return;
  if (!addItem('pose', { name, charId: f.charId || null, joints: f.getJoints() })) { toast(t('save_failed')); return; }
  renderPanel();
  toast(t('saved'));
}
function sectionPoses(f) {
  const ch = f.charId ? findChar(f.charId) : null;
  const mine = ch ? lib.poses.filter((p) => p.charId === ch.id) : [];
  const others = lib.poses.filter((p) => !ch || p.charId !== ch.id);
  const head = h('div', { class: 'lib-head' }, h('h4', {}, t('my_poses')),
    lib.poses.length ? h('button', { class: 'lib-manage', type: 'button', onclick: () => { app.managePoses = !app.managePoses; renderPanel(); } },
      app.managePoses ? t('manage_done') : t('manage')) : null);
  const group = (title, list) => {
    if (!list.length) return null;
    const items = app.managePoses
      ? h('div', { class: 'lib-list' }, list.map((p) => itemRow('pose', p, () => applySavedPose(p), false)))
      : h('div', { class: 'chips' }, list.map((p) => chip(p.name, () => applySavedPose(p))));
    return [title ? h('div', { class: 'lib-sub' }, title) : null, items];
  };
  let body;
  if (!lib.poses.length) body = h('div', { class: 'hint' }, t('no_poses'));
  else if (ch) body = [group(fmtT('char_poses', ch.name), mine), group(mine.length ? t('other_poses') : null, others)];
  else body = group(null, lib.poses);
  return h('div', { class: 'section' }, head, body, chip('＋ ' + t('save_pose'), savePose, false, ' wide'));
}


// ---------------------------------------------------------------- how-to guide
const HELP_KEY = 'pm1-help';
function openHelp() {
  const H = HELP[app.lang] || HELP.en;
  const hex = (c) => '#' + c.toString(16).padStart(6, '0');
  const back = h('div', { class: 'modal-back' });
  const close = () => back.remove();
  back.addEventListener('pointerdown', (e) => { if (e.target === back) close(); });
  back.append(h('div', { class: 'modal help' },
    h('div', { class: 'help-head' }, h('div', { class: 'modal-title' }, H.title), chip(H.close, close, false, ' primary')),
    h('div', { class: 'help-body' }, H.sections.map((sec) => h('div', { class: 'help-sec' },
      h('h4', {}, sec.h),
      h('ul', {}, sec.items.map((it) => Array.isArray(it)
        ? h('li', { class: 'dot' }, h('span', { class: 'help-dot', style: `background:${hex(it[0])}` }), it[1])
        : h('li', {}, it))))))));
  document.body.append(back);
  try { localStorage.setItem(HELP_KEY, '1'); } catch (e) { /* */ }
}

// ---------------------------------------------------------------- panel
const tabsEl = document.getElementById('tabs');
const bodyEl = document.getElementById('panelBody');
function renderTabs() {
  tabsEl.replaceChildren(...['pose', 'body', 'hair', 'view'].map((k) =>
    h('button', { class: 'tab' + (app.tab === k ? ' on' : ''), type: 'button', onclick: () => { app.tab = k; renderPanel(); renderTabs(); } }, t('tab_' + k))));
}
function renderAll() {
  renderTop();
  renderTabs();
  renderPanel();
}
function renderPanel() {
  const f = curFig();
  if (!f) return;
  bodyEl.replaceChildren(...({ pose: panePose, body: paneBody, hair: paneHair, view: paneView }[app.tab])(f));
  bodyEl.scrollTop = 0;
}

let jointBox = null;
function panePose(f) {
  jointBox = h('div', { class: 'section' });
  const presetBtns = BODY_POSES.map((p) => chip(p[app.lang], () => applyPreset(p)));
  const handBtns = HAND_POSES.map((p) => chip(p[app.lang], () => applyHand(p)));
  const sideSeg = h('div', { class: 'seg' },
    [['L', 'hand_left'], ['R', 'hand_right'], ['B', 'hand_both']].map(([k, key]) =>
      chip(t(key), () => { app.handSide = k; if (app.fingerMode) f.setHandlesVisible(true, true, k); renderPanel(); requestRender(); }, app.handSide === k)));
  const turn = slider({
    label: t('turn'), min: -180, max: 180, step: 1, value: Math.round(f.group.rotation.y / D2R),
    fmt: (v) => v + '°',
    onInput: (v) => { f.group.rotation.y = v * D2R; f.group.updateMatrixWorld(true); requestRender(); },
    onChange: commit,
  });
  renderJointBox();
  return [
    h('div', { class: 'row actions' },
      chip(t('mirror'), () => { f.mirror(); refreshJointSliders(); commit(); requestRender(); }),
      chip(t('reset_pose'), () => { f.resetPose(); f.applyPoseDef(BODY_POSES[0].joints); f.setHand('L', HAND_POSES[1]); f.setHand('R', HAND_POSES[1]); f.ground(); renderJointBox(); commit(); requestRender(); }),
      chip(t('ground'), () => { f.ground(); commit(); requestRender(); }),
    ),
    turn,
    jointBox,
    sectionPoses(f),
    h('div', { class: 'section' }, h('h4', {}, t('presets')), h('div', { class: 'chips' }, presetBtns)),
    h('div', { class: 'section' }, h('h4', {}, t('hands')), sideSeg, h('div', { class: 'chips' }, handBtns),
      chip(app.fingerMode ? t('fingers_done') : t('fingers_edit'), toggleFingerMode, app.fingerMode, ' wide')),
  ];
}

let savedCam = null;
function toggleFingerMode() {
  const f = curFig();
  app.fingerMode = !app.fingerMode;
  const side = app.handSide === 'B' ? 'L' : app.handSide;
  if (app.fingerMode) {
    savedCam = { target: cam.target.clone(), dist: cam.dist, theta: cam.theta, phi: cam.phi };
    app.handSide = app.handSide === 'B' ? 'L' : app.handSide;
    f.setHandlesVisible(true, true, app.handSide);
    f.group.updateMatrixWorld(true);
    const wp = f.j['wrist' + side].getWorldPosition(new THREE.Vector3());
    cam.target.copy(wp).add(new THREE.Vector3(0, -0.05, 0));
    cam.dist = 0.55;
  } else {
    f.setHandlesVisible(true, false, app.handSide);
    if (savedCam) { cam.target.copy(savedCam.target); cam.dist = savedCam.dist; }
  }
  app.joint = null;
  applyCam();
  renderPanel();
  requestRender();
}

function applyPreset(p) {
  const f = curFig();
  f.applyPoseDef(p.joints);
  const find = (id) => HAND_POSES.find((x) => x.id === id) || HAND_POSES[1];
  f.setHand('L', find(p.handL || p.hands || 'relaxed'));
  f.setHand('R', find(p.handR || p.hands || 'relaxed'));
  f.ground();
  app.joint = null;
  renderJointBox();
  commit();
  requestRender();
}
function applyHand(p) {
  const f = curFig();
  const sides = app.handSide === 'B' ? ['L', 'R'] : [app.handSide];
  for (const S of sides) f.setHand(S, p);
  refreshJointSliders();
  commit();
  requestRender();
}

let jointSliders = [];
function renderJointBox() {
  if (!jointBox) return;
  const f = curFig();
  jointSliders = [];
  jointBox.replaceChildren();
  jointBox.append(h('h4', {}, t('joint') + (app.joint ? ': ' + jointLabel(app.joint) : '')));
  if (!app.joint || !f.defs[app.joint]) {
    jointBox.append(h('p', { class: 'hint' }, t('no_joint')));
    return;
  }
  const name = app.joint;
  const def = f.defs[name];
  const info = JOINT_INFO[def.base];
  const type = f.handles[name].userData.type;
  // mode toggles
  if (type === 'ik') {
    const m = modeOf(name, type);
    jointBox.append(h('div', { class: 'seg' },
      chip(t('mode_ik'), () => { app.modes[name] = 'ik'; renderJointBox(); }, m === 'ik'),
      chip(t('mode_rot'), () => { app.modes[name] = 'rotate'; renderJointBox(); }, m === 'rotate')));
  } else if (type === 'root') {
    const m = modeOf(name, type);
    jointBox.append(h('div', { class: 'seg' },
      chip(t('mode_floor'), () => { app.modes[name] = 'floor'; renderJointBox(); }, m === 'floor'),
      chip(t('mode_free'), () => { app.modes[name] = 'free'; renderJointBox(); }, m === 'free'),
      chip(t('mode_rot'), () => { app.modes[name] = 'rotate'; renderJointBox(); }, m === 'rotate')));
  }
  const s = def.side || 1;
  for (const [k, [lab, sign, sided]] of Object.entries(info.ax)) {
    const mult = sign * (sided ? s : 1);
    const r = limitRange(def.base, k, 1);
    const lo = sign > 0 ? r[0] : -r[1];
    const hi = sign > 0 ? r[1] : -r[0];
    const cur = () => Math.round(f.getEuler(name)[k] * mult);
    const row = slider({
      label: t('ax_' + lab), min: lo, max: hi, step: 1, value: Math.max(lo, Math.min(hi, cur())), fmt: (v) => v + '°',
      onInput: (v) => {
        const e = f.getEuler(name);
        e[k] = v * mult;
        f.setEuler(name, e.x, e.y, e.z);
        f.clampJoint(name);
        f.group.updateMatrixWorld(true);
        requestRender();
      },
      onChange: commit,
    });
    jointSliders.push({ row, cur, lo, hi });
    jointBox.append(row);
  }
  jointBox.append(chip(t('reset_joint'), () => { f.j[name].quaternion.identity(); f.group.updateMatrixWorld(true); renderJointBox(); commit(); requestRender(); }, false, ' wide'));
}
function refreshJointSliders() {
  for (const s of jointSliders) {
    const v = Math.max(s.lo, Math.min(s.hi, s.cur()));
    s.row.input.value = v;
    s.row.out.textContent = v + '°';
  }
}

// ---- body tab
const BODY_GROUPS = [
  ['g_basic', [['height', 0.6, 1.4, 0.01], ['head', 0.6, 2.4, 0.01], ['neck', 0.5, 1.8, 0.01], ['shoulders', 0.6, 1.5, 0.01]]],
  ['g_torso', [['chest', 0.7, 1.5, 0.01], ['bust', 0, 2, 0.01], ['waist', 0.6, 1.6, 0.01], ['belly', 0, 1.5, 0.01], ['hips', 0.7, 1.5, 0.01], ['glutes', 0.6, 1.8, 0.01], ['torso', 0.7, 1.4, 0.01]]],
  ['g_limbs', [['armLen', 0.7, 1.4, 0.01], ['legLen', 0.6, 1.5, 0.01], ['armVol', 0.6, 1.8, 0.01], ['thigh', 0.6, 1.8, 0.01], ['calf', 0.6, 1.8, 0.01], ['hand', 0.6, 1.8, 0.01], ['foot', 0.6, 1.6, 0.01]]],
  ['g_muscle', [['muscleChest', 0, 1.5, 0.01], ['muscleBack', 0, 1.5, 0.01], ['muscleArms', 0, 1.5, 0.01], ['muscleLegs', 0, 1.5, 0.01], ['fat', 0, 1.5, 0.01]]],
];
function paneBody(f) {
  const out = [sectionChars(f)];
  const setSex = (v) => { f.setParams({ sex: v }); renderPanel(); commit(); requestRender(); };
  out.push(h('div', { class: 'section' },
    h('div', { class: 'seg' },
      chip(t('male'), () => setSex(0), f.params.sex === 0),
      chip(t('neutral'), () => setSex(0.5), f.params.sex === 0.5),
      chip(t('female'), () => setSex(1), f.params.sex === 1)),
    slider({
      label: t('sex'), min: 0, max: 1, step: 0.01, value: f.params.sex, fmt: (v) => Math.round(v * 100) + '%',
      onInput: (v) => schedule(() => { f.setParams({ sex: v }, { draft: true }); requestRender(); }), onChange: () => { renderPanel(); commit(); },
    }),
    slider({
      label: t('age'), min: 2, max: 90, step: 1, value: f.params.age, fmt: (v) => v + ' ' + t('years'),
      onInput: (v) => schedule(() => { f.setParams({ age: v }, { draft: true }); heightOut(); requestRender(); }), onChange: commit,
    }),
  ));
  let heightRow = null;
  const heightOut = () => { if (heightRow) heightRow.out.textContent = Math.round(f.d.H * 100) + ' cm'; };
  for (const [gk, items] of BODY_GROUPS) {
    const sec = h('div', { class: 'section' }, h('h4', {}, t(gk)));
    for (const [k, min, max, step] of items) {
      const row = slider({
        label: t(k), min, max, step, value: f.params[k],
        fmt: k === 'height' ? () => Math.round(f.d.H * 100) + ' cm' : (v) => Math.round(v * 100) + '%',
        onInput: (v) => schedule(() => { f.setParams({ [k]: v }, { draft: true }); heightOut(); requestRender(); }),
        onChange: commit,
      });
      if (k === 'height') heightRow = row;
      sec.append(row);
    }
    out.push(sec);
  }
  out.push(chip(t('reset_body'), () => { f.setParams({ ...DEFAULT_PARAMS }); renderPanel(); commit(); requestRender(); }, false, ' wide'));
  return out;
}

// ---- hair tab
const HAIR_STYLES = ['none', 'short', 'bob', 'long', 'ponytail', 'twintails', 'bun', 'spiky', 'curly'];
const HAIR_COLORS = [0x1b1b1f, 0x3a2a20, 0x6b4a2f, 0xc9a35e, 0xa8472f, 0xb9bcc4, 0xf2f2f2, 0xe58bb0, 0x4c7fd0, 0x5aa86b];
function swatches(colors, current, onPick) {
  return h('div', { class: 'swatches' }, colors.map((c) => h('button', {
    class: 'sw' + (c === current ? ' on' : ''), type: 'button', style: `background:#${c.toString(16).padStart(6, '0')}`,
    onclick: () => onPick(c),
  })));
}
function paneHair(f) {
  const colorInput = h('input', { type: 'color', value: '#' + f.hair.color.toString(16).padStart(6, '0') });
  colorInput.addEventListener('input', () => { f.setHair(null, parseInt(colorInput.value.slice(1), 16)); requestRender(); });
  colorInput.addEventListener('change', commit);
  const modelInput = h('input', { type: 'color', value: '#' + f.color.toString(16).padStart(6, '0') });
  modelInput.addEventListener('input', () => { f.setColor(parseInt(modelInput.value.slice(1), 16)); requestRender(); });
  modelInput.addEventListener('change', () => { renderTop(); commit(); });
  return [
    h('div', { class: 'section' }, h('h4', {}, t('hair_style')),
      h('div', { class: 'chips' }, HAIR_STYLES.map((s) => chip(t('h_' + s), () => { f.setHair(s); renderPanel(); commit(); requestRender(); }, f.hair.style === s)))),
    h('div', { class: 'section' }, h('h4', {}, t('hair_color')),
      swatches(HAIR_COLORS, f.hair.color, (c) => { f.setHair(null, c); renderPanel(); commit(); requestRender(); }), colorInput),
    h('div', { class: 'section' }, h('h4', {}, t('model_color')),
      swatches(SKIN_COLORS, f.color, (c) => { f.setColor(c); renderPanel(); renderTop(); commit(); requestRender(); }), modelInput),
    h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: f.marker, onchange: (e) => { f.setMarker(e.target.checked); commit(); requestRender(); } }),
      t('marker')),
  ];
}

// ---- view tab
function paneView() {
  const v = app.view;
  return [
    h('div', { class: 'section' },
      h('div', { class: 'seg' }, ['front', 'side', 'back', 'top'].map((k) => chip(t(k), () => setView(k)))),
      slider({ label: t('fov'), min: 15, max: 80, step: 1, value: v.fov, fmt: (x) => x + '°', onInput: (x) => { v.fov = x; applyView(); frameFigures(); } }),
      slider({ label: t('light'), min: -180, max: 180, step: 1, value: v.light, fmt: (x) => x + '°', onInput: (x) => { v.light = x; applyView(); } }),
    ),
    h('div', { class: 'section' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: v.shadow, onchange: (e) => { v.shadow = e.target.checked; applyView(); } }), t('shadow')),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: v.grid, onchange: (e) => { v.grid = e.target.checked; applyView(); } }), t('grid')),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: v.dots !== false, onchange: (e) => { v.dots = e.target.checked; applyView(); requestRender(); } }), t('dots')),
      h('h4', {}, t('background')),
      h('div', { class: 'chips' }, ['dark', 'gray', 'light', 'white', 'clear'].map((k) => chip(t('bg_' + k), () => { v.bg = k; applyView(); renderPanel(); }, v.bg === k))),
    ),
    h('div', { class: 'section' }, chip(t('export'), exportImage, false, ' wide primary')),
    h('div', { class: 'section' }, chip(t('help'), openHelp, false, ' wide')),
  ];
}

async function exportImage() {
  const hid = [];
  const hide = (o) => { hid.push([o, o.visible]); o.visible = false; };
  hide(grid); hide(ring);
  for (const f of app.figs) for (const hd of Object.values(f.handles)) hide(hd);
  renderer.render(scene, camera);
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  for (const [o, vis] of hid) o.visible = vis;
  requestRender();
  if (!blob) return;
  const file = new File([blob], 'pose.png', { type: 'image/png' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file] });
      return;
    }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = h('a', { href: URL.createObjectURL(blob), download: 'pose.png' });
  document.body.append(a);
  a.click();
  a.remove();
}

// ---------------------------------------------------------------- init
function init() {
  document.documentElement.lang = app.lang;
  document.title = t('title');
  applyView();
  let loaded = false;
  try {
    const s = localStorage.getItem(SAVE_KEY);
    if (s) {
      const o = JSON.parse(s);
      if (o.figs && o.figs.length) {
        for (const st of o.figs) addFigure(st, false);
        selectFigure(Math.min(o.sel || 0, app.figs.length - 1));
        loaded = true;
      }
    }
  } catch (e) { clearFigures(); }
  if (!loaded) {
    const f = addFigure({ pos: [0, 0, 0] });
    f.applyPoseDef(BODY_POSES[0].joints);
    f.setHand('L', HAND_POSES[1]); f.setHand('R', HAND_POSES[1]);
    f.ground();
  }
  resize();
  frameFigures(true);
  applyCam();
  history.stack = [snapshot()];
  history.idx = 0;
  renderAll();
  loop();
  try { if (!localStorage.getItem(HELP_KEY)) setTimeout(openHelp, 600); } catch (e) { /* */ }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
FIGURE_HOOKS.rebuilt = () => requestRender();
window.__pm = { app, cam, applyCam, frameFigures, requestRender, applyPreset, BODY_POSES, HAND_POSES, THREE, camera, renderer, scene, solveTwoBone, setView, selectJoint };
init();
