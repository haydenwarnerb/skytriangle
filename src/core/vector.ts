/** Small 3D vector and quaternion helpers. No dependencies. */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Unit quaternion describing a rotation. */
export interface Quat {
  w: number;
  x: number;
  y: number;
  z: number;
}

export const DEG = Math.PI / 180;

export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

export const length = (v: Vec3): number => Math.sqrt(dot(v, v));

export const scale = (v: Vec3, k: number): Vec3 => ({ x: v.x * k, y: v.y * k, z: v.z * k });

export const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });

export const subtract = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });

export const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});

/** Returns the unit vector, or null when the input is too short to have a direction. */
export function normalize(v: Vec3): Vec3 | null {
  const len = length(v);
  return len > 1e-9 ? scale(v, 1 / len) : null;
}

export function multiply(a: Quat, b: Quat): Quat {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}

export const conjugate = (q: Quat): Quat => ({ w: q.w, x: -q.x, y: -q.y, z: -q.z });

export function normalizeQuat(q: Quat): Quat {
  const len = Math.sqrt(q.w * q.w + q.x * q.x + q.y * q.y + q.z * q.z);
  return { w: q.w / len, x: q.x / len, y: q.y / len, z: q.z / len };
}

/** Rotation of `angle` radians around a unit `axis`, counter-clockwise when the axis points at you. */
export function fromAxisAngle(axis: Vec3, angle: number): Quat {
  const s = Math.sin(angle / 2);
  return { w: Math.cos(angle / 2), x: axis.x * s, y: axis.y * s, z: axis.z * s };
}

/** Rotates a vector by a unit quaternion. */
export function rotate(q: Quat, v: Vec3): Vec3 {
  const u = { x: q.x, y: q.y, z: q.z };
  const t = scale(cross(u, v), 2);
  const c = cross(u, t);
  return { x: v.x + q.w * t.x + c.x, y: v.y + q.w * t.y + c.y, z: v.z + q.w * t.z + c.z };
}

/** Quaternion for the rotation matrix whose rows are the given orthonormal vectors. */
export function fromMatrixRows(r0: Vec3, r1: Vec3, r2: Vec3): Quat {
  const trace = r0.x + r1.y + r2.z;
  let q: Quat;
  if (trace > 0) {
    const s = 2 * Math.sqrt(trace + 1);
    q = { w: s / 4, x: (r2.y - r1.z) / s, y: (r0.z - r2.x) / s, z: (r1.x - r0.y) / s };
  } else if (r0.x > r1.y && r0.x > r2.z) {
    const s = 2 * Math.sqrt(1 + r0.x - r1.y - r2.z);
    q = { w: (r2.y - r1.z) / s, x: s / 4, y: (r0.y + r1.x) / s, z: (r0.z + r2.x) / s };
  } else if (r1.y > r2.z) {
    const s = 2 * Math.sqrt(1 + r1.y - r0.x - r2.z);
    q = { w: (r0.z - r2.x) / s, x: (r0.y + r1.x) / s, y: s / 4, z: (r1.z + r2.y) / s };
  } else {
    const s = 2 * Math.sqrt(1 + r2.z - r0.x - r1.y);
    q = { w: (r1.x - r0.y) / s, x: (r0.z + r2.x) / s, y: (r1.z + r2.y) / s, z: s / 4 };
  }
  return normalizeQuat(q);
}
