import { expectedField, isCompassDisturbed } from '../src/core/compass';
import {
  magneticDip,
  OrientationFilter,
  orientationFromSensors,
  turnClockwise,
} from '../src/core/orientation';
import { bearingOf, elevationOf } from '../src/core/geo';
import { conjugate, DEG, fromAxisAngle, multiply, Quat, rotate, Vec3 } from '../src/core/vector';

const CAMERA: Vec3 = { x: 0, y: 0, z: -1 };
const X: Vec3 = { x: 1, y: 0, z: 0 };
const Z: Vec3 = { x: 0, y: 0, z: 1 };
const FIELD: Vec3 = { x: 0, y: 20, z: -45 };

/** A phone held upright, camera toward `heading`, tilted up by `pitch`. */
function phone(heading: number, pitch: number): Quat {
  return multiply(fromAxisAngle(Z, -heading * DEG), fromAxisAngle(X, (90 + pitch) * DEG));
}

const readings = (pose: Quat) => ({
  up: rotate(conjugate(pose), Z),
  magnetic: rotate(conjugate(pose), FIELD),
  compassGood: true,
});

const angleBetween = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

test('a phone flat on a table with its top to the north has no rotation', () => {
  const q = orientationFromSensors(Z, FIELD)!;
  expect(rotate(q, { x: 0, y: 1, z: 0 }).y).toBeCloseTo(1);
  expect(rotate(q, X).x).toBeCloseTo(1);
});

test.each([
  [0, 0],
  [90, 20],
  [200, -10],
  [315, 60],
])('finds camera heading %d and tilt %d from gravity and compass', (heading, pitch) => {
  const { up, magnetic } = readings(phone(heading, pitch));
  const look = rotate(orientationFromSensors(up, magnetic)!, CAMERA);
  expect(angleBetween(bearingOf(look), heading)).toBeLessThan(0.01);
  expect(elevationOf(look)).toBeCloseTo(pitch, 3);
});

test('follows a fast turn using the gyroscope', () => {
  const filter = new OrientationFilter();
  const dt = 1 / 60;
  const time = 0; // Only matters in a car.
  const rate = 90; // degrees per second, clockwise
  for (let i = 0; i <= 120; i++) {
    const pose = phone(i * dt * rate, 10);
    const gyro = rotate(conjugate(pose), { x: 0, y: 0, z: -rate * DEG });
    filter.update({ time, dt, gyro, ...readings(pose) });
  }
  const look = rotate(filter.orientation!, CAMERA);
  expect(angleBetween(bearingOf(look), 180)).toBeLessThan(1);
  expect(elevationOf(look)).toBeCloseTo(10, 0);
});

test('works out the orientation between two readings', () => {
  const filter = new OrientationFilter();
  const gyro = { x: 0, y: 0, z: 0 };
  filter.update({ time: 0, dt: 0, gyro, ...readings(phone(0, 0)) });
  const spin = { x: 0, y: -1, z: 0 }; // Clockwise, for a phone held upright.
  filter.update({ time: 100, dt: 0.1, gyro: spin, ...readings(phone(0, 0)), magnetic: null });
  filter.update({ time: 200, dt: 0.1, gyro: spin, ...readings(phone(0, 0)), magnetic: null });
  const headingAt = (time: number) => bearingOf(rotate(filter.orientationAt(time)!, CAMERA));
  expect(angleBetween(headingAt(150), headingAt(100))).toBeCloseTo(0.05 / DEG, 1);
  expect(angleBetween(headingAt(200), headingAt(150))).toBeCloseTo(0.05 / DEG, 1);
  expect(headingAt(999)).toBeCloseTo(headingAt(200));
});

test.each([true, false])('recovers from a bad first reading (gyroscope: %s)', (hasGyro) => {
  const filter = new OrientationFilter();
  const gyro = hasGyro ? { x: 0, y: 0, z: 0 } : null;
  filter.update({ time: 0, dt: 0, gyro, ...readings(phone(100, 40)) });
  for (let i = 0; i < 600; i++) filter.update({ time: 0, dt: 1 / 60, gyro, ...readings(phone(60, 5)) });
  const look = rotate(filter.orientation!, CAMERA);
  expect(angleBetween(bearingOf(look), 60)).toBeLessThan(1);
  expect(elevationOf(look)).toBeCloseTo(5, 0);
});

test('waits for a compass reading before giving a direction', () => {
  const filter = new OrientationFilter();
  filter.update({ time: 0, dt: 0.02, up: Z, magnetic: null, compassGood: true, gyro: null });
  expect(filter.orientation).toBeNull();
});

test('turning clockwise adds to the heading', () => {
  const look = rotate(turnClockwise(phone(350, 0), 15), CAMERA);
  expect(bearingOf(look)).toBeCloseTo(5, 3);
});

test('knows magnetic north is about 12 to 13 degrees west of true north in New York', () => {
  const field = expectedField(
    { latitude: 40.64, longitude: -73.78, altitude: 0 },
    new Date('2026-12-21'),
  );
  expect(field.declination).toBeGreaterThan(-13.5);
  expect(field.declination).toBeLessThan(-12);
  expect(field.strength).toBeGreaterThan(45);
  expect(field.strength).toBeLessThan(55);
});

test('spots a disturbed compass', () => {
  const expected = { declination: 0, dip: 66, strength: 49 };
  const pose = phone(30, 0);
  const dip = magneticDip(pose, readings(pose).magnetic);
  expect(dip).toBeCloseTo(66, 0);
  expect(isCompassDisturbed(expected, 49, dip)).toBe(false);
  expect(isCompassDisturbed(expected, 90, dip)).toBe(true);
  expect(isCompassDisturbed(expected, 49, 40)).toBe(true);
});
