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

// Surface nets: build one smooth closed mesh from a signed distance function sampled on a grid.
// rowFn(j) returns f(x, z) for grid row j (y = y0 + j*h) so per-height work is done once per row;
// grad(x, y, z) returns an (unnormalised) gradient used for smooth normals.
export function surfaceNets(rowFn, grad, x0, y0, z0, h, nx, ny, nz) {
  // narrow band: sample a coarse grid first and evaluate the exact function only near the surface
  const S = 3, cx = Math.ceil((nx - 1) / S) + 1, cy = Math.ceil((ny - 1) / S) + 1, cz = Math.ceil((nz - 1) / S) + 1;
  const CV = new Float32Array(cx * cy * cz);
  for (let J = 0; J < cy; J++) {
    const f = rowFn(J * S);
    for (let K = 0; K < cz; K++) for (let I = 0; I < cx; I++) CV[I + cx * (J + cy * K)] = f(x0 + I * S * h, z0 + K * S * h);
  }
  const band = S * h * 1.9;
  const V = new Float32Array(nx * ny * nz);
  const far = new Uint8Array(nx * ny * nz);
  for (let j = 0; j < ny; j++) {
    let f = null;
    const J = Math.min(Math.floor(j / S), cy - 2), fy = j / S - J;
    for (let k = 0; k < nz; k++) {
      const z = z0 + k * h, K = Math.min(Math.floor(k / S), cz - 2), fz = k / S - K;
      for (let i = 0; i < nx; i++) {
        const I = Math.min(Math.floor(i / S), cx - 2), fx = i / S - I;
        const o = I + cx * (J + cy * K);
        const c000 = CV[o], c100 = CV[o + 1], c010 = CV[o + cx], c110 = CV[o + cx + 1];
        const c001 = CV[o + cx * cy], c101 = CV[o + cx * cy + 1], c011 = CV[o + cx * cy + cx], c111 = CV[o + cx * cy + cx + 1];
        const mn = Math.min(Math.abs(c000), Math.abs(c100), Math.abs(c010), Math.abs(c110), Math.abs(c001), Math.abs(c101), Math.abs(c011), Math.abs(c111));
        const same = (c000 < 0) === (c111 < 0) && (c000 < 0) === (c100 < 0) && (c000 < 0) === (c010 < 0) && (c000 < 0) === (c110 < 0)
          && (c000 < 0) === (c001 < 0) && (c000 < 0) === (c101 < 0) && (c000 < 0) === (c011 < 0);
        if (same && mn > band) {
          const a0 = c000 + (c100 - c000) * fx, a1 = c010 + (c110 - c010) * fx, a2 = c001 + (c101 - c001) * fx, a3 = c011 + (c111 - c011) * fx;
          const b0 = a0 + (a1 - a0) * fy, b1 = a2 + (a3 - a2) * fy;
          V[i + nx * (j + ny * k)] = b0 + (b1 - b0) * fz;
          far[i + nx * (j + ny * k)] = 1;
        } else {
          if (!f) f = rowFn(j);
          V[i + nx * (j + ny * k)] = f(x0 + i * h, z);
        }
      }
    }
  }
  const at = (i, j, k) => V[i + nx * (j + ny * k)];
  const cid = (i, j, k) => i + (nx - 1) * (j + (ny - 1) * k);
  const vix = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const pos = [];
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const p0 = i + nx * (j + ny * k);
    if (far[p0] && far[p0 + 1 + nx + nx * ny]) continue;
    let inside = 0;
    for (let c = 0; c < 8; c++) { cv[c] = at(i + C[c][0], j + C[c][1], k + C[c][2]); if (cv[c] < 0) inside++; }
    if (inside === 0 || inside === 8) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of E) {
      const va = cv[a], vb = cv[b];
      if ((va < 0) === (vb < 0)) continue;
      const t = va / (va - vb);
      sx += C[a][0] + (C[b][0] - C[a][0]) * t; sy += C[a][1] + (C[b][1] - C[a][1]) * t; sz += C[a][2] + (C[b][2] - C[a][2]) * t;
      n++;
    }
    vix[cid(i, j, k)] = pos.length / 3;
    pos.push(x0 + (i + sx / n) * h, y0 + (j + sy / n) * h, z0 + (k + sz / n) * h);
  }
  const idx = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
  };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (far[i + nx * (j + ny * k)]) continue;
    const v0 = at(i, j, k) < 0;
    if (i < nx - 1 && j > 0 && k > 0 && j < ny - 1 && k < nz - 1 && v0 !== (at(i + 1, j, k) < 0))
      quad(vix[cid(i, j - 1, k - 1)], vix[cid(i, j, k - 1)], vix[cid(i, j, k)], vix[cid(i, j - 1, k)], !v0);
    if (j < ny - 1 && k > 0 && i > 0 && k < nz - 1 && i < nx - 1 && v0 !== (at(i, j + 1, k) < 0))
      quad(vix[cid(i - 1, j, k - 1)], vix[cid(i - 1, j, k)], vix[cid(i, j, k)], vix[cid(i, j, k - 1)], !v0);
    if (k < nz - 1 && i > 0 && j > 0 && i < nx - 1 && j < ny - 1 && v0 !== (at(i, j, k + 1) < 0))
      quad(vix[cid(i - 1, j - 1, k)], vix[cid(i, j - 1, k)], vix[cid(i, j, k)], vix[cid(i - 1, j, k)], !v0);
  }
  // make the winding agree with the outward gradient
  const P = pos;
  let agree = 0;
  for (let t = 0; t < idx.length; t += 3 * 37) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const g = grad(P[a], P[a + 1], P[a + 2]);
    agree += (uy * vz - uz * vy) * g[0] + (uz * vx - ux * vz) * g[1] + (ux * vy - uy * vx) * g[2];
  }
  if (agree < 0) for (let t = 0; t < idx.length; t += 3) { const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s; }
  const nrm = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) {
    const g = grad(pos[i], pos[i + 1], pos[i + 2]);
    const l = Math.hypot(g[0], g[1], g[2]) || 1;
    nrm[i] = g[0] / l; nrm[i + 1] = g[1] / l; nrm[i + 2] = g[2] / l;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setIndex(idx);
  return geo;
}
