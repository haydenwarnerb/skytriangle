/**
 * Works out which way the phone is pointing from its raw motion sensors.
 *
 * The gyroscope is smooth but slowly drifts. Gravity and the compass don't drift
 * but are jumpy. The filter follows the gyroscope from moment to moment and keeps
 * nudging the result toward gravity and the compass.
 *
 * Phone axes, held upright: x = right, y = up, z = out of the screen toward you.
 * World axes: x = east, y = north, z = up.
 */

import {
  conjugate,
  cross,
  dot,
  fromAxisAngle,
  fromMatrixRows,
  length,
  multiply,
  normalize,
  normalizeQuat,
  Quat,
  rotate,
  Vec3,
} from './vector';

export interface MotionSample {
  /** Seconds since the previous sample. */
  dt: number;
  /** Points away from the ground when the phone is still, in g. */
  up: Vec3;
  /** Magnetic field, any unit. Null until the compass has a reading. */
  magnetic: Vec3 | null;
  /** Rotation rate in radians per second. Null on phones with no gyroscope. */
  gyro: Vec3 | null;
}

/** Seconds taken to follow gravity and the compass. Lower is quicker but shakier. */
const WITH_GYRO = { gravity: 1, compass: 2 };
const WITHOUT_GYRO = { gravity: 0.2, compass: 0.4 };

/** Ignore gravity while the phone is being shaken harder than this, in g. */
const MAX_SHAKE = 0.25;
const MAX_STEP_SECONDS = 0.1;
const WORLD_UP: Vec3 = { x: 0, y: 0, z: 1 };

export class OrientationFilter {
  private current: Quat | null = null;
  private age = 0;

  /** Rotation from phone axes to world axes, where north is magnetic north. */
  get orientation(): Quat | null {
    return this.current;
  }

  update({ dt, up, magnetic, gyro }: MotionSample): void {
    if (!this.current) {
      this.current = magnetic && orientationFromSensors(up, magnetic);
      return;
    }
    const step = Math.min(Math.max(dt, 0), MAX_STEP_SECONDS);
    this.age += step;
    const settle = gyro ? WITH_GYRO : WITHOUT_GYRO;

    if (gyro) this.applyGyro(gyro, step);
    if (Math.abs(length(up) - 1) < MAX_SHAKE) this.levelToGravity(up, this.gain(step, settle.gravity));
    if (magnetic) this.turnToNorth(magnetic, this.gain(step, settle.compass));
    this.current = normalizeQuat(this.current);
  }

  /** Corrects quickly at first, then settles to a steady pace. */
  private gain(step: number, seconds: number): number {
    return Math.min(1, step / Math.min(seconds, 0.1 + this.age));
  }

  private applyGyro(gyro: Vec3, step: number): void {
    const axis = normalize(gyro);
    if (axis) this.current = multiply(this.current!, fromAxisAngle(axis, length(gyro) * step));
  }

  private levelToGravity(up: Vec3, gain: number): void {
    const measured = normalize(rotate(this.current!, up));
    if (!measured) return;
    const axis = normalize(cross(measured, WORLD_UP));
    const angle = Math.acos(Math.min(1, Math.max(-1, measured.z)));
    if (axis) this.current = multiply(fromAxisAngle(axis, angle * gain), this.current!);
  }

  private turnToNorth(magnetic: Vec3, gain: number): void {
    const field = rotate(this.current!, magnetic);
    if (Math.hypot(field.x, field.y) < 1e-6) return;
    const error = Math.atan2(field.x, field.y);
    this.current = multiply(fromAxisAngle(WORLD_UP, error * gain), this.current!);
  }
}

/** Orientation from a single gravity and compass reading. */
export function orientationFromSensors(up: Vec3, magnetic: Vec3): Quat | null {
  const upAxis = normalize(up);
  const east = upAxis && normalize(cross(magnetic, upAxis));
  return upAxis && east && fromMatrixRows(east, cross(upAxis, east), upAxis);
}

/** Turns a magnetic-north orientation clockwise by `degrees`, for example by the declination. */
export function turnClockwise(orientation: Quat, degrees: number): Quat {
  return multiply(fromAxisAngle(WORLD_UP, (-degrees * Math.PI) / 180), orientation);
}

/** How far the magnetic field dips below the horizon, in degrees. */
export function magneticDip(orientation: Quat, magnetic: Vec3): number {
  const up = rotate(conjugate(orientation), WORLD_UP);
  const sine = -dot(magnetic, up) / length(magnetic);
  return (Math.asin(Math.min(1, Math.max(-1, sine))) * 180) / Math.PI;
}
