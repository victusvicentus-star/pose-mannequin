import * as THREE from 'three';
import { lerp, clamp, sstep, smoothCurve, limbGeometry, ellipsoid, headGeometry, loftGeometry, sculptUnion, surfaceNets } from './geometry.js';

const D2R = Math.PI / 180;
export const EULER_ORDER = 'XZY';

// set by the app: called after a delayed full-quality rebuild so the view can redraw
export const FIGURE_HOOKS = { rebuilt: null };

export const DEFAULT_PARAMS = {
  sex: 0.5, age: 28,
  height: 1, head: 1, neck: 1, shoulders: 1, chest: 1, bust: 1, waist: 1, belly: 0,
  hips: 1, glutes: 1, torso: 1, armLen: 1, legLen: 1, armVol: 1, thigh: 1, calf: 1,
  hand: 1, foot: 1, muscleChest: 0, muscleBack: 0, muscleArms: 0, muscleLegs: 0, fat: 0,
};

export const SKIN_COLORS = [0xe6dccf, 0xc9d6e4, 0xe8c8d0, 0xc9e2d0, 0xe9dcb4];

// ---------- age / proportion model ----------
const AGE_KEYS = [2, 5, 8, 12, 16, 20, 30, 60, 90];
const interp = (vals, age) => {
  if (age <= AGE_KEYS[0]) return vals[0];
  for (let i = 0; i < AGE_KEYS.length - 1; i++) {
    if (age <= AGE_KEYS[i + 1]) {
      const t = (age - AGE_KEYS[i]) / (AGE_KEYS[i + 1] - AGE_KEYS[i]);
      return lerp(vals[i], vals[i + 1], t);
    }
  }
  return vals[vals.length - 1];
};
const H_M = [0.87, 1.10, 1.28, 1.50, 1.72, 1.77, 1.77, 1.74, 1.70];
const H_F = [0.86, 1.09, 1.28, 1.52, 1.62, 1.64, 1.64, 1.60, 1.55];
const HEAD_ABS = [0.175, 0.19, 0.20, 0.205, 0.212, 0.22, 0.22, 0.22, 0.22];
const LEG_K = [0.78, 0.86, 0.91, 0.95, 0.99, 1, 1, 1, 0.98];
const TORSO_K = [1.12, 1.08, 1.05, 1.02, 1, 1, 1, 1, 0.98];
const ARM_K = [0.82, 0.88, 0.92, 0.96, 0.99, 1, 1, 1, 0.98];
const THIN_K = [1.0, 0.9, 0.84, 0.87, 0.96, 1, 1, 1, 0.98];

export function computeDims(p) {
  const age = p.age;
  const dimo = sstep(9, 17, age);
  const sx = lerp(0.5, p.sex, dimo);
  const Hbase = lerp(interp(H_M, age), interp(H_F, age), p.sex);
  const H = Hbase * p.height;
  const lk = interp(LEG_K, age) * p.legLen;
  const tk = interp(TORSO_K, age) * p.torso;
  const hk = (interp(HEAD_ABS, age) / 0.22) * p.head;
  const ak = interp(ARM_K, age) * p.armLen;
  const hs = interp(ARM_K, age) * p.hand;
  const raw = {
    footH: 0.07, shin: 0.42 * lk, thigh: 0.42 * lk, hipDrop: 0.04,
    spine: 0.19 * tk, chest: 0.29 * tk, neck: 0.07 * p.neck, headUp: 0.19 * hk,
  };
  const rawH = raw.footH + raw.shin + raw.thigh + raw.hipDrop + raw.spine + raw.chest + raw.neck + raw.headUp;
  // the head keeps its real size for the age (a toddler is about 4.5 heads tall, an adult about 7.5 to 8,
  // Simblet, Poses / Drawing the Pelvis); the rest of the body fills the remaining height
  const hS = hk * (lerp(H_M[6], H_F[6], p.sex) / 1.69) * Math.pow(p.height, 0.4);
  const s = (H - raw.headUp * hS) / (rawH - raw.headUp);
  const thin = interp(THIN_K, age);
  const d = {
    s, H, sx, dimo, age, tk, hk, hS, hs, thin, fs: p.foot * thin,
    v: s * thin,
    footH: raw.footH * s, shin: raw.shin * s, thigh: raw.thigh * s, hipDrop: raw.hipDrop * s,
    spine: raw.spine * s, chest: raw.chest * s, neck: raw.neck * s,
    upperArm: 0.30 * ak * s, forearm: 0.26 * ak * s, palm: 0.095 * hs * s,
    clav: 0.115 * p.shoulders * lerp(1.08, 0.94, sx) * s,
    hipW: 0.098 * lerp(0.97, 1.05, sx) * s,
    shoulderY: 0.26 * tk * s,
    u: s * tk, // torso unit (adult torso key y -> meters)
  };
  d.root = d.footH + d.shin + d.thigh + d.hipDrop;
  d.head = {
    rx: 0.076 * hS * lerp(1.03, 0.97, sx), ry: 0.11 * hS, rz: 0.092 * hS,
    cy: 0.08 * hS,
  };
  return d;
}

// Torso profile: keys at adult-scale meters measured from the pelvis joint.
const KEY_Y = [-0.14, -0.08, -0.02, 0.06, 0.12, 0.20, 0.30, 0.40, 0.455, 0.50];
const RX_M = [0.06, 0.134, 0.142, 0.128, 0.116, 0.126, 0.148, 0.162, 0.114, 0.052];
const RX_F = [0.064, 0.160, 0.176, 0.142, 0.098, 0.106, 0.128, 0.140, 0.102, 0.050];
const ZF_M = [0.058, 0.084, 0.086, 0.082, 0.080, 0.085, 0.095, 0.105, 0.080, 0.062];
const ZF_F = [0.056, 0.088, 0.088, 0.078, 0.070, 0.076, 0.094, 0.098, 0.076, 0.058];
const ZB_M = [0.074, 0.090, 0.094, 0.085, 0.078, 0.080, 0.088, 0.092, 0.074, 0.058];
const ZB_F = [0.078, 0.102, 0.112, 0.090, 0.070, 0.074, 0.086, 0.090, 0.070, 0.054];
const W_HIPS = [0.8, 1, 1, 0.4, 0, 0, 0, 0, 0, 0];
const W_GLUT = [0.5, 1, 0.8, 0.2, 0, 0, 0, 0, 0, 0];
const W_WAIST = [0, 0, 0.2, 0.8, 1, 0.8, 0.2, 0, 0, 0];
const W_BELLY = [0, 0, 0.4, 0.8, 1, 0.7, 0.1, 0, 0, 0];
const W_CHEST = [0, 0, 0, 0, 0, 0.3, 0.8, 1, 0.6, 0.2];
const W_BACK = [0, 0, 0, 0, 0, 0, 0.3, 1, 0.4, 0];
const W_PEC = [0, 0, 0, 0, 0, 0, 0.6, 1, 0.3, 0];
const W_FAT = [0.16, 0.29, 0.3, 0.33, 0.45, 0.3, 0.2, 0.15, 0.1, 0.05];

export function torsoProfile(p, d) {
  const ys = KEY_Y;
  const mb = p.muscleBack + (1 - d.sx) * 0.12;
  const mc = p.muscleChest + (1 - d.sx) * 0.12;
  const rx = [], zf = [], zb = [];
  for (let i = 0; i < ys.length; i++) {
    let x = lerp(RX_M[i], RX_F[i], d.sx);
    let f = lerp(ZF_M[i], ZF_F[i], d.sx);
    let b = lerp(ZB_M[i], ZB_F[i], d.sx);
    x *= 1 + (p.hips - 1) * W_HIPS[i];
    f *= 1 + (p.hips - 1) * W_HIPS[i] * 0.5;
    b *= 1 + (p.hips - 1) * W_HIPS[i] * 0.5;
    b *= 1 + (p.glutes - 1) * W_GLUT[i];
    const w = 1 + (p.waist - 1) * W_WAIST[i];
    x *= w; f *= w; b *= w;
    f += (p.belly * 0.06 + 0.035 * (1 - sstep(3, 8, d.age))) * W_BELLY[i];
    const c = 1 + (p.chest - 1) * W_CHEST[i];
    x *= c; f *= c; b *= c;
    x += 0.018 * mb * W_BACK[i];
    f += 0.018 * mc * W_PEC[i];
    const fat = 1 + p.fat * W_FAT[i];
    x *= fat; f *= fat; b *= fat;
    rx.push([ys[i], x]); zf.push([ys[i], f]); zb.push([ys[i], b]);
  }
  const cx = smoothCurve(rx), cf = smoothCurve(zf), cb = smoothCurve(zb);
  // spinal curves (Simblet, The Spine Bones): hollow lumbar curve, deeper with the more tilted female pelvis,
  // and a gently rounded thoracic curve
  const Lc = lerp(0.15, 0.22, d.sx) + 0.03 * Math.max(0, p.glutes - 1) * d.sx, Tc = 0.07;
  const G = (x, m, w) => Math.exp(-((x - m) * (x - m)) / (2 * w * w));
  return (yAbs) => {
    const yn = yAbs / d.u;
    const curve = (1 - Lc * G(yn, 0.1, 0.055)) * (1 + Tc * G(yn, 0.33, 0.07));
    return { rx: cx(yn) * d.v, zf: cf(yn) * d.v, zb: cb(yn) * curve * d.v };
  };
}

// ---------- joint metadata (values for the LEFT side) ----------
const L = (x, y, z) => ({ x, y, z });
const FREE = [-180, 180];
export const JOINT_INFO = {
  hips: { lim: null, ax: { x: ['bend', 1], y: ['twist', 1], z: ['side', 1] }, free: true },
  spine: { lim: L([-20, 45], [-12, 12], [-22, 22]), ax: { x: ['bend', 1], y: ['twist', 1], z: ['side', 1, true] } },
  chest: { lim: L([-15, 30], [-42, 42], [-20, 20]), ax: { x: ['bend', 1], y: ['twist', 1], z: ['side', 1, true] } },
  neck: { lim: L([-45, 45], [-55, 55], [-30, 30]), ax: { x: ['bend', 1], y: ['twist', 1], z: ['side', 1, true] } },
  head: { lim: L([-30, 25], [-30, 30], [-18, 18]), ax: { x: ['bend', 1], y: ['twist', 1], z: ['side', 1, true] } },
  clav: { lim: L([-15, 15], [-15, 15], [-12, 30]), ax: { z: ['shrug', 1, true], x: ['bend', -1] } },
  shoulder: { lim: L([-175, 65], [-90, 90], [-45, 175]), swing: { out: 175, in: 45, fwd: 175, back: 62, twist: 90 }, ax: { x: ['bend', -1], z: ['side', 1, true], y: ['twist', 1, true] } },
  elbow: { lim: L([-152, 3], [-90, 90], [-3, 3]), ax: { x: ['bend', -1], y: ['twist', 1, true] } },
  wrist: { lim: L([-30, 30], [-12, 12], [-75, 70]), ax: { z: ['bend', -1, true], x: ['side', 1] } },
  hip: { lim: L([-125, 20], [-45, 45], [-35, 50]), swing: { out: 50, in: 32, fwd: 125, back: 22, twist: 42 }, ax: { x: ['bend', -1], z: ['side', 1, true], y: ['twist', 1, true] } },
  knee: { lim: L([-3, 145], [-10, 10], [-3, 3]), ax: { x: ['bend', 1] } },
  ankle: { lim: L([-20, 50], [-20, 20], [-20, 15]), ax: { x: ['bend', 1], z: ['side', 1, true], y: ['twist', 1, true] } },
  toe: { lim: L([-60, 30], [-3, 3], [-3, 3]), ax: { x: ['bend', 1] } },
  f1: { lim: L([-20, 20], [-5, 5], [-95, 25]), ax: { z: ['curl', -1, true], x: ['spread', 1] } },
  f2: { lim: L([-3, 3], [-3, 3], [-110, 0]), ax: { z: ['curl', -1, true] } },
  f3: { lim: L([-3, 3], [-3, 3], [-85, 5]), ax: { z: ['curl', -1, true] } },
  t1: { lim: L([-45, 45], [-30, 30], [-70, 30]), ax: { z: ['curl', -1, true], x: ['spread', 1], y: ['twist', 1, true] } },
  t2: { lim: L([-20, 20], [-10, 10], [-70, 15]), ax: { z: ['curl', -1, true] } },
  t3: { lim: L([-5, 5], [-5, 5], [-85, 10]), ax: { z: ['curl', -1, true] } },
};
// which handles use which interaction
export const HINGE_AXIS = { elbow: [1, 0, 0], knee: [1, 0, 0], f1: [0, 0, 1], f2: [0, 0, 1], f3: [0, 0, 1], t1: [0, 0, 1], t2: [0, 0, 1], t3: [0, 0, 1], toe: [1, 0, 0] };

const FINGERS = [
  // name, z offset in palm, [len1, len2, len3], radius
  ['thumb', 0.032, [0.043, 0.031, 0.026], 0.0115],
  ['index', 0.030, [0.040, 0.024, 0.019], 0.0098],
  ['middle', 0.010, [0.044, 0.027, 0.020], 0.0100],
  ['ring', -0.011, [0.041, 0.025, 0.019], 0.0092],
  ['pinky', -0.030, [0.033, 0.019, 0.017], 0.0082],
];

export function limitRange(base, axis, side) {
  const info = JOINT_INFO[base];
  if (!info || !info.lim) return FREE;
  const r = info.lim[axis];
  if (!r) return FREE;
  if (side >= 0 || axis === 'x') return r;
  return [-r[1], -r[0]];
}

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, EULER_ORDER);
const _v = new THREE.Vector3();

export class Figure {
  constructor(state = {}) {
    this.id = state.id || Math.random().toString(36).slice(2, 8);
    this.name = state.name || '';
    this.charId = state.charId || null;
    this.params = { ...DEFAULT_PARAMS, ...(state.params || {}) };
    this.color = state.color ?? SKIN_COLORS[0];
    this.hair = { style: 'short', color: 0x3a2a20, ...(state.hair || {}) };
    this.marker = state.marker !== false;
    this.group = new THREE.Group();
    this.group.userData.figure = this;
    this.skin = new THREE.MeshStandardMaterial({ color: this.color, roughness: 0.62, metalness: 0 });
    this.hairMat = new THREE.MeshStandardMaterial({ color: this.hair.color, roughness: 0.5, metalness: 0.05, side: THREE.DoubleSide });
    // smooth hairline: shell vertices carry aCut (negative = outside the hair), cut per pixel
    this.hairMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aCut;\nvarying float vCut;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut = aCut;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCut;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vCut < 0.0) discard;');
    };
    this.defs = {};
    this.j = {};
    this.meshes = [];
    this.handles = {};
    this.samples = [];
    this._buildSkeleton();
    this.rebuild();
    this.resetPose();
    if (state.joints) this.setJoints(state.joints);
    if (state.pos) this.group.position.fromArray(state.pos);
    if (state.rotY) this.group.rotation.y = state.rotY;
    this.group.updateMatrixWorld(true);
  }

  // ----- skeleton -----
  _add(name, parent, base, side, off, rest) {
    const holder = new THREE.Group();
    const joint = new THREE.Group();
    holder.add(joint);
    (parent ? this.j[parent] : this.group).add(holder);
    if (rest) holder.rotation.set(rest[0], side < 0 ? -rest[1] : rest[1], side < 0 ? -rest[2] : rest[2]);
    // optional twist about the bone's own length, applied first (the thumb is turned about a quarter turn
    // so it bends across the palm like the fingers do)
    if (rest && rest[3]) holder.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), side < 0 ? -rest[3] : rest[3]));
    this.defs[name] = { name, base, side, parent, holder, joint, off };
    this.j[name] = joint;
  }

  _buildSkeleton() {
    const A = (n, par, base, side, off, rest) => this._add(n, par, base, side, off, rest);
    A('hips', null, 'hips', 0, (d) => [0, d.root, 0]);
    A('spine', 'hips', 'spine', 0, () => [0, 0, 0]);
    A('chest', 'spine', 'chest', 0, (d) => [0, d.spine, 0]);
    A('neck', 'chest', 'neck', 0, (d) => [0, d.chest, 0]);
    A('head', 'neck', 'head', 0, (d) => [0, d.neck, 0]);
    for (const [S, sg] of [['L', 1], ['R', -1]]) {
      A('clav' + S, 'chest', 'clav', sg, (d) => [sg * 0.03 * d.s, d.shoulderY, 0.01 * d.s]);
      A('shoulder' + S, 'clav' + S, 'shoulder', sg, (d) => [sg * d.clav, 0, -0.01 * d.s]);
      A('elbow' + S, 'shoulder' + S, 'elbow', sg, (d) => [0, -d.upperArm, 0]);
      A('wrist' + S, 'elbow' + S, 'wrist', sg, (d) => [0, -d.forearm, 0]);
      A('hip' + S, 'hips', 'hip', sg, (d) => [sg * d.hipW, -d.hipDrop, 0]);
      A('knee' + S, 'hip' + S, 'knee', sg, (d) => [0, -d.thigh, 0]);
      A('ankle' + S, 'knee' + S, 'ankle', sg, (d) => [0, -d.shin, 0]);
      A('toe' + S, 'ankle' + S, 'toe', sg, (d) => [0, -0.045 * d.s, 0.14 * d.s * d.fs]);
      FINGERS.forEach(([f, zo, lens], fi) => {
        const isT = f === 'thumb';
        const k = (n) => (isT ? 't' : 'f') + n;
        A(f + S + '1', 'wrist' + S, k(1), sg,
          (d) => (isT ? [-sg * 0.012 * d.hs * d.s, -0.035 * d.hs * d.s, zo * d.hs * d.s] : [0, -d.palm, zo * d.hs * d.s]),
          isT ? [-0.5, 0, -0.35, -1.3] : null);
        A(f + S + '2', f + S + '1', k(2), sg, (d) => [0, -lens[0] * d.hs * d.s, 0]);
        A(f + S + '3', f + S + '2', k(3), sg, (d) => [0, -lens[1] * d.hs * d.s, 0]);
      });
    }
    this.jointNames = Object.keys(this.defs);
  }

  layout() {
    const d = this.d;
    for (const n of this.jointNames) {
      const def = this.defs[n];
      const o = def.off(d);
      def.holder.position.set(o[0], o[1], o[2]);
    }
    this.updateHandlePositions();
  }

  // ----- pose -----
  resetPose() {
    for (const n of this.jointNames) this.j[n].quaternion.identity();
    this.group.updateMatrixWorld(true);
  }
  getJoints() {
    const out = {};
    for (const n of this.jointNames) {
      const q = this.j[n].quaternion;
      if (Math.abs(q.x) + Math.abs(q.y) + Math.abs(q.z) > 1e-4) {
        out[n] = [q.x, q.y, q.z, q.w].map((v) => Math.round(v * 10000) / 10000);
      }
    }
    return out;
  }
  setJoints(obj) {
    for (const n of this.jointNames) {
      const a = obj[n];
      if (a) this.j[n].quaternion.set(a[0], a[1], a[2], a[3]).normalize();
      else this.j[n].quaternion.identity();
    }
    this.group.updateMatrixWorld(true);
  }
  setEuler(name, x, y, z) {
    this.j[name].quaternion.setFromEuler(_e.set(x * D2R, y * D2R, z * D2R, EULER_ORDER));
  }
  getEuler(name) {
    _e.setFromQuaternion(this.j[name].quaternion, EULER_ORDER);
    return { x: _e.x / D2R, y: _e.y / D2R, z: _e.z / D2R };
  }
  clampJoint(name) {
    const def = this.defs[name];
    const info = JOINT_INFO[def.base];
    if (info && info.swing) { this._clampSwing(name, info.swing, def.side < 0 ? -1 : 1); return; }
    if (!info || !info.lim) return;
    const q = this.j[name].quaternion;
    _e.setFromQuaternion(q, EULER_ORDER);
    for (const k of ['x', 'y', 'z']) {
      const r = limitRange(def.base, k, def.side);
      _e[k] = clamp(_e[k], r[0] * D2R, r[1] * D2R);
    }
    q.setFromEuler(_e);
  }
  // ball joints (shoulder, hip): limit the swing of the limb direction (different reach per direction) and the twist about the bone
  _clampSwing(name, lim, sg) {
    const q = this.j[name].quaternion;
    const D = new THREE.Vector3(0, -1, 0);
    const d = D.clone().applyQuaternion(q);
    const out = d.x * sg;
    const fwd = d.z;
    let theta = Math.acos(clamp(-d.y, -1, 1));
    const phi = Math.atan2(fwd, out);
    const ca = Math.cos(phi), sa = Math.sin(phi);
    const A1 = (ca >= 0 ? lim.out : lim.in) * D2R;
    const A2 = (sa >= 0 ? lim.fwd : lim.back) * D2R;
    const tmax = 1 / Math.sqrt((ca / A1) ** 2 + (sa / A2) ** 2);
    const q0 = new THREE.Quaternion().setFromUnitVectors(D, d);
    const qt = q0.clone().invert().multiply(q);
    if (qt.w < 0) { qt.x = -qt.x; qt.y = -qt.y; qt.z = -qt.z; qt.w = -qt.w; }
    let tau = 2 * Math.atan2(qt.y, qt.w);
    const tm = lim.twist * D2R;
    const needTwist = Math.abs(tau) > tm;
    if (needTwist) tau = clamp(tau, -tm, tm);
    const overhead = theta >= 150 * D2R && lim.out >= 170; // arms raised overhead can point any way
    if ((theta <= tmax || overhead) && !needTwist) return;
    if (theta > tmax && !overhead) {
      theta = tmax;
      d.set(Math.sin(theta) * ca * sg, -Math.cos(theta), Math.sin(theta) * sa);
    }
    const qs = new THREE.Quaternion().setFromUnitVectors(D, d);
    q.copy(qs.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), tau)));
  }
  // pose definition: {shoulder:{x,y,z}, shoulderL:{...}} degrees; sided keys without suffix are mirrored
  applyPoseDef(def, keepFingers = false) {
    for (const n of this.jointNames) {
      if (keepFingers && /(thumb|index|middle|ring|pinky)/.test(n)) continue;
      this.j[n].quaternion.identity();
    }
    for (const [key, v] of Object.entries(def)) {
      if (key === 'rootY' || key === 'rotY' || key === 'hands' || key === 'handL' || key === 'handR') continue;
      const e = { x: v.x || 0, y: v.y || 0, z: v.z || 0 };
      if (this.defs[key]) {
        const sg = this.defs[key].side < 0 ? -1 : 1;
        this.setEuler(key, e.x, e.y * sg, e.z * sg);
      } else if (this.defs[key + 'L']) {
        this.setEuler(key + 'L', e.x, e.y, e.z);
        this.setEuler(key + 'R', e.x, -e.y, -e.z);
      }
    }
    this.group.updateMatrixWorld(true);
  }
  setHand(side, preset) {
    const S = side;
    const sg = S === 'L' ? 1 : -1;
    const fingers = ['index', 'middle', 'ring', 'pinky'];
    const W = { index: 1, middle: 0.3, ring: -0.4, pinky: -1 };
    fingers.forEach((f) => {
      const c = preset[f] || [0, 0, 0];
      const spread = (preset.spread || 0) * W[f];
      this.setEuler(f + S + '1', -spread, 0, -sg * c[0]);
      this.setEuler(f + S + '2', 0, 0, -sg * c[1]);
      this.setEuler(f + S + '3', 0, 0, -sg * c[2]);
    });
    const t = preset.thumb || [0, 0, 0];
    this.setEuler('thumb' + S + '1', -(preset.thumbSpread || 0), sg * (preset.thumbTwist || 0), -sg * t[0]);
    this.setEuler('thumb' + S + '2', 0, 0, -sg * t[1]);
    this.setEuler('thumb' + S + '3', 0, 0, -sg * t[2]);
    this.group.updateMatrixWorld(true);
  }
  mirror() {
    const old = {};
    for (const n of this.jointNames) old[n] = this.j[n].quaternion.clone();
    const mq = (q) => new THREE.Quaternion(q.x, -q.y, -q.z, q.w);
    for (const n of this.jointNames) {
      const m = /^(.*?)([LR])(\d?)$/.exec(n);
      const isSided = m && this.defs[n].side !== 0;
      if (isSided) {
        const other = m[1] + (m[2] === 'L' ? 'R' : 'L') + m[3];
        this.j[n].quaternion.copy(mq(old[other]));
      } else {
        this.j[n].quaternion.copy(mq(old[n]));
      }
    }
    this.group.rotation.y *= -1;
    this.group.updateMatrixWorld(true);
  }
  ground() {
    this.group.updateMatrixWorld(true);
    let minY = Infinity;
    for (const s of this.samples) {
      _v.copy(s.off).applyMatrix4(s.obj.matrixWorld);
      minY = Math.min(minY, _v.y - s.r);
    }
    if (isFinite(minY)) this.group.position.y -= minY;
    this.group.updateMatrixWorld(true);
  }
  centerWorld(target = new THREE.Vector3()) {
    this.group.updateMatrixWorld(true);
    return this.j.chest.getWorldPosition(target);
  }

  // ----- appearance -----
  setColor(c) {
    this.color = c;
    this.skin.color.setHex(c);
  }
  setHair(style, color) {
    if (style) this.hair.style = style;
    if (color !== undefined) {
      this.hair.color = color;
      this.hairMat.color.setHex(color);
    }
    this._buildHair();
  }
  setMarker(on) {
    this.marker = on;
    if (this.markerMesh) this.markerMesh.visible = on;
  }
  setParams(patch, { draft = false } = {}) {
    Object.assign(this.params, patch);
    // while a slider is dragged, rebuild quickly at draft quality, then in full a moment after it stops
    clearTimeout(this._fullT);
    if (draft) {
      this._draft = true;
      this.rebuild();
      this._draft = false;
      this._fullT = setTimeout(() => { this.rebuild(); FIGURE_HOOKS.rebuilt && FIGURE_HOOKS.rebuilt(this); }, 220);
    } else this.rebuild();
  }

  rebuild() {
    this.d = computeDims(this.params);
    this.layout();
    this._buildMeshes();
    this._buildHair();
    this.createHandles();
    this.group.updateMatrixWorld(true);
  }

  _clearMeshes() {
    for (const m of this.meshes) {
      m.parent && m.parent.remove(m);
      m.geometry.dispose();
      if (m.skeleton) m.skeleton.dispose();
    }
    this.meshes = [];
    this.samples = [];
    for (const o of this._helpers || []) o.parent && o.parent.remove(o);
    this._helpers = [];
  }

  _mesh(geo, parentName, pos, mat = this.skin, rot) {
    const m = new THREE.Mesh(geo, mat);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    m.castShadow = true;
    m.userData.figure = this;
    this.j[parentName].add(m);
    this.meshes.push(m);
    return m;
  }

  _buildMeshes() {
    this._clearMeshes();
    const p = this.params;
    const d = this.d;
    const { s, v, sx } = d;
    const prof = torsoProfile(p, d);
    const u = d.u;
    const fatPad = Math.min(1.5, p.fat) * (0.6 + 0.8 * sx) * sstep(3, 14, d.age);
    const defK = 1 - 0.55 * Math.min(1, p.fat);
    const sag = sstep(40, 85, d.age);
    // limb sizes (also used by the torso so the thighs can grow out of the hips)
    const mA = p.muscleArms + (1 - sx) * 0.12;
    const mL = p.muscleLegs + (1 - sx) * 0.08;
    const fatA = 1 + p.fat * 0.22;
    const fatL = 1 + p.fat * 0.3;
    const armK = p.armVol * (1 + 0.22 * mA) * fatA * lerp(1.1, 0.93, sx) * v;
    const upperR = smoothCurve([[0, 0.046], [0.12, 0.052], [0.35, 0.049], [0.6, 0.043], [0.85, 0.038], [1, 0.0365]]);
    const foreR = smoothCurve([[0, 0.0355], [0.18, 0.040], [0.4, 0.038], [0.75, 0.027], [1, 0.021]]);
    const legK = (1 + 0.25 * mL) * fatL * v;
    const thighR = smoothCurve([[0, 0.079], [0.15, 0.090], [0.45, 0.079], [0.8, 0.064], [1, 0.057]]);
    const shinR = smoothCurve([[0, 0.0548], [0.2, 0.058], [0.38, 0.055], [0.75, 0.038], [1, 0.030]]);
    const thighK = legK * p.thigh * lerp(1, 1.08, sx);
    const calfK = legK * p.calf;
    // wide hips and a big butt sweep down into the upper thigh instead of overhanging it
    const hipFill = Math.max(0, p.hips - 1) * 0.5 + Math.max(0, p.glutes - 1) * 0.08;
    const hsz = d.hs * s;
    const G = (t, mu, sd) => Math.exp(-(((t - mu) / sd) ** 2));
    const pos0 = (x) => Math.max(0, x);
    // surface forms: deltoid / biceps / triceps, forearm, quadriceps / hamstrings, calf
    // surface forms from the anatomy plates: deltoid cap, biceps / triceps, flexor and extensor masses,
    // quadriceps with the vastus medialis teardrop, hamstrings, gastrocnemius heads, malleoli
    const upperModF = (sg) => { const b = upperModB(sg); return (t, c, s2) => 1 + defK * (b(t, c, s2) - 1) + 0.09 * fatPad * G(t, 0.55, 0.25) * pos0(-c); };
    const upperModB = (sg) => (t, c, s2) => {
      const lat = sg * s2;
      return 1 + 0.05 * G(t, 0.14, 0.13) + 0.07 * G(t, 0.2, 0.15) * pos0(lat) + 0.03 * G(t, 0.2, 0.15) * pos0(c)
        + 0.07 * G(t, 0.42, 0.2) * pos0(c) + 0.06 * G(t, 0.42, 0.22) * pos0(-c)
        - 0.03 * G(t, 0.52, 0.08) * pos0(lat) + 0.05 * sstep(0.82, 1, t) * Math.abs(s2);
    };
    const foreModF = (sg) => { const b = foreModB(sg); return (t, c, s2) => 1 + defK * (b(t, c, s2) - 1); };
    const foreModB = (sg) => (t, c, s2) => {
      const lat = sg * s2;
      return 1 + 0.07 * G(t, 0.15, 0.17) + 0.05 * G(t, 0.22, 0.14) * pos0(c) + 0.03 * G(t, 0.28, 0.2) * pos0(-lat)
        - 0.16 * sstep(0.5, 1, t) * Math.abs(s2) + 0.1 * sstep(0.5, 1, t) * Math.abs(c);
    };
    const thighModF = (sg) => {
      const b = thighModB(sg);
      return (t, c, s2) => {
        const lat = sg * s2;
        const fill = hipFill * (1 - sstep(0.0, 0.45, t)) * (0.25 + 0.75 * pos0(lat));
        // fat over the outer and inner thigh and above the front of the knee
        return 1 + fill + defK * (b(t, c, s2) - 1) + fatPad * (0.1 * (1 - sstep(0.0, 0.4, t)) * (0.6 + 0.4 * pos0(lat)) + 0.06 * G(t, 0.3, 0.16) * pos0(lat) + 0.07 * G(t, 0.2, 0.18) * pos0(-lat) + 0.035 * G(t, 0.8, 0.1) * pos0(c));
      };
    };
    const thighModB = (sg) => (t, c, s2) => {
      const lat = sg * s2;
      return 1 + 0.07 * G(t, 0.36, 0.24) * pos0(c) + 0.05 * G(t, 0.3, 0.25) * pos0(-c) + 0.02 * G(t, 0.3, 0.2) * Math.abs(s2)
        + 0.04 * G(t, 0.22, 0.2) * pos0(lat) + 0.05 * G(t, 0.12, 0.14) * pos0(-lat)
        + 0.07 * G(t, 0.84, 0.09) * pos0(-lat) * (0.4 + 0.6 * pos0(c))
        + 0.04 * sstep(0.86, 1, t) * Math.abs(s2);
    };
    const shinModF = (sg) => { const b = shinModB(sg); return (t, c, s2) => 1 + defK * (b(t, c, s2) - 1) + 0.03 * fatPad * G(t, 0.3, 0.2); };
    const shinModB = (sg) => (t, c, s2) => {
      const lat = sg * s2;
      return 1 + 0.17 * G(t, 0.26, 0.15) * pos0(-c) + 0.05 * G(t, 0.3, 0.12) * pos0(-c) * pos0(-lat) + 0.03 * G(t, 0.2, 0.12) * pos0(-c) * pos0(lat)
        + 0.03 * G(t, 0.55, 0.12) * pos0(-c)
        + 0.025 * G(t, 0.5, 0.3) * Math.pow(pos0(c), 6) + 0.035 * G(t, 0.28, 0.16) * pos0(c) * pos0(lat) * (1 - pos0(c) * pos0(c) * 0.6)
        - 0.05 * G(t, 0.3, 0.2) * pos0(c) - 0.1 * sstep(0.6, 1, t) * Math.abs(s2) - 0.09 * sstep(0.7, 1, t) * pos0(-c)
        + 0.03 * (1 - sstep(0, 0.1, t)) * Math.abs(s2);
    };
    const loft = (yN0, yN1, n, origin, k = 1) => {
      const secs = [];
      for (let i = 0; i < n; i++) {
        const yN = lerp(yN0, yN1, i / (n - 1));
        const yAbs = yN * u;
        const pr = prof(yAbs);
        secs.push({ y: yAbs - origin, rx: pr.rx * k, zf: pr.zf * k, zb: pr.zb * k });
      }
      return secs;
    };
    // torso: one continuous surface from the pelvis to the shoulders, skinned to the hips, spine and chest joints,
    // with buttocks, breasts or pecs, back columns, shoulder blades and trapezius grown out of it
    // (Simblet, The Torso and The Torso Muscles). No separate pieces, so no seam lines or pasted edges.
    {
      const lean = (y) => { const t = y - d.spine, w = 0.03 * u; return -0.05 * (Math.sqrt(t * t + w * w) + t) / 2; };
      const forms = [];
      const F = (c, r, k, kLow, rot, radial) => forms.push({ c, r, k, kLow, rot, radial });
      // buttocks: gluteus maximus under the surface fat, with a crisp fold beneath
      const gy = -0.045 * u, pg = prof(gy);
      const gk = Math.max(0.5, p.glutes) * (0.8 + 0.3 * sx) * (1 + p.fat * 0.12);
      const chX = 0.057 * v, chY = gy - 0.008 * v - 0.014 * v * sag - 0.012 * v * Math.max(0, gk - 1);
      const chZ = -pg.zb * (0.74 - 0.05 * sag), chRx = 0.064 * v * (0.72 + 0.28 * gk), chRy = 0.074 * v * (0.86 + 0.24 * gk), chRz = 0.036 * v * (0.62 + 0.33 * gk);
      // breasts over ribs 2 to 6, lower and flatter above with age; pecs in men
      const femSx = sx * sx;
      const bustAge = sstep(9, 17, d.age);
      const bustR = Math.max(0, 0.058 * femSx * p.bust * bustAge * (1 + 0.3 * Math.min(1.5, p.fat)) * v - 0.006 * v);
      const pecR = Math.max(0, 0.05 * Math.max(0, p.muscleChest + (1 - sx) * 0.14) * bustAge * v - 0.006 * v);
      const yB = 0.31 * u - 0.014 * v * sstep(35, 85, d.age), pb = prof(0.31 * u);
      // back: erector spinae columns either side of the spine furrow, shoulder blades; they show more when lean and muscular
      const mb2 = Math.min(1.2, Math.max(0, p.muscleBack + (1 - sx) * 0.1));
      const leanK = 1 - Math.min(0.8, p.fat * 0.6);
      const kb = Math.max(0, 0.02 + 0.3 * mb2 * leanK);
      const yE = 0.105 * u, pe = prof(yE);
      const ySc = 0.345 * u, ps = prof(ySc);
      const rzE = 0.014 * v, rzS = 0.03 * v;
      const yT = 0.452 * u - 0.012 * v;
      if (fatPad > 0.05) {
        const yF = 0.05 * u, pf = prof(yF), yN = 0.02 * u, pn = prof(yN);
        const hF = 0.011 * v * fatPad, rF = 0.06 * v;
        F([0, yN + 0.01 * v, pn.zf + hF - 0.09 * v], [0.13 * v, 0.085 * v, 0.09 * v], 0.07 * v, 0.05 * v);
        for (const sg of [1, -1]) F([sg * (pf.rx + hF * 0.8 - rF), yF + 0.01 * v, -pf.zb * 0.05], [rF, 0.085 * v, 0.08 * v], 0.08 * v, 0.07 * v);
      }
      for (const sg of [1, -1]) {
        F([sg * chX, chY, chZ], [chRx, chRy, chRz], 0.13 * v * (0.75 + 0.25 * gk), 0.03 * v, [0, sg * 0.12, sg * 0.32]);
        if (sg > 0) {
          // one soft layer of surface fat over both buttocks: the lower back flows into them without a crease
          const yP = chY + chRy * 0.25, pp = prof(yP);
          F([0, yP, chZ * 0.78], [chX + chRx * 0.95, chRy * 1.25, chRz * (0.75 + 0.3 * sx)], 0.11 * v, 0.03 * v);
        }
        {
          // gluteus medius under the iliac crest: fills the top and outer side of the buttock (Simblet, The Hip and Thigh)
          const yM = chY + chRy * 0.75, pm = prof(yM), mk = 0.6 + 0.4 * gk;
          F([sg * pm.rx * 0.74, yM, -pm.zb * 0.12], [pm.rx * 0.32 * mk, 0.065 * v * mk, pm.zb * 0.5], 0.09 * v, 0.07 * v, [0, 0, -sg * 0.2]);
        }
        if (bustR > 0.003) F([sg * pb.rx * 0.40, yB - 0.004 * v, pb.zf * 0.6 + lean(yB)], [bustR * 1.12, bustR * 1.1, bustR * 0.9], 0.03 * v, 0.006 * v, [0, sg * 0.2, 0]);
        if (pecR > 0.003) {
          // pectoralis major: a broad plate from the sternum out to the armpit, crisp lower border
          const prx = pb.rx * 0.48, pry = Math.min(pecR * 0.9, prx * 0.6), prz = pecR * 0.7;
          F([sg * pb.rx * 0.5, yB + 0.02 * v, pb.zf * 0.866 + pecR * 0.22 - prz + lean(yB)], [prx, pry, prz], 0.04 * v, 0.016 * v, [0, sg * 0.45, sg * 0.18]);
        }
        F([sg * 0.024 * v, yE, -pe.zb + rzE * (1 - kb)], [0.022 * v, 0.1 * u, rzE], 0.02 * v);
        // shoulder blades only show through on lean, muscular backs (Simblet); otherwise the upper back stays smooth
        const scK = clamp((kb - 0.15) / 0.25, 0, 1);
        if (scK > 0) F([sg * 0.088 * v, ySc, -ps.zb * 0.97 + rzS * (1 - 0.18 * scK) + lean(ySc)], [0.04 * v, 0.075 * u, rzS], 0.04 * v, 0.04 * v, [0, sg * 0.35, -sg * 0.12]);
        F([sg * 0.085 * v, yT, -0.012 * v + lean(yT)], [0.075 * v, 0.03 * v, 0.05 * v], 0.03 * v, 0.03 * v, [0, 0, -sg * 0.32]);
      }
      // One signed-distance shape: the torso's cross-sections, every form above and both upper thighs, joined
      // with smooth unions, then meshed in one piece. The hips flow into the thighs and the buttocks into the legs
      // with no seams; the thigh tubes below take over where both surfaces are the same round shape.
      const yJ = -d.hipDrop, yBot = -0.125 * u, yTop = 0.5 * u + 0.012 * v, yCut = yJ - 0.6 * d.thigh;
      const smin = (a, b, k) => { const hh = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - hh * hh * k * 0.25; };
      const smax = (a, b, k) => -smin(-a, -b, k);
      const fl = forms.map((f) => {
        const m = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(
          new THREE.Quaternion().setFromEuler(new THREE.Euler(...(f.rot || [0, 0, 0]))).invert())).elements;
        return { c: f.c, r: f.r, k: f.k, kLow: f.kLow ?? f.k, m, reach: Math.max(...f.r) + f.k, rmax: Math.max(...f.r), rmin: Math.min(...f.r), kmax: Math.max(f.k, f.kLow ?? f.k) };
      });
      // smooth-union one ellipsoid form into D (skipped when it is too far away to matter)
      const addForm = (D, f, x, y, z) => {
        const X = x - f.c[0], Y = y - f.c[1], Z = z - f.c[2];
        if (Math.sqrt(X * X + Y * Y + Z * Z) - f.rmax > D + f.kmax) return D;
        const m = f.m, r = f.r;
        const lx = (m[0] * X + m[3] * Y + m[6] * Z) / r[0], ly = (m[1] * X + m[4] * Y + m[7] * Z) / r[1], lz = (m[2] * X + m[5] * Y + m[8] * Z) / r[2];
        const k0 = Math.sqrt(lx * lx + ly * ly + lz * lz), ax = lx / r[0], ay = ly / r[1], az = lz / r[2], k1 = Math.sqrt(ax * ax + ay * ay + az * az);
        const e = k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -f.rmin;
        const tk = clamp((ly + 0.7) / 1.4, 0, 1), kk = f.kLow + (f.k - f.kLow) * tk * tk * (3 - 2 * tk);
        return smin(D, e, kk);
      };
      const tMods = [thighModF(1), thighModF(-1)];
      const rearFill = 0.14 * Math.max(0, p.glutes - 1) * sx;
      const kThigh = 0.075 * v, tRmax = thighR(0.15) * thighK * (1.35 + rearFill);
      const thighD = (sg, x, y, z, D) => {
        const X = x - sg * d.hipW, r = Math.sqrt(X * X + z * z) || 1e-6;
        if (r - tRmax > D + kThigh) return 1e9;
        // the thigh keeps its full upper width up into the hip (no pinch at the joint), then rounds off inside the body
        const t = (yJ - y) / d.thigh;
        // above mid-thigh the thigh is a smooth taper from the hip down (no muscle bulge then dip under the hip)
        const tt = Math.max(t, 0.42);
        let R = thighR(tt) * thighK * tMods[sg > 0 ? 0 : 1](tt, z / r, X / r) * lerp(1.016, 0.982, sstep(0.47, 0.58, t));
        if (t < 0.42) R *= 1 + 0.06 * sstep(0.42, 0.08, t) + rearFill * sstep(0.5, 0.15, t) * Math.max(0, -z / r);
        if (t >= 0.12) return r - R;
        // rounded top inside the hip: an ellipsoid cap, closed above
        const H = 0.34 * d.thigh, dy = (0.12 - t) * d.thigh;
        const p0 = r / R, p1 = dy / H, q0 = r / (R * R), q1 = dy / (H * H), k0 = Math.sqrt(p0 * p0 + p1 * p1), k1 = Math.sqrt(q0 * q0 + q1 * q1);
        return k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -R;
      };
      // cuts carved out of the surface: the cleft between the buttocks and the two dimples above it
      const mkCut = (c, r, k) => ({ c, r, k, rmax: Math.max(...r), rmin: Math.min(...r) });
      const yDim = chY + chRy * 1.3, pDim = prof(yDim);
      const cuts = [
        mkCut([0, chY - 0.065 * v, chZ - chRz * 0.4], [0.0065 * v, chRy * 0.88, chRz * 1.4], 0.03 * v),
      ];
      const cutSD = (f, x, y, z) => {
        const lx = (x - f.c[0]) / f.r[0], ly = (y - f.c[1]) / f.r[1], lz = (z - f.c[2]) / f.r[2];
        const k0 = Math.sqrt(lx * lx + ly * ly + lz * lz), ax = lx / f.r[0], ay = ly / f.r[1], az = lz / f.r[2], k1 = Math.sqrt(ax * ax + ay * ay + az * az);
        return k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -f.rmin;
      };
      const core = (x, y, z, pr, zc, fs) => {
        const zz = z - zc, rz = zz > 0 ? pr.zf : pr.zb;
        const ex = x / pr.rx, ez = zz / rz, fx = ex / pr.rx, fz = ez / rz;
        const k0 = Math.sqrt(ex * ex + ez * ez), k1 = Math.sqrt(fx * fx + fz * fz);
        let D = k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -Math.min(pr.rx, rz);
        D = smax(D, yBot - y, 0.05 * v);
        D = smax(D, y - yTop, 0.02 * v);
        for (let i = 0; i < fs.length; i++) D = addForm(D, fs[i], x, y, z);
        if (y < yJ + 0.6 * d.thigh) { const T = Math.min(thighD(1, x, y, z, D), thighD(-1, x, y, z, D)); if (T < 1e8) D = smin(D, T, kThigh); }
        for (const c of cuts) {
          const dx = x - c.c[0], dy = y - c.c[1], dz = z - c.c[2];
          if (Math.sqrt(dx * dx + dy * dy + dz * dz) - c.rmax > c.k) continue;
          D = smax(D, -cutSD(c, x, y, z), c.k);
        }
        return D;
      };
      // per-height measurements, precomputed on a fine table (profile, backward lean, forms that reach that height)
      const tY0 = yJ - 0.7 * d.thigh, tY1 = 0.5 * u + 0.05 * v, tStep = 0.0008 * s;
      const tab = [];
      for (let y = tY0; y <= tY1 + tStep; y += tStep) {
        const yc = clamp(y, -0.14 * u, 0.5 * u);
        tab.push([prof(yc), lean(yc), fl.filter((f) => Math.abs(y - f.c[1]) < f.reach * 2.2)]);
      }
      const rowData = (y) => tab[clamp(Math.round((y - tY0) / tStep), 0, tab.length - 1)];
      const sdf = (x, y, z) => { const [pr, zc, fs] = rowData(y); return core(x, y, z, pr, zc, fs); };
      // grid bounds
      let xm = 0, zf = 0, zb = 0;
      for (let i = 0; i <= 40; i++) {
        const yy = lerp(-0.14, 0.5, i / 40) * u, pr = prof(yy), zc = lean(yy);
        xm = Math.max(xm, pr.rx); zf = Math.max(zf, pr.zf + zc); zb = Math.max(zb, pr.zb - zc);
      }
      for (const f of fl) { const R = Math.max(...f.r); xm = Math.max(xm, Math.abs(f.c[0]) + R); zf = Math.max(zf, f.c[2] + R); zb = Math.max(zb, -f.c[2] + R); }
      const tRm = thighR(0.15) * thighK * 1.4;
      xm = Math.max(xm, d.hipW + tRm); zf = Math.max(zf, tRm); zb = Math.max(zb, tRm);
      const h = (this._draft ? 0.015 : 0.006) * s;
      xm += 0.03 * v; zb += 0.03 * v; zf += 0.02 * v;
      const x0 = -xm - 3 * h, z0 = -zb - 3 * h, y0 = yCut;
      const nx = Math.ceil((2 * xm + 6 * h) / h) + 1, nz = Math.ceil((zf + zb + 6 * h) / h) + 1, ny = Math.ceil((yTop + 3 * h - yCut) / h) + 1;
      const geo = surfaceNets((jj) => {
        const y = y0 + jj * h, [pr, zc, fs] = rowData(y);
        return (x, z) => core(x, y, z, pr, zc, fs);
      }, (x, y, z) => {
        const e = 0.9 * h;
        const a = sdf(x + e, y - e, z - e), b = sdf(x - e, y - e, z + e), c = sdf(x - e, y + e, z - e), dd = sdf(x + e, y + e, z + e);
        return [a - b - c + dd, -a - b + c + dd, -a + b - c + dd];
      }, x0, y0, z0, h, nx, ny, nz);
      {
        // spinal furrow between the erector columns, deepest in the lumbar region; bending forward
        // flattens it and raises the spinous processes in a line, arching back deepens it (Simblet, The Spine)
        const P0 = geo.attributes.position, N0 = geo.attributes.normal, nv0 = P0.count;
        const Gf = (x, m, w) => Math.exp(-((x - m) * (x - m)) / (2 * w * w));
        const fd = (0.005 + 0.005 * mb2 * leanK) * v;
        const groove = new Float32Array(nv0), ridge = new Float32Array(nv0);
        for (let i = 0; i < nv0; i++) {
          const x = P0.getX(i), y = P0.getY(i), nz = N0.getZ(i);
          const back = sstep(-0.2, -0.6, nz);
          const win = sstep(-0.02 * u, 0.04 * u, y) * (1 - sstep(0.36 * u, 0.46 * u, y));
          const across = Gf(x, 0, 0.011 * v);
          groove[i] = fd * across * win * back * (1 + 0.7 * Gf(y, 0.1 * u, 0.06 * u));
          // dimples of Venus over the back of the pelvis, either side of the flat sacral triangle (fainter with fat)
          groove[i] += 0.0035 * v * (1 - 0.6 * Math.min(1, p.fat)) * back * Gf(y, yDim, 0.012 * v) * (Gf(x, 0.04 * v, 0.011 * v) + Gf(x, -0.04 * v, 0.011 * v));
          const lum = sstep(-0.01 * u, 0.03 * u, y) * (1 - sstep(0.3 * u, 0.4 * u, y));
          const bumps = Math.pow(0.5 + 0.5 * Math.cos((2 * Math.PI * (y - 0.01 * u)) / (0.036 * u)), 2);
          ridge[i] = 0.005 * v * Gf(x, 0, 0.006 * v) * lum * back * (0.35 + 0.65 * bumps);
        }
        for (let i = 0; i < nv0; i++) {
          const g = groove[i];
          if (g > 0) P0.setXYZ(i, P0.getX(i) - N0.getX(i) * g, P0.getY(i) - N0.getY(i) * g, P0.getZ(i) - N0.getZ(i) * g);
        }
        const N1 = geo.attributes.normal;
        const bfg = geo.clone(); bfg.computeVertexNormals();
        const BF = bfg.attributes.normal;
        const morph = (amt) => {
          const dp = new Float32Array(nv0 * 3);
          for (let i = 0; i < nv0; i++) {
            const a = amt(i);
            dp[i * 3] = N1.getX(i) * a; dp[i * 3 + 1] = N1.getY(i) * a; dp[i * 3 + 2] = N1.getZ(i) * a;
          }
          const tg = geo.clone();
          const tp = tg.attributes.position;
          for (let i = 0; i < nv0; i++) tp.setXYZ(i, tp.getX(i) + dp[i * 3], tp.getY(i) + dp[i * 3 + 1], tp.getZ(i) + dp[i * 3 + 2]);
          tg.computeVertexNormals();
          const dn = new Float32Array(nv0 * 3), tn = tg.attributes.normal;
          for (let i = 0; i < nv0; i++) {
            dn[i * 3] = tn.getX(i) - BF.getX(i); dn[i * 3 + 1] = tn.getY(i) - BF.getY(i); dn[i * 3 + 2] = tn.getZ(i) - BF.getZ(i);
          }
          tg.dispose();
          return [new THREE.Float32BufferAttribute(dp, 3), new THREE.Float32BufferAttribute(dn, 3)];
        };
        const flex = morph((i) => groove[i] + ridge[i]);
        const arch = morph((i) => -groove[i] * 0.9);
        // deep hip bend: the buttock stretches over the bend and rounds out instead of going flat
        const bC = gy - 0.07 * v, bAmt = 0.045 * v * (0.75 + 0.25 * gk);
        const hipBend = (sg) => morph((i) => {
          const x = P0.getX(i), y = P0.getY(i), nz = N1.getZ(i);
          const gx = (x - sg * 0.06 * v) / (0.08 * v), gyv = (y - bC) / (0.075 * v);
          return bAmt * Math.exp(-(gx * gx + gyv * gyv)) * sstep(0.35, -0.6, nz) * sstep(-0.02 * v, 0.03 * v, sg * x);
        });
        const bendL = hipBend(1), bendR = hipBend(-1);
        // bending forward (spine or hips) flattens the hollow of the lower back (Simblet, The Spine)
        const Lc = lerp(0.15, 0.22, sx) + 0.03 * Math.max(0, p.glutes - 1) * sx;
        const lumbar = morph((i) => {
          const y = P0.getY(i), nz = N1.getZ(i), yn = y / u;
          const g = Lc * Math.exp(-((yn - 0.1) * (yn - 0.1)) / (2 * 0.055 * 0.055));
          return prof(y).zb * g / (1 - g) * 0.95 * sstep(0.2, -0.7, nz);
        });
        bfg.dispose();
        geo.morphAttributes.position = [flex[0], arch[0], bendL[0], bendR[0], lumbar[0]];
        geo.morphAttributes.normal = [flex[1], arch[1], bendL[1], bendR[1], lumbar[1]];
        geo.morphTargetsRelative = true;
      }
      {
        // where the thigh leaves the hip, turn the hip's shading toward the thigh's so the join reads as one surface
        const P2 = geo.attributes.position, N2 = geo.attributes.normal;
        const yJ = -d.hipDrop;
        for (let i = 0; i < P2.count; i++) {
          const x = P2.getX(i), y = P2.getY(i), z = P2.getZ(i);
          if (y > yJ + 0.03 * s || Math.abs(x) < 0.01 * v) continue;
          const sg = x > 0 ? 1 : -1;
          const dx = x - sg * d.hipW, dz = z - 0.003 * s, rad = Math.hypot(dx, dz);
          const t = clamp((yJ - y) / d.thigh, 0, 1);
          const R = thighR(t) * thighK * 1.03;
          const near = clamp(1 - Math.abs(rad / R - 1) / 0.3, 0, 1);
          const w = sstep(yJ + 0.03 * s, yJ - 0.03 * s, y) * near;
          if (w <= 0 || rad < 1e-5) continue;
          // the thigh's own normal: radial, tipped up where the thigh widens downward
          const dt = 0.02;
          const slope = (thighR(Math.min(1, t + dt)) - thighR(Math.max(0, t - dt))) * thighK / (2 * dt * d.thigh);
          const tl = Math.hypot(1, slope);
          let nx = lerp(N2.getX(i), dx / rad / tl, w), ny = lerp(N2.getY(i), slope / tl, w), nz = lerp(N2.getZ(i), dz / rad / tl, w);
          const l = Math.hypot(nx, ny, nz) || 1;
          N2.setXYZ(i, nx / l, ny / l, nz / l);
        }
      }
      // skin weights: pelvis -> lumbar -> ribcage, blended so bending the spine stretches the waist smoothly
      const P = geo.attributes.position, nv = P.count;
      const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4), NW = geo.attributes.normal;
      for (let i = 0; i < nv; i++) {
        const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
        const a = sstep(0.0 * u, 0.11 * u, y), b = sstep(0.14 * u, 0.25 * u, y);
        // lower buttock and groin partly follow the thigh (gluteus maximus inserts on the femur),
        // so sitting and crouching tuck the buttocks under instead of leaving them hanging behind
        const side = sstep(0.004 * v, 0.045 * v, Math.abs(x));
        const low = 1 - sstep(-0.13 * u, -0.03 * u, y);
        const wOld = lerp(Math.min(0.95, side * low * (z < 0 ? 0.6 : 0.45)), 1, sstep(-d.hipDrop + 0.01 * s, -d.hipDrop - 0.1 * s, y));
        const yFold = chY - chRy * 0.85;
        const wBack = sstep(yFold + 0.03 * v, yFold - 0.07 * v, y) * side;
        const backK = sstep(0.15, -0.45, NW.getZ(i)) * (1 - sstep(chX + chRx * 1.1, chX + chRx * 1.6, Math.abs(x)));
        const wt = lerp(wOld, wBack, backK);
        if (wt > 0) {
          // pelvis -> half-turn helper -> thigh, so a deep hip bend never averages the full angle (no pinching)
          const L = wt, hw = L < 0.5 ? 2 * L : 2 - 2 * L, tw = Math.max(0, 2 * L - 1);
          si[i * 4 + 1] = 1; si[i * 4 + 2] = x > 0 ? 5 : 6; si[i * 4 + 3] = x > 0 ? 3 : 4;
          sw[i * 4] = Math.max(0, 1 - a - hw - tw); sw[i * 4 + 1] = a; sw[i * 4 + 2] = hw; sw[i * 4 + 3] = tw;
        } else {
          si[i * 4 + 1] = 1; si[i * 4 + 2] = 2; si[i * 4 + 3] = x > 0 ? 3 : 4;
          sw[i * 4] = 1 - a; sw[i * 4 + 1] = a * (1 - b); sw[i * 4 + 2] = a * b; sw[i * 4 + 3] = 0;
        }
      }
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      const tm = new THREE.SkinnedMesh(geo, this.skin);
      tm.castShadow = true;
      tm.frustumCulled = false;
      {
        const js = this.j.spine, jc = this.j.chest, hl = this.j.hipL, hr = this.j.hipR;
        const DOWN = new THREE.Vector3(0, -1, 0), tmpV = new THREE.Vector3();
        const bendOf = (j) => { tmpV.copy(DOWN).applyQuaternion(j.quaternion); return Math.max(0, tmpV.z); };
        tm.onBeforeRender = () => {
          const f = js.rotation.x + jc.rotation.x * 0.7;
          tm.morphTargetInfluences[0] = clamp(f / 0.85, 0, 1);
          tm.morphTargetInfluences[1] = clamp(-f / 0.4, 0, 1);
          // thigh pointing forward (z > 0) = hip bent; full effect once the thigh is past horizontal and folding
          const ang = (j) => { tmpV.copy(DOWN).applyQuaternion(j.quaternion); return Math.atan2(tmpV.z, -tmpV.y); };
          tm.morphTargetInfluences[2] = clamp((ang(hl) - 0.9) / 1.3, 0, 1);
          tm.morphTargetInfluences[3] = clamp((ang(hr) - 0.9) / 1.3, 0, 1);
          const hb = Math.max(0, (ang(hl) + ang(hr)) / 2 - 0.5) / 1.6;
          tm.morphTargetInfluences[4] = clamp(Math.max(f / 0.7, hb), 0, 1);
        };
      }
      tm.userData.figure = this;
      this.j.hips.add(tm);
      this.meshes.push(tm);
      const back = (y) => new THREE.Matrix4().makeTranslation(0, -y, 0);
      const hipAt = (sg) => new THREE.Matrix4().makeTranslation(-sg * d.hipW, d.hipDrop, 0);
      // helper joints at each hip that turn half as far as the thigh
      const halfJ = (sg) => {
        const hj = this.j[sg > 0 ? 'hipL' : 'hipR'], o = new THREE.Object3D(), I = new THREE.Quaternion();
        o.position.set(sg * d.hipW, -d.hipDrop, 0);
        o.updateMatrixWorld = function (force) { this.quaternion.copy(I).slerp(hj.quaternion, 0.5); THREE.Object3D.prototype.updateMatrixWorld.call(this, force); };
        this.j.hips.add(o);
        (this._helpers = this._helpers || []).push(o);
        return o;
      };
      const hL = halfJ(1), hR = halfJ(-1);
      tm.bind(new THREE.Skeleton([this.j.hips, this.j.spine, this.j.chest, this.j.hipL, this.j.hipR, hL, hR], [new THREE.Matrix4(), back(0), back(d.spine), hipAt(1), hipAt(-1), hipAt(1), hipAt(-1)]), new THREE.Matrix4());
      geo.computeBoundingSphere();
      tm.boundingSphere = geo.boundingSphere.clone();
      tm.boundingSphere.radius *= 1.6;
    }
    // neck + head
    const neckR = lerp(0.064, 0.052, sx) * (1 + 0.1 * (p.muscleBack + (1 - sx) * 0.12)) * v * (0.85 + 0.15 * d.hk);
    const nl = d.neck;
    const mjN = 1 - sx, amN = mjN * sstep(12, 18, d.age) * sstep(0.35, 0.8, mjN);
    const GN = (x, m, w) => Math.exp(-((x - m) * (x - m)) / (2 * w * w));
    const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const neckMod = (t, c, s2) => {
      const hn = (t * (nl + 0.045 * v) - 0.045 * v) / nl;
      const ph = Math.atan2(s2, c);
      const win = sstep(0.02, 0.22, hn) * (1 - sstep(0.78, 1.0, hn));
      let m = 1;
      for (const sg of [1, -1]) m += (0.045 + 0.05 * mjN) * win * GN(wrapA(ph - sg * (0.32 + 1.4 * hn)), 0, 0.3);
      m -= 0.035 * GN(ph, 0, 0.3) * GN(hn, 0.08, 0.12);
      m += 0.09 * amN * GN(ph, 0, 0.2) * GN(hn, 0.45, 0.09);
      m += 0.07 * GN(wrapA(ph - Math.PI), 0, 0.22) * GN(hn, 0.1, 0.08); // C7 spinous process
      m += 0.1 * fatPad * GN(ph, 0, 0.6) * GN(hn, 0.85, 0.14); // fat below the chin
      return m;
    };
    this._mesh(limbGeometry(nl + 0.045 * v, (t) => neckR * (0.9 + 0.12 * (1 - t) + 0.2 * Math.max(0, 1 - t / 0.3) ** 2), { up: true, capA: 0.3, capB: 0.2, seg: 72, n: 30, mod: neckMod }), 'neck', [0, -0.045 * v, 0]);
    const hd = d.head;
    {
      // skull egg, wider at the back; jaw angle and chin carved into the same surface (male squarer, female pointed)
      const hg = headGeometry(hd.rx, hd.ry, hd.rz, 72, 96);
      const P = hg.attributes.position, mj = 1 - sx;
      const G2 = (x, m, w) => Math.exp(-((x - m) * (x - m)) / (2 * w * w));
      for (let i = 0; i < P.count; i++) {
        const nx = P.getX(i) / hd.rx, ny = P.getY(i) / hd.ry, nz = P.getZ(i) / hd.rz;
        const rr = Math.hypot(nx, nz) || 1, cx = Math.abs(nx) / rr, cz = nz / rr;
        let f = 1
          + lerp(0.03, 0.1, mj) * G2(ny, -0.6, 0.16) * cx * cx * (0.4 + 0.6 * Math.max(0, cz + 0.3))
          + lerp(0.1, 0.13, mj) * G2(ny, -0.78, 0.11) * Math.pow(Math.max(0, cz), lerp(6, 3, mj))
          + 0.04 * G2(ny, 0.05, 0.3) * Math.max(0, -cz)
          - 0.035 * G2(ny, 0.3, 0.18) * Math.pow(cx, 4) * Math.max(0, cz + 0.5)
          + 0.045 * fatPad * G2(ny, -0.45, 0.16) * Math.max(0, cz) * Math.min(1, cx * 1.6);
        P.setX(i, P.getX(i) * f); P.setZ(i, P.getZ(i) * f);
      }
      // ears between brow and nose base, set just behind the middle of the head (Simblet, The Head)
      sculptUnion(hg, [1, -1].map((sg) => ({ c: [sg * hd.rx * 0.95, -hd.ry * 0.06, -hd.rz * 0.08], r: [hd.rx * 0.1, hd.ry * 0.2, hd.rz * 0.13], rot: [0, sg * 0.4, 0], k: hd.rx * 0.12, kLow: hd.rx * 0.12 })));
      hg.computeVertexNormals();
      const N = hg.attributes.normal, key = new Map();
      for (let i = 0; i < P.count; i++) {
        const k = P.getX(i).toFixed(5) + ',' + P.getY(i).toFixed(5) + ',' + P.getZ(i).toFixed(5);
        if (!key.has(k)) key.set(k, []);
        key.get(k).push(i);
      }
      for (const ids of key.values()) if (ids.length > 1) {
        let x = 0, y = 0, z = 0;
        for (const i of ids) { x += N.getX(i); y += N.getY(i); z += N.getZ(i); }
        const l = Math.hypot(x, y, z) || 1;
        for (const i of ids) N.setXYZ(i, x / l, y / l, z / l);
      }
      this._mesh(hg, 'head', [0, hd.cy, 0]);
    }
    this.markerMesh = this._mesh(ellipsoid(0.011 * d.hS, 0.02 * d.hS, 0.016 * d.hS, 12, 8), 'head', [0, hd.cy - 0.012 * d.hS, hd.rz * 0.97]);
    this.markerMesh.visible = this.marker;
    this.markerMesh.userData.noPick = true;
    // arms and legs
    for (const [S, sg] of [['L', 1], ['R', -1]]) {
      this._mesh(limbGeometry(d.clav, () => 0.028 * v, { up: false, capA: 1, capB: 1, n: 2, seg: 12 }), 'clav' + S, null, this.skin, [0, 0, sg * Math.PI / 2]);
      this._mesh(limbGeometry(d.upperArm, (t) => upperR(t) * armK, { seg: 44, n: 28, mod: upperModF(sg), capA: 0.62 }), 'shoulder' + S);
      this._mesh(ellipsoid(upperR(1) * armK * 0.97, upperR(1) * armK * 0.97, upperR(1) * armK * 0.97, 48, 32), 'elbow' + S);
      this._mesh(limbGeometry(d.forearm, (t) => foreR(t) * armK, { seg: 44, n: 28, mod: foreModF(sg) }), 'elbow' + S);
      this._mesh(ellipsoid(foreR(1) * armK * 0.8, foreR(1) * armK * 0.95, foreR(1) * armK * 1.0, 32, 22), 'wrist' + S);
      const pw = d.palm;
      {
        // palm wedge: wide at the knuckles, thick toward the wrist, plus thumb-base and little-finger-side pads
        const q = (u, rx, zf, zb) => ({ y: -pw * (0.99 - 0.99 * u) + 0.004 * hsz * u, rx: rx * hsz, zf: zf * hsz, zb: zb * hsz });
        const KP = [[0, 0.0125, 0.039, 0.037], [0.2, 0.0145, 0.042, 0.035], [0.45, 0.0165, 0.045, 0.032], [0.7, 0.0175, 0.038, 0.028], [1, 0.0150, 0.026, 0.022]];
        const cRx = smoothCurve(KP.map((k) => [k[0], k[1]])), cZf = smoothCurve(KP.map((k) => [k[0], k[2]])), cZb = smoothCurve(KP.map((k) => [k[0], k[3]]));
        const palm = [];
        for (let i = 0; i < 18; i++) { const uu = i / 17; palm.push(q(uu, cRx(uu), cZf(uu), cZb(uu))); }
        const pg = loftGeometry(palm, { seg: 56, ext0: 0.016 * hsz, ext1: 0.010 * hsz, capN: 6 });
        // thumb ball (thenar, thumb edge) and little-finger pad (hypothenar, little-finger edge) on the palm side,
        // which faces -x on the left hand; grown out of the palm so they have no edges
        // (Simblet, The Forearm and Hand)
        sculptUnion(pg, [
          { c: [-sg * 0.006 * hsz, -pw * 0.44, 0.031 * hsz], r: [0.0135 * hsz, 0.03 * hsz, 0.016 * hsz], rot: [0, 0, -sg * 0.2], k: 0.008 * hsz, kLow: 0.008 * hsz },
          { c: [-sg * 0.007 * hsz, -pw * 0.47, -0.027 * hsz], r: [0.011 * hsz, 0.029 * hsz, 0.011 * hsz], k: 0.007 * hsz, kLow: 0.007 * hsz },
        ]);
        this._mesh(pg, 'wrist' + S);
        // ulnar styloid bump on the back of the wrist (the thickening where forearm becomes hand)
        this._mesh(ellipsoid(0.0075 * armK, 0.008 * armK, 0.0075 * armK, 14, 10), 'wrist' + S, [sg * foreR(1) * armK * 0.62, 0.002 * s, -foreR(1) * armK * 0.55]);
      }
      FINGERS.forEach(([f, zo, lens, rad]) => {
        for (let k = 1; k <= 3; k++) {
          const len = lens[k - 1] * hsz;
          const TP = [1, 0.93, 0.85, 0.74];
          let r0 = rad * hsz * TP[k - 1];
          let r1 = rad * hsz * TP[k];
          // the thumb's first bone lies inside the fleshy thumb pad: thick at the wrist, narrowing to the knuckle
          if (f === 'thumb' && k === 1) { r0 = rad * hsz * 1.3; r1 = rad * hsz * 1.02; }
          const lenK = Math.max(len - (r1 + r0) * 0.25, 0.004);
          const geo = limbGeometry(lenK, (t) => lerp(r0, r1, t) * (1 + 0.07 * Math.sin(Math.PI * t) * (k === 3 ? 0.4 : 1)), { capA: 1, capB: 1, n: 6, seg: 16 });
          geo.scale(0.84, 1, 0.94);
          this._mesh(geo, f + S + k, null).userData.noPick = true;
          if (k === 3) {
            // fingertip pad and nail on the back of the finger
            this._mesh(ellipsoid(r1 * 0.12, lenK * 0.3, r1 * 0.62, 12, 8), f + S + k, [sg * r1 * 0.7 * 0.84, -lenK * 0.7, 0]);
          }
        }
      });
      {
        const re = upperR(1) * armK;
        this._mesh(ellipsoid(re * 0.5, re * 0.6, re * 0.42, 14, 10), 'elbow' + S, [0, 0.004 * s, -re * 0.82]);
      }
      // legs
      {
        // the top of the thigh is part of the torso surface; this tube only carries the thigh from there to the knee
        const tg = limbGeometry(d.thigh, (t) => thighR(t) * thighK, { seg: 48, n: 40, mod: thighModF(sg), capA: 0.6 });
        const tp = tg.attributes.position, ix = tg.index.array, keep = [];
        for (let q = 0; q < ix.length; q += 3) {
          if (Math.max(tp.getY(ix[q]), tp.getY(ix[q + 1]), tp.getY(ix[q + 2])) > -0.44 * d.thigh) continue;
          keep.push(ix[q], ix[q + 1], ix[q + 2]);
        }
        tg.setIndex(keep);
        this._mesh(tg, 'hip' + S);
      }
      this._mesh(ellipsoid(thighR(1) * thighK * 0.97, thighR(1) * thighK * 0.97, thighR(1) * thighK * 0.97, 48, 32), 'knee' + S);
      this._mesh(limbGeometry(d.shin, (t) => shinR(t) * calfK, { seg: 44, n: 28, mod: shinModF(sg) }), 'knee' + S);
      {
        const rk = thighR(1) * thighK;
        this._mesh(ellipsoid(rk * 0.36, rk * 0.44, rk * 0.16, 20, 14), 'knee' + S, [0, 0.002 * s, rk * 0.92]);
      }
      const fs = p.foot * d.thin;
      this._mesh(ellipsoid(shinR(1) * calfK * 1.06, shinR(1) * calfK * 1.0, shinR(1) * calfK * 0.84, 32, 22), 'ankle' + S);
      {
        // malleoli: inner ankle bone sits higher, outer one lower and a little behind
        const ra = shinR(1) * calfK;
        this._mesh(ellipsoid(ra * 0.2, ra * 0.36, ra * 0.34, 16, 12), 'ankle' + S, [-sg * ra * 0.95, 0.008 * s, -ra * 0.02]);
        this._mesh(ellipsoid(ra * 0.2, ra * 0.32, ra * 0.32, 16, 12), 'ankle' + S, [sg * ra * 0.95, -0.004 * s, -ra * 0.1]);
      }
      {
        // foot: heel, raised arch, instep, ball (lofted along its length, then laid along +z)
        const fz = (z, w, below, above, dn = 0) => ({ y: z * fs * s, rx: w * fs * s, zf: below * s, zb: above * s, zc: dn * s });
        const foot = [fz(-0.066, 0.026, 0.032, 0.030), fz(-0.05, 0.034, 0.036, 0.036), fz(-0.02, 0.037, 0.027, 0.046), fz(0.02, 0.040, 0.021, 0.045), fz(0.06, 0.046, 0.029, 0.031), fz(0.10, 0.050, 0.032, 0.021), fz(0.122, 0.047, 0.026, 0.013, 0.003), fz(0.142, 0.040, 0.018, 0.007, 0.012)];
        const fg = loftGeometry(foot, { seg: 28, ext0: 0.012 * s, ext1: 0.018 * s, capN: 5 });
        fg.rotateX(Math.PI / 2);
        this._mesh(fg, 'ankle' + S, [0, -0.038 * s, 0]);
        this._mesh(ellipsoid(0.023 * fs * s, 0.021 * s, 0.026 * fs * s, 20, 14), 'ankle' + S, [0, -0.049 * s, -0.036 * fs * s]);
      }
      {
        // five toes: big toe on the inner side, then 2nd..5th shorter and thinner
        const TOES = [[-0.030, 0.040, 0.0105], [-0.0125, 0.038, 0.0078], [0.003, 0.033, 0.0070], [0.0165, 0.029, 0.0064], [0.029, 0.024, 0.0060]];
        for (const [tx, tl, tr] of TOES) {
          const r = tr * 1.2 * fs * s, len = tl * 1.35 * fs * s;
          const tg = limbGeometry(len, (t) => lerp(r, r * 0.82, t) * (1 + 0.06 * Math.sin(Math.PI * t)), { capA: 0.8, capB: 0.95, n: 5, seg: 12 });
          tg.scale(1, 0.82, 1);
          tg.rotateX(-Math.PI / 2);
          this._mesh(tg, 'toe' + S, [sg * tx * fs * s, -0.0125 * s, -0.012 * fs * s]).userData.noPick = true;
        }
      }
      // ground samples
      const at = (name, x, y, z, r) => this.samples.push({ obj: this.j[name], off: new THREE.Vector3(x, y, z), r });
      at('ankle' + S, 0, -0.07 * s, 0.06 * fs * s, 0.0);
      at('ankle' + S, 0, -0.07 * s, -0.04 * fs * s, 0.0);
      at('toe' + S, 0, -0.022 * s, 0.07 * fs * s, 0.0);
      at('knee' + S, 0, 0, 0.0, thighR(1) * thighK);
      at('hip' + S, 0, 0, 0, thighR(0) * thighK);
      at('elbow' + S, 0, 0, 0, upperR(1) * armK);
      at('wrist' + S, 0, -d.palm, 0, 0.012 * hsz);
      at('wrist' + S, 0, -d.palm - 0.07 * hsz * s, 0, 0.008);
      at('shoulder' + S, 0, 0, 0, upperR(0) * armK);
    }
    at0(this, 'head', 0, hd.cy + hd.ry, 0, 0);
    at0(this, 'hips', 0, -0.1 * u, -0.06 * u, 0.02);
    at0(this, 'hips', 0, -0.05 * u, -prof(-0.05 * u).zb, 0.0);
    for (const m of this.meshes) if (m.userData.noPick) m.userData.figure = this;
  }

  _buildHair() {
    if (this.hairGroup) {
      this.hairGroup.parent && this.hairGroup.parent.remove(this.hairGroup);
      this.hairGroup.traverse((o) => o.geometry && o.geometry.dispose());
    }
    const g = new THREE.Group();
    this.hairGroup = g;
    const style = this.hair.style;
    if (style !== 'none') buildHairMeshes(g, style, this.d.head, this.hairMat);
    g.traverse((o) => {
      if (o.isMesh) { o.castShadow = true; o.userData.figure = this; o.userData.noPick = false; }
    });
    this.j.head.add(g);
  }

  // ----- handles -----
  createHandles() {
    for (const h of Object.values(this.handles)) h.parent && h.parent.remove(h);
    this.handles = {};
    const mk = (name, type, color) => {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(1, 14, 10),
        new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9 })
      );
      m.renderOrder = 999;
      m.userData = { handle: name, type, base: this.defs[name].base, figure: this, color, finger: /thumb|index|middle|ring|pinky/.test(name) };
      m.visible = false;
      this.j[name].add(m);
      this.handles[name] = m;
    };
    const main = [
      ['hips', 'root', 0x4cd964], ['spine', 'rotate', 0xffd60a], ['chest', 'rotate', 0xffd60a],
      ['neck', 'rotate', 0xffd60a], ['head', 'rotate', 0xffd60a],
    ];
    for (const [n, t, c] of main) mk(n, t, c);
    for (const S of ['L', 'R']) {
      mk('clav' + S, 'rotate', 0xffd60a);
      mk('shoulder' + S, 'rotate', 0xffd60a);
      mk('elbow' + S, 'hinge', 0xff9f0a);
      mk('wrist' + S, 'ik', 0x32d2ff);
      mk('hip' + S, 'rotate', 0xffd60a);
      mk('knee' + S, 'hinge', 0xff9f0a);
      mk('ankle' + S, 'ik', 0x32d2ff);
      mk('toe' + S, 'hinge', 0xff9f0a);
      for (const [f] of FINGERS) for (let k = 1; k <= 3; k++) mk(f + S + k, 'hinge', 0xff9f0a);
    }
    this.updateHandlePositions();
    this.setHandlesVisible(!!this._handlesOn, !!this._fingersOn, this._fingerSide || 'B');
  }

  updateHandlePositions() {
    const d = this.d;
    if (!d) return;
    const childOf = {
      elbowL: 'wristL', elbowR: 'wristR', kneeL: 'ankleL', kneeR: 'ankleR',
    };
    for (const [name, h] of Object.entries(this.handles)) {
      const def = this.defs[name];
      let p = [0, 0, 0];
      if (childOf[name]) {
        const o = this.defs[childOf[name]].off(d);
        p = [o[0] * 0.5, o[1] * 0.5, o[2] * 0.5];
      } else if (def.base === 'f1' || def.base === 't1') {
        const o = this.defs[name.slice(0, -1) + '2'].off(d);
        p = [o[0] * 0.5, o[1] * 0.5, o[2] * 0.5];
      } else if (def.base === 'f2' || def.base === 't2') {
        const o = this.defs[name.slice(0, -1) + '3'].off(d);
        p = [o[0] * 0.5, o[1] * 0.5, o[2] * 0.5];
      } else if (def.base === 'f3' || def.base === 't3') {
        const fi = FINGERS.find((f) => name.startsWith(f[0]));
        p = [0, -fi[2][2] * d.hs * d.s * 0.5, 0];
      } else if (def.base === 'toe') {
        p = [0, 0, 0.03 * d.s];
      } else if (name === 'hips') p = [0, 0.01 * d.s, 0];
      else if (name === 'spine') p = [0, d.spine * 0.5, 0];
      else if (name === 'chest') p = [0, d.chest * 0.45, 0];
      else if (name === 'head') p = [0, d.head.cy, 0];
      h.position.set(p[0], p[1], p[2]);
      h.userData.baseR = (h.userData.finger ? 0.006 : name === 'hips' ? 0.03 : 0.022) * d.s;
    }
  }

  setHandlesVisible(on, fingers = false, side = 'B') {
    this._handlesOn = on;
    this._fingersOn = fingers;
    this._fingerSide = side;
    for (const [name, h] of Object.entries(this.handles)) {
      if (!on || Figure.hideDots) { h.visible = false; continue; }
      if (h.userData.finger) h.visible = fingers && (side === 'B' || name[name.length - 2] === side);
      else h.visible = !fingers || h.userData.base === 'wrist';
    }
  }

  refreshHandleScale(camera, selectedName) {
    if (!this._handlesOn) return;
    const wp = new THREE.Vector3();
    const ws = new THREE.Vector3();
    this.group.getWorldScale(ws);
    for (const h of Object.values(this.handles)) {
      if (!h.visible) continue;
      h.getWorldPosition(wp);
      const dist = camera.position.distanceTo(wp);
      const r = dist * (h.userData.finger ? 0.0075 : 0.0165);
      h.scale.setScalar(r / (ws.x || 1));
      h.material.color.setHex(h.userData.handle === selectedName ? 0xff375f : h.userData.color);
    }
  }

  dispose() {
    this._clearMeshes();
    this.skin.dispose();
    this.hairMat.dispose();
  }

  getState() {
    return {
      id: this.id, name: this.name, charId: this.charId, color: this.color, params: { ...this.params },
      hair: { ...this.hair }, marker: this.marker,
      joints: this.getJoints(),
      pos: this.group.position.toArray().map((v) => Math.round(v * 1000) / 1000),
      rotY: Math.round(this.group.rotation.y * 1000) / 1000,
    };
  }
}

function at0(fig, name, x, y, z, r) {
  fig.samples.push({ obj: fig.j[name], off: new THREE.Vector3(x, y, z), r });
}

// ---------- hair ----------
// A shell that follows the head surface, cut by a tilted plane (higher hairline in front, lower at the nape).
function hairShell(hd, scale, slope, off) {
  const g = headGeometry(hd.rx * scale, hd.ry * scale, hd.rz * scale, 90, 96);
  const pos = g.attributes.position;
  const cut = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    cut[i] = pos.getY(i) / (hd.ry * scale) - slope * (pos.getZ(i) / (hd.rz * scale)) - off;
  }
  g.setAttribute('aCut', new THREE.BufferAttribute(cut, 1));
  g.translate(0, hd.cy, 0);
  return g;
}
function addMesh(group, geo, mat, x = 0, y = 0, z = 0, rot) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  group.add(m);
  return m;
}
export function buildHairMeshes(g, style, hd, mat) {
  const { rx, ry, rz, cy } = hd;
  const cap = (scale, slope = 0.55, off = -0.02) => addMesh(g, hairShell(hd, scale, slope, off), mat);
  // flowing hair curtain around the back and sides: bulges slightly, curls in at an uneven, wavy hem
  const skirt = (h, rTop, rBot, yTop) => {
    const NU = 44, NV = 16, a0 = 0.2 * Math.PI, a1 = 1.8 * Math.PI;
    const pos = [], idx = [];
    for (let i = 0; i <= NU; i++) {
      const phi = lerp(a0, a1, i / NU);
      const back = (1 - Math.cos(phi)) / 2; // 0 front .. 1 back
      const L = h * (lerp(0.4, 1.0, Math.pow(back, 0.6)) + 0.035 * Math.sin(phi * 7 + 1));
      for (let k = 0; k <= NV; k++) {
        const t = k / NV;
        let r = lerp(rTop, rBot, Math.pow(t, 0.8)) * (1 + 0.07 * Math.sin(Math.PI * Math.min(1, t * 1.15)));
        if (t > 0.8) r *= 1 - 0.1 * Math.pow((t - 0.8) / 0.2, 2);
        pos.push(Math.sin(phi) * r, yTop - t * L, Math.cos(phi) * r * (rz / rx));
      }
    }
    for (let i = 0; i < NU; i++) for (let k = 0; k < NV; k++) {
      const a = i * (NV + 1) + k, b = a + 1, c = a + NV + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return addMesh(g, geo, mat);
  };
  // smooth tapered tube along a curve (ponytail, twin tails)
  const tube = (pts, rFn) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    const SEG = 30, RAD = 12;
    const geo = new THREE.TubeGeometry(curve, SEG, 1, RAD, false);
    const pa = geo.attributes.position;
    const c = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i <= SEG; i++) {
      curve.getPointAt(i / SEG, c);
      const r = rFn(i / SEG);
      for (let j = 0; j <= RAD; j++) {
        const id = i * (RAD + 1) + j;
        v.fromBufferAttribute(pa, id).sub(c).multiplyScalar(r).add(c);
        pa.setXYZ(id, v.x, v.y, v.z);
      }
    }
    geo.computeVertexNormals();
    addMesh(g, geo, mat);
    const e = pts[pts.length - 1];
    addMesh(g, ellipsoid(rFn(1), rFn(1) * 1.2, rFn(1), 12, 8), mat, e[0], e[1], e[2]);
  };
  const blob = (x, y, z, r, sy = 1) => addMesh(g, ellipsoid(r, r * sy, r, 14, 10), mat, x, y, z);
  switch (style) {
    case 'short':
      cap(1.07);
      break;
    case 'bob':
      cap(1.07);
      skirt(ry * 1.15, rx * 1.1, rx * 1.12, cy + ry * 0.32);
      break;
    case 'long':
      cap(1.07);
      skirt(ry * 3.4, rx * 1.1, rx * 1.28, cy + ry * 0.32);
      break;
    case 'ponytail':
      cap(1.07);
      tube([[0, cy + ry * 0.6, -rz * 0.95], [0, cy + ry * 0.62, -rz * 1.45], [0, cy + ry * 0.15, -rz * 1.95], [0, cy - ry * 0.8, -rz * 2.0], [0, cy - ry * 1.7, -rz * 1.65]],
        (t) => rx * (0.1 + 0.24 * Math.pow(1 - t, 0.8)) * (1 + 0.3 * Math.sin(Math.PI * Math.min(1, t * 1.3))));
      break;
    case 'twintails':
      cap(1.07);
      for (const sg of [1, -1]) {
        tube([[sg * rx * 0.85, cy + ry * 0.5, -rz * 0.2], [sg * rx * 1.45, cy + ry * 0.4, -rz * 0.25], [sg * rx * 1.95, cy - ry * 0.4, -rz * 0.1], [sg * rx * 1.85, cy - ry * 1.5, 0], [sg * rx * 1.6, cy - ry * 2.5, -rz * 0.15]],
          (t) => rx * (0.08 + 0.2 * Math.pow(1 - t, 0.8)) * (1 + 0.3 * Math.sin(Math.PI * Math.min(1, t * 1.3))));
      }
      break;
    case 'bun':
      cap(1.07);
      blob(0, cy + ry * 1.1, -rz * 0.1, rx * 0.55);
      break;
    case 'spiky': {
      cap(1.06);
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 14; i++) {
        const th = Math.acos(1 - rnd() * 0.8);
        const ph = rnd() * Math.PI * 2;
        const n = new THREE.Vector3(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph));
        const cone = new THREE.ConeGeometry(rx * 0.24, ry * 0.8, 8);
        const m = addMesh(g, cone, mat, n.x * rx * 1.04, cy + n.y * ry * 1.04, n.z * rz * 1.04);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
        m.translateY(ry * 0.3);
      }
      break;
    }
    case 'curly': {
      cap(1.08, 0.35, -0.1);
      const N = 54;
      for (let i = 0; i < N; i++) {
        const u = (i + 0.5) / N;
        const th = Math.acos(1 - u * 1.55); // from the crown down to below ear level
        const ph = i * 2.399963;
        const nx = Math.sin(th) * Math.sin(ph), ny = Math.cos(th), nz = Math.sin(th) * Math.cos(ph);
        if (nz > 0.35 && ny < 0.75) continue; // keep the face clear
        const rr = rx * (0.27 + 0.05 * Math.sin(i * 1.7));
        blob(nx * rx * 1.05, cy + ny * ry * 1.02, nz * rz * 1.05, rr, 0.95);
      }
      break;
    }
    default:
      break;
  }
}
Figure.hideDots = false;
