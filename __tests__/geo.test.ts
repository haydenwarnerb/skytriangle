import { bearingOf, elevationOf, METERS_PER_NM, moveAlong, toEastNorthUp } from '../src/core/geo';
import { length } from '../src/core/vector';

const jfk = { latitude: 40.64, longitude: -73.78, altitude: 0 };

test('matches the distance and direction the live feed reported for a real plane', () => {
  // DAL2564 as sent by adsb.lol: dst 8.519 nm, dir 283.8 degrees.
  const plane = { latitude: 40.673854, longitude: -73.962021, altitude: 0 };
  const enu = toEastNorthUp(jfk, plane);
  expect(length(enu) / METERS_PER_NM).toBeCloseTo(8.519, 1);
  expect(bearingOf(enu)).toBeCloseTo(283.8, 0);
});

test('a plane straight overhead is 90 degrees up', () => {
  const enu = toEastNorthUp(jfk, { ...jfk, altitude: 3000 });
  expect(elevationOf(enu)).toBeCloseTo(90, 5);
  expect(enu.z).toBeCloseTo(3000, 3);
});

test('distant planes sink with the curve of the Earth', () => {
  const far = moveAlong(jfk, 90, 50 * METERS_PER_NM);
  // distance squared / (2 * earth radius)
  expect(toEastNorthUp(jfk, far).z).toBeCloseTo(-((50 * METERS_PER_NM) ** 2) / (2 * 6386000), -1);
});

test.each([0, 45, 90, 180, 270, 359])('moving along track %d ends up in that direction', (track) => {
  const enu = toEastNorthUp(jfk, moveAlong(jfk, track, 5000));
  expect(Math.abs(((bearingOf(enu) - track + 540) % 360) - 180)).toBeLessThan(0.1);
  expect(length(enu)).toBeCloseTo(5000, -2);
});
