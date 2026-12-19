import * as THREE from 'three';

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Smooth 1D curve through control points [[t, v], ...] (t ascending).
export function smoothCurve(pts) {
  const n = pts.length;
  const m = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    m[i] = (b[1] - a[1]) / (b[0] - a[0] || 1);
  }
  return (t) => {
    if (t <= pts[0][0]) return pts[0][1];
    if (t >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0;
    while (t > pts[i + 1][0]) i++;
    const t0 = pts[i][0];
    const h = pts[i + 1][0] - t0;
    const u = (t - t0) / h;
    const u2 = u * u;
    const u3 = u2 * u;
    return (
      (2 * u3 - 3 * u2 + 1) * pts[i][1] +
      (u3 - 2 * u2 + u) * h * m[i] +
      (-2 * u3 + 3 * u2) * pts[i + 1][1] +
      (u3 - u2) * h * m[i + 1]
    );
  };
}

// Tube along -Y (or +Y when up) with radius function rf(t), t in [0,1], rounded ends.
export function limbGeometry(len, rf, { up = false, capA = 0.9, capB = 0.9, n = 10, seg = 18, mod = null } = {}) {
  const sgn = up ? 1 : -1;
  const pts = [];
  const rA = rf(0);
  const rB = rf(1);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.max(rA * Math.sin(a), 1e-5), -sgn * rA * capA * Math.cos(a)));
  }
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push(new THREE.Vector2(Math.max(rf(t), 1e-5), sgn * len * t));
  }
  for (let k = 3; k >= 0; k--) {
    const a = (k / 4) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.max(rB * Math.sin(a), 1e-5), sgn * len + sgn * rB * capB * Math.cos(a)));
  }
  if (pts[0].y > pts[pts.length - 1].y) pts.reverse();
  const geo = new THREE.LatheGeometry(pts, seg);
  if (mod) {
    // mod(t, c, s): radius multiplier along the limb (t 0..1), c = front(+z)/back(-z), s = sideways
    const pa = geo.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), z = pa.getZ(i);
      const r = Math.hypot(x, z);
      if (r < 1e-6) continue;
      const t = clamp(Math.abs(pa.getY(i)) / len, 0, 1);
      const m = mod(t, z / r, x / r);
      pa.setX(i, x * m);
      pa.setZ(i, z * m);
    }
    geo.computeVertexNormals();
    // computeVertexNormals leaves a crease at the lathe seam: weld the normals there
    const na = geo.attributes.normal;
    const np = pts.length;
    for (let j = 0; j < np; j++) {
      const a = j, b = seg * np + j;
      const x = na.getX(a) + na.getX(b), y = na.getY(a) + na.getY(b), z = na.getZ(a) + na.getZ(b);
      const l = Math.hypot(x, y, z) || 1;
      na.setXYZ(a, x / l, y / l, z / l);
      na.setXYZ(b, x / l, y / l, z / l);
    }
  }
  return geo;
}

export function ellipsoid(rx, ry, rz, ws = 20, hs = 14) {
  const g = new THREE.SphereGeometry(1, ws, hs);
  g.scale(rx, ry, rz);
  return g;
}

// Egg shaped head (lathe, wider at the cranium than at the chin).
export function headGeometry(rx, ry, rz, N = 20, segs = 28) {
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const a = -Math.PI / 2 + (i / N) * Math.PI;
    const u = Math.sin(a);
    const base = Math.cos(a);
    const taper = (1 + 0.07 * u) * (1 - 0.14 * Math.max(0, -u) * Math.max(0, -u));
    pts.push(new THREE.Vector2(Math.max(rx * base * taper, 1e-5), ry * u));
  }
  const g = new THREE.LatheGeometry(pts, segs);
  g.scale(1, 1, rz / rx);
  return g;
}

// Torso loft: sections [{y, rx, zf, zb}] ascending in y. Cross sections are smooth
// ellipse-like rings with different front/back depth. Ends are rounded (poles).
export function loftGeometry(secs, { seg = 52, ext0 = 0.04, ext1 = 0.04, capN = 6 } = {}) {
  const rings = [];
  const first = secs[0];
  const last = secs[secs.length - 1];
  const ringAt = (y, s, sc) => ({ y, rx: s.rx * sc, zf: s.zf * sc, zb: s.zb * sc, zc: s.zc || 0 });
  for (let k = 1; k <= capN; k++) {
    const a = (k / (capN + 1)) * (Math.PI / 2);
    rings.push(ringAt(first.y - ext0 * Math.cos(a), first, Math.sin(a)));
  }
  for (const s of secs) rings.push({ y: s.y, rx: s.rx, zf: s.zf, zb: s.zb, zc: s.zc || 0 });
  for (let k = capN; k >= 1; k--) {
    const a = (k / (capN + 1)) * (Math.PI / 2);
    rings.push(ringAt(last.y + ext1 * Math.cos(a), last, Math.sin(a)));
  }
  const pos = [];
  pos.push(0, first.y - ext0, first.zc || 0);
  for (const r of rings) {
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const c = Math.cos(a);
      const z = c * ((r.zf + r.zb) / 2 + ((r.zf - r.zb) / 2) * c);
      pos.push(r.rx * Math.sin(a), r.y, r.zc + z);
    }
  }
  pos.push(0, last.y + ext1, last.zc || 0);
  const R = rings.length;
  const idx = [];
  const topPole = 1 + R * seg;
  const v = (r, j) => 1 + r * seg + (j % seg);
  for (let j = 0; j < seg; j++) idx.push(0, v(0, j + 1), v(0, j));
  for (let r = 0; r < R - 1; r++) {
    for (let j = 0; j < seg; j++) {
      const a = v(r, j), b = v(r, j + 1), c = v(r + 1, j), d = v(r + 1, j + 1);
      idx.push(a, b, c, b, d, c);
    }
  }
  for (let j = 0; j < seg; j++) idx.push(topPole, v(R - 1, j), v(R - 1, j + 1));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  // make sure faces point outward
  const mid = Math.floor(R / 2);
  const ia = v(mid, 0), ib = v(mid, 1), ic = v(mid + 1, 0);
  const A = new THREE.Vector3().fromArray(pos, ia * 3);
  const B = new THREE.Vector3().fromArray(pos, ib * 3);
  const C = new THREE.Vector3().fromArray(pos, ic * 3);
  const nrm = new THREE.Vector3().crossVectors(B.clone().sub(A), C.clone().sub(A));
  if (nrm.dot(new THREE.Vector3(A.x, 0, A.z - (rings[mid].zc || 0))) < 0) {
    const ix = g.getIndex();
    for (let i = 0; i < ix.count; i += 3) {
      const t = ix.getX(i + 1);
      ix.setX(i + 1, ix.getX(i + 2));
      ix.setX(i + 2, t);
    }
  }
  g.computeVertexNormals();
  return g;
}

// Grow ellipsoid forms out of a surface as a smooth union: each vertex moves along its normal
// to the exit point of any form it lies inside, with a soft fillet (k) where the form meets the surface.
// forms: [{c:[x,y,z], r:[a,b,c], rot:[x,y,z] euler, k, kLow (fillet below the form's centre)}]
export function sculptUnion(geo, forms) {
  if (!forms.length) return geo;
  geo.computeVertexNormals();
  const P = geo.attributes.position, N = geo.attributes.normal;
  const fs = forms.map((f) => ({
    c: new THREE.Vector3(...f.c), r: new THREE.Vector3(...f.r), k: f.k, kLow: f.kLow ?? f.k,
    qi: new THREE.Quaternion().setFromEuler(new THREE.Euler(...(f.rot || [0, 0, 0]))).invert(),
    rmin: Math.min(...f.r),
  }));
  const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };
  const p = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Vector3(), m = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    p.fromBufferAttribute(P, i);
    n.fromBufferAttribute(N, i);
    let D = 0;
    for (const f of fs) {
      q.copy(p).sub(f.c).applyQuaternion(f.qi).divide(f.r);
      const qq = q.lengthSq();
      if (qq > 9) continue;
      let h;
      if (qq < 1) {
        m.copy(n).applyQuaternion(f.qi).divide(f.r);
        const mm = m.lengthSq(), qm = q.dot(m);
        h = (-qm + Math.sqrt(Math.max(0, qm * qm - mm * (qq - 1)))) / mm;
      } else h = -(Math.sqrt(qq) - 1) * f.rmin;
      const tk = Math.min(1, Math.max(0, (q.y + 0.7) / 1.4)), kk = f.kLow + (f.k - f.kLow) * tk * tk * (3 - 2 * tk);
      D = smax(D, h, kk);
    }
    if (D > 0) P.setXYZ(i, p.x + n.x * D, p.y + n.y * D, p.z + n.z * D);
  }
  geo.computeVertexNormals();
  return geo;
}
