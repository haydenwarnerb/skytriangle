/** Drives a simulated car around with a phone in the passenger's hand. */

import { isCompassDisturbed } from '../src/core/compass';
import { magneticDip, OrientationFilter, turnClockwise } from '../src/core/orientation';
import { DriveDetector, Fix, positionAt } from '../src/core/travel';
import { conjugate, DEG, dot, fromAxisAngle, length, multiply, normalize, Quat, rotate, Vec3 } from '../src/core/vector';

const CAMERA: Vec3 = { x: 0, y: 0, z: -1 };
const X: Vec3 = { x: 1, y: 0, z: 0 };
const Z: Vec3 = { x: 0, y: 0, z: 1 };
const HOME = { latitude: 40, longitude: -74, altitude: 0 };

const DECLINATION = -12.6;
const STEP = 1 / 60;
const GPS_LATE = 0.3;
const GYRO_DRIFT = 0.02 * DEG;
/** Magnetism of the car, in its own axes. Two thirds as strong as the horizontal field of the Earth. */
const CAR_MAGNETISM: Vec3 = { x: 12, y: -7, z: 6 };
/** Twice as strong as the Earth's, so the compass turns with the car and often points backwards. */
const STRONG_MAGNETISM: Vec3 = { x: 25, y: -32, z: 6 };

/** Seconds, acceleration in m/s², and turn in degrees per second clockwise. */
type Leg = [seconds: number, acceleration: number, turn: number];

const BLOCK: Leg[] = [
  [8, 0, 0], [6, 2.2, 0], [14, 0, 0], [3, -1.6, 0], [5, 0.2, 18], [4, 1.8, 0], [18, 0, -1], [6, -2.7, 0],
];
const CITY = [...BLOCK, ...BLOCK, ...BLOCK, ...BLOCK];
const RAMP: Leg[] = [[5, 0, 0], [6, 2.2, 0], [5, 0.3, 14], [8, 2, 0]];
const CRUISE: Leg[] = [[18, 0, 0.9], [6, 0.35, 0], [14, 0, 0], [5, -0.5, 0], [18, 0, -0.9], [14, 0, 0]];
const HIGHWAY = [...RAMP, ...CRUISE, ...CRUISE, ...CRUISE];

interface Options {
  speed?: number;
  /** Seconds in when the passenger lines up a triangle, one degree off. */
  alignAt?: number;
  /** Seconds between which there is no GPS. */
  tunnel?: [number, number];
  magnetism?: Vec3;
  /** Seconds between which GPS is badly wrong, as between tall buildings. */
  badGps?: [number, number];
}

/** Repeatable random numbers with a normal spread. */
function noiseSource(): () => number {
  let seed = 7;
  const uniform = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
}

/** Returns how far off the camera direction was, in degrees, and the mode, 60 times a second. */
function drive(legs: Leg[], { speed = 0, alignAt, tunnel, badGps, magnetism = CAR_MAGNETISM }: Options = {}) {
  const noise = noiseSource();
  const filter = new OrientationFilter();
  const earthField = rotate(fromAxisAngle(Z, -DECLINATION * DEG), { x: 0, y: 20, z: -46 });
  const late: { at: number; fix: Fix }[] = [];
  const errors: number[] = [];
  const modes: string[] = [];
  let compassGood = true;
  let lastError: Quat | null = null;
  let biggestJump = 0;
  let heading = 40 * DEG;
  let acceleration = 0;
  let turn = 0;
  let aligned = 0;
  let previous: Quat | null = null;
  let t = 0;

  for (const [seconds, targetAcceleration, targetTurn] of legs) {
    for (let i = 0; i < seconds / STEP; i++, t += STEP) {
      const time = 1e6 + t * 1000;
      acceleration += (targetAcceleration - acceleration) * (STEP / 0.35);
      turn += (targetTurn * DEG - turn) * (STEP / 0.4);
      const wasMoving = speed > 0;
      speed = Math.max(0, speed + acceleration * STEP);
      if (wasMoving && speed === 0) acceleration = 0;
      const turning = speed > 1 ? turn : 0;
      heading += turning * STEP;

      // The passenger follows a plane, not quite steadily.
      const look = 110 + 4 * Math.sin(t * 0.7) + 2 * Math.sin(t * 2.9);
      const pose = multiply(fromAxisAngle(Z, -look * DEG), fromAxisAngle(X, (115 + 3 * Math.sin(t)) * DEG));
      const toPhone = conjugate(pose);

      const forward = { x: Math.sin(heading), y: Math.cos(heading) };
      const sideways = speed * turning;
      const shake = speed > 1 ? 0.9 : 0.15;
      const push = {
        x: acceleration * forward.x + sideways * forward.y + shake * noise(),
        y: acceleration * forward.y - sideways * forward.x + shake * noise(),
        z: 9.81 + shake * noise(),
      };
      const up = rotate(toPhone, { x: push.x / 9.81, y: push.y / 9.81, z: push.z / 9.81 });
      const car = rotate(fromAxisAngle(Z, -heading), magnetism);
      const magnetic = rotate(toPhone, {
        x: earthField.x + car.x,
        y: earthField.y + car.y,
        z: earthField.z + car.z,
      });
      if (Math.round(t / STEP) % 60 === 0 && filter.orientation) {
        const dip = magneticDip(filter.orientation, magnetic);
        compassGood = !isCompassDisturbed({ declination: DECLINATION, dip: 66.5, strength: 50 }, length(magnetic), dip);
      }
      filter.update({
        time,
        dt: previous ? STEP : 0,
        up,
        magnetic,
        compassGood,
        gyro: gyroBetween(previous, pose),
      });
      previous = pose;

      if (Math.round(t / STEP) % 60 === 0) {
        const bad = badGps && t > badGps[0] && t < badGps[1];
        const course = (heading / DEG + (bad ? 40 * noise() : 0) + 720) % 360;
        const measured = Math.max(0, speed + (bad ? 4 : 0.1) * noise());
        late.push({ at: t + GPS_LATE, fix: { position: HOME, speed: measured, course, accuracy: 5, time } });
      }
      while (late.length && late[0].at <= t) {
        const { fix } = late.shift()!;
        if (!tunnel || t < tunnel[0] || t > tunnel[1]) filter.applyFix(fix, DECLINATION + aligned);
      }

      const truth = rotate(pose, CAMERA);
      const direction = (offset: number) => rotate(turnClockwise(filter.orientation!, offset), CAMERA);
      if (alignAt !== undefined && t >= alignAt && !aligned) {
        const now = direction(DECLINATION);
        aligned = (Math.atan2(truth.x, truth.y) - Math.atan2(now.x, now.y)) / DEG + 1;
        filter.setAligned(true);
      }
      errors.push(Math.acos(Math.min(1, dot(direction(DECLINATION + aligned), truth))) / DEG);
      modes.push(filter.mode);
      const error = multiply(turnClockwise(filter.orientation!, DECLINATION), conjugate(pose));
      if (lastError && t > 5) biggestJump = Math.max(biggestJump, turnSize(lastError, error));
      lastError = error;
    }
  }
  /** The error that 9 out of 10 moments stay under. */
  const between = (from: number, to: number) => {
    const part = errors.slice(from * 60, to * 60).sort((a, b) => a - b);
    return part[Math.floor(part.length * 0.9)];
  };
  return { between, biggestJump, modeAt: (seconds: number) => modes[Math.round(seconds * 60)], length: Math.floor(t) };
}

/** Degrees between two orientations. */
function turnSize(from: Quat, to: Quat): number {
  const change = multiply(to, conjugate(from));
  return (2 * Math.asin(Math.min(1, Math.hypot(change.x, change.y, change.z)))) / DEG;
}

function gyroBetween(from: Quat | null, to: Quat): Vec3 {
  if (!from) return { x: 0, y: 0, z: 0 };
  const change = multiply(conjugate(from), to);
  const axis = normalize(change);
  const rate = (2 * Math.asin(Math.min(1, Math.hypot(change.x, change.y, change.z)))) / STEP;
  const sign = change.w < 0 ? -1 : 1;
  const along = axis ?? Z;
  return {
    x: along.x * rate * sign + GYRO_DRIFT,
    y: along.y * rate * sign + GYRO_DRIFT,
    z: along.z * rate * sign + GYRO_DRIFT,
  };
}

test('stays on the plane through city stops and turns', () => {
  const trip = drive(CITY);
  expect(trip.modeAt(5)).toBe('onFoot');
  expect(trip.modeAt(60)).toBe('driving');
  expect(trip.between(60, trip.length)).toBeLessThan(5);
});

test('stays on the plane on a highway, where little happens to correct it', () => {
  const trip = drive(HIGHWAY);
  expect(trip.between(60, trip.length)).toBeLessThan(8);
});

test('finds its direction when opened in the middle of a drive', () => {
  const trip = drive(CITY.slice(2), { speed: 13 });
  expect(trip.modeAt(5)).toBe('settling');
  expect(trip.between(60, trip.length)).toBeLessThan(5);
});

test('is not fooled when the car turns the compass backwards', () => {
  const trip = drive(CITY, { magnetism: STRONG_MAGNETISM });
  expect(trip.between(0, 5)).toBeGreaterThan(90);
  expect(trip.between(60, trip.length)).toBeLessThan(5);
  const midway = drive(CITY.slice(2), { speed: 13, magnetism: STRONG_MAGNETISM });
  expect(midway.between(60, midway.length)).toBeLessThan(5);
});

test('triangles glide to a new place instead of jumping', () => {
  // In degrees per frame. The biggest is when the heading is first found, a second or so of swinging.
  expect(drive(CITY).biggestJump).toBeLessThan(1);
  // Even when it turns out to have been backwards.
  expect(drive(CITY, { magnetism: STRONG_MAGNETISM }).biggestJump).toBeLessThan(4);
});

test('keeps its heading through a long traffic jam next to bent metal', () => {
  const jam: Leg[] = [...BLOCK, ...BLOCK, [300, 0, 0], ...BLOCK];
  const trip = drive(jam, { magnetism: STRONG_MAGNETISM });
  expect(trip.modeAt(420)).toBe('driving');
  expect(trip.between(60, trip.length)).toBeLessThan(9);
});

test('ignores GPS while it makes no sense', () => {
  const trip = drive(CITY, { badGps: [100, 130] });
  expect(trip.between(60, trip.length)).toBeLessThan(8);
});

test('on a dead straight road, aligning by hand holds', () => {
  const straight: Leg[] = [[200, 0, 0]];
  expect(drive(straight, { speed: 30 }).modeAt(190)).toBe('settling');
  const trip = drive(straight, { speed: 30, alignAt: 20 });
  expect(trip.modeAt(25)).toBe('driving');
  expect(trip.between(25, 195)).toBeLessThan(5);
});

test('carries on through a tunnel with no GPS', () => {
  const trip = drive(CITY, { tunnel: [100, 160] });
  expect(trip.between(100, 200)).toBeLessThan(7);
});

describe('DriveDetector', () => {
  const fixes = (readings: [seconds: number, speed: number | null][], compassWorks = true) => {
    const detector = new DriveDetector();
    return readings.map(([seconds, speed]) =>
      detector.update({ position: HOME, speed, course: 0, accuracy: 5, time: seconds * 1000 }, compassWorks),
    );
  };

  test('ignores walking and a single jumpy reading', () => {
    expect(fixes([[1, 1.4], [2, 12], [3, 1.4], [4, null]])).toEqual([false, false, false, false]);
  });

  test('stays on at a red light and turns off after parking', () => {
    expect(fixes([[1, 12], [2, 12], [3, 12], [60, 0], [120, 0], [130, 1.5]])).toEqual([
      false, false, true, true, true, false,
    ]);
  });

  test('stays on much longer while the compass is still bent', () => {
    expect(fixes([[1, 12], [2, 12], [3, 12], [600, 0], [1000, 0]], false)).toEqual([
      false, false, true, true, false,
    ]);
  });

  test('is only for car speeds', () => {
    expect(fixes([[1, 30], [2, 30], [3, 30], [4, 60]])).toEqual([false, false, true, false]);
  });
});

test('moves the position forward between GPS readings, but not for long', () => {
  const fix: Fix = { position: HOME, speed: 30, course: 0, accuracy: 5, time: 0 };
  const metersNorth = (now: number) => (positionAt(fix, now).latitude - HOME.latitude) * 111_319;
  expect(metersNorth(1000)).toBeCloseTo(30, 0);
  expect(metersNorth(60_000)).toBeCloseTo(90, 0);
  expect(positionAt({ ...fix, course: -1 }, 1000)).toEqual(HOME);
});
