import * as THREE from 'three';

const X = new THREE.Vector3(1, 0, 0);
const DOWN = new THREE.Vector3(0, -1, 0);

// Analytic two-bone IK for an arm (shoulder, elbow, wrist) or a leg (hip, knee, ankle).
// The elbow/knee is a pure hinge; the wrist/ankle keeps its world orientation.
export function solveTwoBone(fig, limb, S, target) {
  const names = limb === 'arm'
    ? ['shoulder' + S, 'elbow' + S, 'wrist' + S]
    : ['hip' + S, 'knee' + S, 'ankle' + S];
  const [A, B, C] = names.map((n) => fig.j[n]);
  const d = fig.d;
  const L1 = limb === 'arm' ? d.upperArm : d.thigh;
  const L2 = limb === 'arm' ? d.forearm : d.shin;
  fig.group.updateMatrixWorld(true);
  const pA = A.getWorldPosition(new THREE.Vector3());
  const pB = B.getWorldPosition(new THREE.Vector3());
  const pC = C.getWorldPosition(new THREE.Vector3());
  const qC = C.getWorldQuaternion(new THREE.Quaternion());

  const axis = target.clone().sub(pA);
  let dist = axis.length();
  axis.normalize();
  dist = THREE.MathUtils.clamp(dist, Math.abs(L1 - L2) + 1e-3, L1 + L2 - 1e-4);

  // pole: keep the current bend direction
  const cur = pC.clone().sub(pA).normalize();
  const ab = pB.clone().sub(pA);
  let pole = ab.clone().sub(cur.clone().multiplyScalar(ab.dot(cur)));
  if (pole.length() < 1e-3) {
    const gq = fig.group.getWorldQuaternion(new THREE.Quaternion());
    pole = new THREE.Vector3(0, 0, limb === 'arm' ? -1 : 1).applyQuaternion(gq);
  }
  pole.sub(axis.clone().multiplyScalar(pole.dot(axis)));
  if (pole.length() < 1e-4) pole = new THREE.Vector3(0, 1, 0).cross(axis);
  pole.normalize();

  const cosA = THREE.MathUtils.clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
  const angA = Math.acos(cosA);
  const E = pA.clone().add(axis.clone().multiplyScalar(L1 * cosA)).add(pole.clone().multiplyScalar(L1 * Math.sin(angA)));
  const cosB = THREE.MathUtils.clamp((L1 * L1 + L2 * L2 - dist * dist) / (2 * L1 * L2), -1, 1);
  const bend = Math.PI - Math.acos(cosB);
  const bendMax = limb === 'arm' ? (152 * Math.PI) / 180 : (145 * Math.PI) / 180;
  B.quaternion.setFromAxisAngle(X, (limb === 'arm' ? -1 : 1) * Math.min(bend, bendMax));

  const cLocal = DOWN.clone().multiplyScalar(L1).add(DOWN.clone().multiplyScalar(L2).applyQuaternion(B.quaternion));
  const u = E.clone().sub(pA).normalize();
  const q1 = new THREE.Quaternion().setFromUnitVectors(DOWN, u);
  const cAfter = cLocal.clone().applyQuaternion(q1);
  const Tp = axis.clone().multiplyScalar(dist);
  const a = cAfter.clone().sub(u.clone().multiplyScalar(cAfter.dot(u)));
  const b = Tp.clone().sub(u.clone().multiplyScalar(Tp.dot(u)));
  const ang = Math.atan2(u.dot(new THREE.Vector3().crossVectors(a, b)), a.dot(b));
  const q2 = new THREE.Quaternion().setFromAxisAngle(u, ang);
  const worldA = q2.multiply(q1);
  const pq = A.parent.getWorldQuaternion(new THREE.Quaternion());
  A.quaternion.copy(pq.invert().multiply(worldA));
  fig.clampJoint(names[0]);

  fig.group.updateMatrixWorld(true);
  // keep hand / foot orientation in the world
  const bq = B.getWorldQuaternion(new THREE.Quaternion());
  C.quaternion.copy(bq.invert().multiply(qC));
  fig.clampJoint(names[2]);
  fig.group.updateMatrixWorld(true);
}
