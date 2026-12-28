/**
 * Works out which way the phone is pointing from its raw motion sensors.
 *
 * The gyroscope is smooth but slowly drifts, so the filter follows it from moment to
 * moment and keeps nudging the result toward something that doesn't drift:
 *
 * - On foot, that is gravity and the compass.
 * - In a car, neither works. Braking and turning feel like tilting, and the car's metal
 *   bends the compass. GPS measures how the car really sped up, slowed down and turned.
 *   Comparing that with what the phone felt shows how far off the tilt and heading are.
 *
 * Phone axes, held upright: x = right, y = up, z = out of the screen toward you.
 * World axes: x = east, y = north, z = up.
 */

import { DriveDetector, Fix, velocityOf } from './travel';
import {
  conjugate,
  cross,
  DEG,
  dot,
  fromAxisAngle,
  fromMatrixRows,
  length,
  multiply,
  normalize,
  normalizeQuat,
  Quat,
  rotate,
  scale,
  subtract,
  Vec3,
} from './vector';

export interface MotionSample {
  /** The phone's clock in ms. */
  time: number;
  /** Seconds since the previous sample. */
  dt: number;
  /** Points away from the ground when the phone is still, in g. */
  up: Vec3;
  /** Magnetic field, any unit. Null until the compass has a reading. */
  magnetic: Vec3 | null;
  /** Rotation rate in radians per second. Null on phones with no gyroscope. */
  gyro: Vec3 | null;
}

/** `settling` means driving, but the heading isn't trustworthy yet. */
export type MotionMode = 'onFoot' | 'settling' | 'driving';

/** Seconds taken to follow gravity and the compass. Lower is quicker but shakier. */
const WITH_GYRO = { gravity: 1, compass: 2 };
const WITHOUT_GYRO = { gravity: 0.2, compass: 0.4 };
/** The same for gravity in a car with no GPS, such as in a tunnel. */
const GRAVITY_WITHOUT_GPS = 20;

/** Ignore gravity while the phone is being shaken harder than this, in g. */
const MAX_SHAKE = 0.25;
const MAX_STEP_SECONDS = 0.1;
/** After a longer gap than this, such as switching apps, the phone could be pointing anywhere. */
const MAX_PAUSE_SECONDS = 1;
const WORLD_UP: Vec3 = { x: 0, y: 0, z: 1 };
const NO_TURN: Quat = { w: 1, x: 0, y: 0, z: 0 };
const GRAVITY = 9.81;

/** GPS readings are compared this many seconds apart. Longer gaps are thrown away. */
const COMPARE_SECONDS = 2.5;
const MAX_COMPARE_SECONDS = 5;
const HISTORY_MS = 10_000;

/** Share of the tilt error removed at each comparison. */
const TILT_GAIN = 0.4;
/** Tilt uncertainty, in radians: starting mid-drive, starting from a stop, and the best it gets. */
const TILT_UNSURE = 10 * DEG;
const TILT_FROM_STOP = 2 * DEG;
const TILT_SETTLED = 0.7 * DEG;
/** Typical mismatch between GPS and the motion sensors, in m/s. */
const VELOCITY_NOISE = 0.5;
/** GPS can report a turn this many seconds late. */
const GPS_LAG = 0.5;

/** Heading uncertainty, in radians: on getting into a car, after aligning by hand, and when settled. */
const HEADING_UNSURE = 25 * DEG;
const HEADING_ALIGNED = 2 * DEG;
const HEADING_SETTLED = 6 * DEG;

export class OrientationFilter {
  private current: Quat | null = null;
  private age = 0;

  private readonly detector = new DriveDetector();
  private heading = new HeadingEstimate();
  private tiltError = TILT_UNSURE;
  private lastFix: Fix | null = null;
  /** Everything the phone has felt, added up over time, in world axes. In m/s, gravity included. */
  private felt: Vec3 = { x: 0, y: 0, z: 0 };
  /** Every correction made so far, combined. */
  private corrections: Quat = NO_TURN;
  private history: { time: number; felt: Vec3; corrections: Quat }[] = [];

  /** Rotation from phone axes to world axes, where north is magnetic north. */
  get orientation(): Quat | null {
    return this.current;
  }

  get mode(): MotionMode {
    if (!this.detector.driving) return 'onFoot';
    return this.heading.uncertainty > HEADING_SETTLED ? 'settling' : 'driving';
  }

  /** Call for every reading from the motion sensors. */
  update({ time, dt, up, magnetic, gyro }: MotionSample): void {
    if (dt > MAX_PAUSE_SECONDS) this.restart();
    if (!this.current) {
      this.current = magnetic && orientationFromSensors(up, magnetic);
      return;
    }
    const step = Math.min(Math.max(dt, 0), MAX_STEP_SECONDS);
    this.age += step;
    if (gyro) this.applyGyro(gyro, step);

    // Driving needs a gyroscope to carry the heading between GPS readings.
    if (gyro && this.detector.driving) {
      this.correct(fromAxisAngle(WORLD_UP, this.heading.advance(step)));
      const gpsLost = !this.lastFix || time - this.lastFix.time > MAX_COMPARE_SECONDS * 1000;
      if (gpsLost) this.levelToGravity(up, step / GRAVITY_WITHOUT_GPS);
    } else {
      const settle = gyro ? WITH_GYRO : WITHOUT_GYRO;
      if (Math.abs(length(up) - 1) < MAX_SHAKE) this.levelToGravity(up, this.gain(step, settle.gravity));
      if (magnetic) this.turnToNorth(magnetic, this.gain(step, settle.compass));
    }
    this.remember(time, up, dt);
  }

  /** Call for every GPS reading. `northOffset` is how far true north lies from this filter's north. */
  applyFix(fix: Fix, northOffset: number): void {
    const wasDriving = this.detector.driving;
    const driving = this.detector.update(fix);
    if (driving && !wasDriving) {
      this.heading = new HeadingEstimate();
      this.tiltError = this.undoSince(this.detector.lastStill) ? TILT_FROM_STOP : TILT_UNSURE;
    }
    if (!driving && wasDriving) this.age = 0; // Go straight back to the compass.

    const seconds = this.lastFix ? (fix.time - this.lastFix.time) / 1000 : Infinity;
    if (seconds < COMPARE_SECONDS) return;
    if (driving && seconds <= MAX_COMPARE_SECONDS) this.compare(this.lastFix!, fix, seconds, northOffset);
    this.lastFix = fix;
  }

  /** Call when someone has lined the heading up by eye, or has undone that. Only matters in a car. */
  setAligned(aligned: boolean): void {
    if (aligned) this.heading.trust(HEADING_ALIGNED);
    else this.heading = new HeadingEstimate();
  }

  private restart(): void {
    this.current = null;
    this.age = 0;
    this.heading = new HeadingEstimate();
    this.tiltError = TILT_UNSURE;
    this.history = [];
  }

  /** Corrects tilt and heading from the change in speed and direction between two GPS readings. */
  private compare(from: Fix, to: Fix, seconds: number, northOffset: number): void {
    const before = velocityOf(from);
    const after = velocityOf(to);
    const feltBefore = this.feltAt(from.time);
    const feltAfter = this.feltAt(to.time);
    if (!this.current || !before || !after || !feltBefore || !feltAfter) return;

    const toFilterNorth = fromAxisAngle(WORLD_UP, northOffset * DEG);
    const change = rotate(toFilterNorth, subtract(after, before));
    const expected = { ...change, z: GRAVITY * seconds };
    const felt = subtract(feltAfter, feltBefore);

    // A worse match than the tilt explains usually means GPS is running late, so take a smaller step.
    const tiltBlur = GRAVITY * seconds * this.tiltError;
    const mismatch = length(subtract(felt, expected)) / (1.5 + tiltBlur);
    const tiltGain = TILT_GAIN / (1 + mismatch ** 2);
    const axis = normalize(cross(felt, expected));
    const angle = Math.atan2(length(cross(felt, expected)), dot(felt, expected));
    if (axis) this.correctPast(fromAxisAngle(axis, angle * tiltGain));
    this.tiltError = Math.max(TILT_SETTLED, this.tiltError * (1 - tiltGain));

    // A harder push gives a clearer direction. Steady driving gives none. Leftover tilt blurs it.
    const push = Math.hypot(change.x, change.y);
    if (push < VELOCITY_NOISE || Math.hypot(felt.x, felt.y) < VELOCITY_NOISE) return;
    const turned = velocityTurn(before, after);
    const variance = ((VELOCITY_NOISE + tiltBlur) / push) ** 2 + ((turned / seconds) * GPS_LAG) ** 2;
    const error = Math.atan2(felt.x * change.y - felt.y * change.x, felt.x * change.x + felt.y * change.y);
    this.correctPast(fromAxisAngle(WORLD_UP, this.heading.correct(error, variance)));
  }

  /**
   * Takes back every correction made since `time`. Pulling away feels like tilting back, so the
   * tilt goes wrong between setting off and noticing that this is a car.
   */
  private undoSince(time: number): boolean {
    const before = this.history.find((entry) => entry.time >= time);
    if (!this.current || !before || before === this.history[0]) return false;
    this.correct(multiply(before.corrections, conjugate(this.corrections)));
    this.history = [];
    return true;
  }

  private correct(rotation: Quat): void {
    this.current = normalizeQuat(multiply(rotation, this.current!));
    this.corrections = normalizeQuat(multiply(rotation, this.corrections));
  }

  /** Corrects the orientation, and what was felt while it was wrong. */
  private correctPast(rotation: Quat): void {
    this.correct(rotation);
    this.felt = rotate(rotation, this.felt);
    for (const entry of this.history) entry.felt = rotate(rotation, entry.felt);
  }

  private remember(time: number, up: Vec3, dt: number): void {
    const push = scale(rotate(this.current!, up), GRAVITY * dt);
    this.felt = { x: this.felt.x + push.x, y: this.felt.y + push.y, z: this.felt.z + push.z };
    this.history.push({ time, felt: this.felt, corrections: this.corrections });
    while (time - this.history[0].time > HISTORY_MS) this.history.shift();
  }

  /** The running total at a moment in the last few seconds, or null if it isn't covered. */
  private feltAt(time: number): Vec3 | null {
    const next = this.history.findIndex((entry) => entry.time >= time);
    if (next < 1) return null;
    const a = this.history[next - 1];
    const b = this.history[next];
    if (b.time - a.time > MAX_STEP_SECONDS * 1000) return null;
    const share = (time - a.time) / (b.time - a.time || 1);
    const step = scale(subtract(b.felt, a.felt), share);
    return { x: a.felt.x + step.x, y: a.felt.y + step.y, z: a.felt.z + step.z };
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
    if (axis) this.correct(fromAxisAngle(axis, angle * gain));
  }

  private turnToNorth(magnetic: Vec3, gain: number): void {
    const field = rotate(this.current!, magnetic);
    if (Math.hypot(field.x, field.y) < 1e-6) return;
    const error = Math.atan2(field.x, field.y);
    this.correct(fromAxisAngle(WORLD_UP, error * gain));
  }
}

/**
 * How sure the heading is while driving, and how fast the gyroscope makes it drift.
 * Each correction is weighed against how certain things already are. Angles are in radians.
 */
class HeadingEstimate {
  /** Drift still to cancel, in radians per second. */
  private drift = 0;
  private headingVariance = HEADING_UNSURE ** 2;
  private driftVariance = (0.03 * DEG) ** 2;
  private covariance = 0;

  get uncertainty(): number {
    return Math.sqrt(this.headingVariance);
  }

  /** Moves time on. Returns the turn that cancels the drift. */
  advance(seconds: number): number {
    const randomWalk = (0.05 * DEG) ** 2;
    this.headingVariance +=
      (2 * this.covariance + this.driftVariance * seconds + randomWalk) * seconds;
    this.covariance += this.driftVariance * seconds;
    return this.drift * seconds;
  }

  /** Takes in a measured heading error. Returns the turn to apply. */
  correct(error: number, errorVariance: number): number {
    const total = this.headingVariance + errorVariance;
    const headingGain = this.headingVariance / total;
    const driftGain = this.covariance / total;
    this.drift += driftGain * error;
    this.driftVariance -= driftGain * this.covariance;
    this.covariance *= 1 - headingGain;
    this.headingVariance *= 1 - headingGain;
    return headingGain * error;
  }

  /** Someone lined it up by eye. */
  trust(uncertainty: number): void {
    if (uncertainty >= this.uncertainty) return;
    this.headingVariance = uncertainty ** 2;
    this.covariance = 0;
  }
}

/** Radians between two directions of travel, or 0 if either end was a stop. */
function velocityTurn(a: Vec3, b: Vec3): number {
  return length(a) && length(b) ? Math.abs(Math.atan2(a.x * b.y - a.y * b.x, dot(a, b))) : 0;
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
