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
  add,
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
  /** False when metal nearby is bending the compass. */
  compassGood: boolean;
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
/** The same for a compass that metal is bending. The gyroscope is the better guide until it recovers. */
const BENT_COMPASS = 30;
/** The compass can't turn the picture faster than this, in radians per second, once it has settled. */
const MAX_COMPASS_TURN = 15 * DEG;
const COMPASS_SETTLE_SECONDS = 3;
/** After a drive, the compass takes over again once it is this close to the known heading. */
const COMPASS_AGREES = 15 * DEG;

/** Corrections are eased into view over about this many seconds, so triangles glide instead of jumping. */
const EASE_SECONDS = 0.8;

/** Ignore gravity while the phone is being shaken harder than this, in g. */
const MAX_SHAKE = 0.25;
const MAX_STEP_SECONDS = 0.1;
/** After a longer gap than this, such as switching apps, the phone could be pointing anywhere. */
const MAX_PAUSE_SECONDS = 1;
const WORLD_UP: Vec3 = { x: 0, y: 0, z: 1 };
const ZERO: Vec3 = { x: 0, y: 0, z: 0 };
const NO_TURN: Quat = { w: 1, x: 0, y: 0, z: 0 };
const GRAVITY = 9.81;

/** GPS readings are compared this many seconds apart. Longer gaps are thrown away. */
const COMPARE_SECONDS = 2;
const MAX_COMPARE_SECONDS = 5;
const HISTORY_MS = 10_000;
/** How far back to look for the tilt, and for the heading while it is unknown. */
const TILT_MEMORY_MS = 12_000;
const HEADING_MEMORY_MS = 60_000;

/** Typical mismatch between GPS and the motion sensors, in m/s. */
const VELOCITY_NOISE = 0.6;
/** GPS can report a turn this many seconds late. */
const GPS_LAG = 0.5;

/**
 * Heading uncertainty, in radians: known well enough to use, setting off soon after aligning by hand,
 * just after aligning, and settled.
 */
const HEADING_USABLE = 12 * DEG;
const HEADING_SET_OFF_ALIGNED = 8 * DEG;
const HEADING_ALIGNED = 2 * DEG;
const HEADING_SETTLED = 10 * DEG;
const ALIGNMENT_LASTS_MS = 180_000;
/** How well the sensors and GPS must agree, from 0 to 1, before a heading is believed. */
const MIN_AGREEMENT = 0.8;
/** This many readings in a row that make no sense mean the heading is wrong, not the readings. */
const MAX_SURPRISES = 3;

/** What happened between two GPS readings. */
interface Stretch {
  time: number;
  seconds: number;
  /** Change of velocity according to the sensors, gravity included, before any corrections. In m/s. */
  felt: Vec3;
  /** Change of velocity according to GPS, relative to true north. In m/s. */
  change: Vec3;
  /** How far the direction of travel turned, in radians. */
  turned: number;
}

export class OrientationFilter {
  /** Orientation from the gyroscope alone. It drifts, but it never jumps. */
  private raw: Quat | null = null;
  /** Turns that into the best estimate. Everything except the gyroscope works by changing this. */
  private correction: Quat = NO_TURN;
  /** The part of recent corrections that hasn't been shown yet. */
  private unshown: Quat = NO_TURN;

  private age = 0;
  private time = 0;
  /** Latest compass reading, or null if it is bent. */
  private compass: Vec3 | null = null;
  private alignedAt = -Infinity;
  private readonly detector = new DriveDetector();
  /** Null while driving with no idea of the heading. */
  private heading: HeadingEstimate | null = null;

  private lastFix: Fix | null = null;
  /** Everything the phone has felt, added up over time, before corrections. In m/s, gravity included. */
  private felt: Vec3 = ZERO;
  private history: { time: number; raw: Quat; felt: Vec3; correction: Quat }[] = [];
  private stretches: Stretch[] = [];

  /** Rotation from phone axes to world axes, where north is magnetic north. Changes smoothly. */
  get orientation(): Quat | null {
    return this.raw && this.corrected(this.raw);
  }

  /**
   * The same a moment ago, in ms on the phone's clock. Sensor readings and screen frames don't line
   * up, so drawing the latest reading makes quick movements look shaky. This works out the exact
   * moment asked for from the readings on either side.
   */
  orientationAt(time: number): Quat | null {
    for (let i = this.history.length - 1; i > 0; i--) {
      const a = this.history[i - 1];
      const b = this.history[i];
      if (a.time > time) continue;
      const share = Math.min(1, (time - a.time) / (b.time - a.time || 1));
      return this.corrected(multiply(a.raw, shrink(multiply(conjugate(a.raw), b.raw), share)));
    }
    return this.orientation;
  }

  private corrected(raw: Quat): Quat {
    return normalizeQuat(multiply(this.unshown, multiply(this.correction, raw)));
  }

  get mode(): MotionMode {
    if (!this.detector.driving) return 'onFoot';
    return this.heading && this.heading.uncertainty < HEADING_SETTLED ? 'driving' : 'settling';
  }

  /** Call for every reading from the motion sensors. */
  update({ time, dt, up, magnetic, compassGood, gyro }: MotionSample): void {
    this.time = time;
    this.compass = compassGood ? magnetic : null;
    if (dt > MAX_PAUSE_SECONDS) this.restart();
    if (!this.raw) {
      this.raw = magnetic && orientationFromSensors(up, magnetic);
      return;
    }
    const step = Math.min(Math.max(dt, 0), MAX_STEP_SECONDS);
    this.age += step;
    this.unshown = shrink(this.unshown, Math.exp(-step / EASE_SECONDS));
    if (gyro) this.applyGyro(gyro, step);

    // Driving needs a gyroscope to carry the heading between GPS readings.
    if (gyro && this.detector.driving) {
      if (this.heading) this.correct(fromAxisAngle(WORLD_UP, this.heading.advance(step)));
      const gpsLost = !this.lastFix || time - this.lastFix.time > MAX_COMPARE_SECONDS * 1000;
      if (gpsLost) this.levelToGravity(up, step / GRAVITY_WITHOUT_GPS);
    } else {
      const settle = gyro ? WITH_GYRO : WITHOUT_GYRO;
      if (Math.abs(length(up) - 1) < MAX_SHAKE) this.levelToGravity(up, this.gain(step, settle.gravity));
      const compassSeconds = compassGood ? settle.compass : BENT_COMPASS;
      if (magnetic) this.turnToNorth(magnetic, this.gain(step, compassSeconds), step);
    }
    this.remember(time, up, dt);
  }

  /** Call for every GPS reading. `northOffset` is how far true north lies from this filter's north. */
  applyFix(fix: Fix, northOffset: number): void {
    const wasDriving = this.detector.driving;
    const driving = this.detector.update(fix, this.compassAgrees());
    if (driving && !wasDriving) {
      this.undoSince(this.detector.lastStill);
      const justAligned = this.time - this.alignedAt < ALIGNMENT_LASTS_MS;
      this.heading = justAligned ? new HeadingEstimate(HEADING_SET_OFF_ALIGNED) : null;
    }

    const seconds = this.lastFix ? (fix.time - this.lastFix.time) / 1000 : Infinity;
    if (seconds < COMPARE_SECONDS) return;
    const stretch = this.lastFix && this.measure(this.lastFix, fix, seconds);
    this.lastFix = fix;
    if (!stretch) return;

    this.stretches = this.stretches.filter(({ time }) => fix.time - time < HEADING_MEMORY_MS);
    this.stretches.push(stretch);
    if (driving) this.learnFromTravel(stretch, fromAxisAngle(WORLD_UP, northOffset * DEG));
  }

  /** Call when someone has lined the heading up by eye, or has undone that. Only matters in a car. */
  setAligned(aligned: boolean): void {
    this.alignedAt = aligned ? this.time : -Infinity;
    if (!aligned) {
      this.heading = null;
      return;
    }
    if (!this.heading) this.heading = new HeadingEstimate(HEADING_ALIGNED);
    this.heading.trust(HEADING_ALIGNED);
    // They lined up what was on screen, so that is now the truth.
    this.correction = normalizeQuat(multiply(this.unshown, this.correction));
    this.unshown = NO_TURN;
  }

  /** True when going back to the compass wouldn't turn the picture much. */
  private compassAgrees(): boolean {
    if (!this.compass || !this.raw) return false;
    const field = rotate(this.correction, rotate(this.raw, this.compass));
    return !this.heading || Math.abs(Math.atan2(field.x, field.y)) < COMPASS_AGREES;
  }

  private restart(): void {
    this.raw = null;
    this.correction = NO_TURN;
    this.unshown = NO_TURN;
    this.age = 0;
    this.heading = null;
    this.history = [];
    this.stretches = [];
  }

  private measure(from: Fix, to: Fix, seconds: number): Stretch | null {
    const before = velocityOf(from);
    const after = velocityOf(to);
    const feltBefore = this.feltAt(from.time);
    const feltAfter = this.feltAt(to.time);
    if (seconds > MAX_COMPARE_SECONDS || !before || !after || !feltBefore || !feltAfter) return null;
    return {
      time: to.time,
      seconds,
      felt: subtract(feltAfter, feltBefore),
      change: subtract(after, before),
      turned: angleBetween(before, after),
    };
  }

  /** `toNorth` turns true north into this filter's north. */
  private learnFromTravel(latest: Stretch, toNorth: Quat): void {
    if (!this.heading) {
      this.levelFromCalmStretches();
      const found = findHeading(this.stretches, this.correction, toNorth);
      if (!found) return;
      this.heading = new HeadingEstimate(found.uncertainty);
      this.correct(fromAxisAngle(WORLD_UP, found.error));
      this.levelFromTravel(toNorth);
      return;
    }

    this.levelFromTravel(toNorth);
    const felt = rotate(this.correction, latest.felt);
    const change = rotate(toNorth, latest.change);
    // A harder push gives a clearer direction. Steady driving gives none.
    const push = Math.hypot(change.x, change.y);
    const feltPush = Math.hypot(felt.x, felt.y);
    if (push < VELOCITY_NOISE || feltPush < VELOCITY_NOISE) return;
    // Whatever the heading, both should be equally strong. If not, one of them is wrong.
    const noise = Math.hypot(VELOCITY_NOISE, push - feltPush);
    const variance = (noise / push) ** 2 + ((latest.turned / latest.seconds) * GPS_LAG) ** 2;
    const turn = this.heading.correct(turnBetween(felt, change), variance);
    if (turn === null) {
      this.heading = null;
      this.stretches = this.stretches.slice(-MAX_SURPRISES);
    } else {
      this.correct(fromAxisAngle(WORLD_UP, turn));
    }
  }

  /** Straightens the tilt so that, over the last few seconds, the phone felt what GPS says it should have. */
  private levelFromTravel(toNorth: Quat): void {
    const recent = this.stretches.filter(({ time }) => this.lastFix!.time - time < TILT_MEMORY_MS);
    let felt = ZERO;
    let expected = ZERO;
    let seconds = 0;
    for (const stretch of recent) {
      const feltHere = rotate(this.correction, stretch.felt);
      const change = rotate(toNorth, stretch.change);
      const expectedHere = { ...change, z: GRAVITY * stretch.seconds };
      // Trust stretches less where the two disagree by more than tilt explains. GPS was probably wrong.
      const disagreement = length(subtract(feltHere, expectedHere)) / 1.5;
      const weight = 1 / (1 + disagreement ** 2);
      felt = add(felt, scale(feltHere, weight));
      expected = add(expected, scale(expectedHere, weight));
      seconds += stretch.seconds * weight;
    }
    this.correct(shrink(rotationBetween(felt, expected), Math.min(1, seconds / 10)));
  }

  /** Straightens the tilt while the heading is unknown, from times when the car hardly sped up or turned. */
  private levelFromCalmStretches(): void {
    let felt = ZERO;
    let seconds = 0;
    for (const stretch of this.stretches) {
      const strength = length(stretch.change) / stretch.seconds / 0.3;
      const weight = 1 / (1 + strength ** 4);
      felt = add(felt, scale(rotate(this.correction, stretch.felt), weight));
      seconds += stretch.seconds * weight;
    }
    this.correct(shrink(rotationBetween(felt, WORLD_UP), Math.min(1, seconds / 10)));
  }

  /**
   * Takes back every correction made since `time`. Pulling away feels like tilting back, so the
   * tilt goes wrong between setting off and noticing that this is a car.
   */
  private undoSince(time: number): void {
    const before = this.history.find((entry) => entry.time >= time);
    if (before && before !== this.history[0])
      this.correct(multiply(before.correction, conjugate(this.correction)));
  }

  private correct(rotation: Quat): void {
    this.correction = normalizeQuat(multiply(rotation, this.correction));
    this.unshown = normalizeQuat(multiply(this.unshown, conjugate(rotation)));
  }

  private remember(time: number, up: Vec3, dt: number): void {
    this.felt = add(this.felt, scale(rotate(this.raw!, up), GRAVITY * dt));
    this.history.push({ time, raw: this.raw!, felt: this.felt, correction: this.correction });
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
    return add(a.felt, scale(subtract(b.felt, a.felt), share));
  }

  /** Corrects quickly at first, then settles to a steady pace. */
  private gain(step: number, seconds: number): number {
    return Math.min(1, step / Math.min(seconds, 0.1 + this.age));
  }

  private applyGyro(gyro: Vec3, step: number): void {
    const axis = normalize(gyro);
    if (axis)
      this.raw = normalizeQuat(multiply(this.raw!, fromAxisAngle(axis, length(gyro) * step)));
  }

  private levelToGravity(up: Vec3, gain: number): void {
    const measured = rotate(this.correction, rotate(this.raw!, up));
    this.correct(shrink(rotationBetween(measured, WORLD_UP), gain));
  }

  private turnToNorth(magnetic: Vec3, gain: number, step: number): void {
    const field = rotate(this.correction, rotate(this.raw!, magnetic));
    if (Math.hypot(field.x, field.y) < 1e-6) return;
    const turn = Math.atan2(field.x, field.y) * gain;
    const limit = this.age < COMPASS_SETTLE_SECONDS ? Math.PI : MAX_COMPASS_TURN * step;
    this.correct(fromAxisAngle(WORLD_UP, Math.min(limit, Math.max(-limit, turn))));
  }
}

/**
 * Finds the heading from scratch, however wrong it is now. Returns null until the drive so far
 * leaves no doubt. Comparing each stretch with the average cancels any tilt that is left.
 */
function findHeading(
  stretches: Stretch[],
  correction: Quat,
  toNorth: Quat,
): { error: number; uncertainty: number } | null {
  const seconds = stretches.reduce((sum, stretch) => sum + stretch.seconds, 0);
  if (!seconds) return null;
  let total = ZERO;
  let totalChange = ZERO;
  for (const stretch of stretches) {
    total = add(total, rotate(correction, stretch.felt));
    totalChange = add(totalChange, rotate(toNorth, stretch.change));
  }

  let along = 0;
  let across = 0;
  let strength = 0;
  let evidence = 0;
  for (const stretch of stretches) {
    const share = stretch.seconds / seconds;
    const felt = subtract(rotate(correction, stretch.felt), scale(total, share));
    const change = subtract(rotate(toNorth, stretch.change), scale(totalChange, share));
    const push = Math.hypot(change.x, change.y);
    const feltPush = Math.hypot(felt.x, felt.y);
    const lag = (stretch.turned / stretch.seconds) * GPS_LAG * push;
    const weight = 1 / (VELOCITY_NOISE ** 2 + (push - feltPush) ** 2 + lag ** 2);
    along += weight * (felt.x * change.x + felt.y * change.y);
    across += weight * (felt.x * change.y - felt.y * change.x);
    strength += weight * push * feltPush;
    evidence += weight * push * push;
  }
  const uncertainty = 1 / Math.sqrt(evidence);
  const agreement = Math.hypot(along, across) / strength;
  if (!(uncertainty < HEADING_USABLE && agreement > MIN_AGREEMENT)) return null;
  return { error: Math.atan2(across, along), uncertainty };
}

/**
 * How sure the heading is while driving, and how fast the gyroscope makes it drift.
 * Each correction is weighed against how certain things already are. Angles are in radians.
 */
class HeadingEstimate {
  /** Drift still to cancel, in radians per second. */
  private drift = 0;
  private surprises = 0;
  private headingVariance: number;
  private driftVariance = (0.03 * DEG) ** 2;
  private covariance = 0;

  constructor(uncertainty: number) {
    this.headingVariance = uncertainty ** 2;
  }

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

  /** Takes in a measured heading error. Returns the turn to apply, or null if the heading is lost. */
  correct(error: number, errorVariance: number): number | null {
    const total = this.headingVariance + errorVariance;
    // One odd reading is probably GPS. Several in a row mean the heading itself is wrong.
    if (error ** 2 > 9 * total) {
      this.surprises += 1;
      return this.surprises < MAX_SURPRISES ? 0 : null;
    }
    this.surprises = 0;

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

/** The same turn, but only `share` of the way. */
function shrink(turn: Quat, share: number): Quat {
  const axis = normalize(turn);
  if (!axis) return NO_TURN;
  const sign = turn.w < 0 ? -1 : 1;
  const angle = 2 * Math.atan2(Math.hypot(turn.x, turn.y, turn.z), turn.w * sign);
  return fromAxisAngle(axis, angle * sign * share);
}

/** The shortest rotation that points `from` the same way as `to`. */
function rotationBetween(from: Vec3, to: Vec3): Quat {
  const across = cross(from, to);
  const axis = normalize(across);
  return axis ? fromAxisAngle(axis, Math.atan2(length(across), dot(from, to))) : NO_TURN;
}

/** Radians counter-clockwise from one direction to another, seen from above. */
const turnBetween = (from: Vec3, to: Vec3): number =>
  Math.atan2(from.x * to.y - from.y * to.x, from.x * to.x + from.y * to.y);

/** Size of the angle between two directions of travel, or 0 if either end was a stop. */
const angleBetween = (a: Vec3, b: Vec3): number =>
  length(a) && length(b) ? Math.abs(turnBetween(a, b)) : 0;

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
