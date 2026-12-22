import { isTooFast } from '../src/core/ground';

const KNOT = 1852 / 3600;

/** Whether the app is paused after each speed in turn, in knots. */
const paused = (speeds: (number | null)[]) => {
  let tooFast = false;
  return speeds.map((knots) => (tooFast = isTooFast(tooFast, knots === null ? null : knots * KNOT)));
};

describe('isTooFast', () => {
  test('ignores standing, walking and town driving', () => {
    expect(paused([0, 3, 30, 45])).toEqual([false, false, false, false]);
  });

  test('stays paused through a whole flight, including a slow approach', () => {
    expect(paused([10, 55, 110, 450, 60, 40, 25, 8])).toEqual([
      false, true, true, true, true, true, true, false,
    ]);
  });

  test('keeps its last answer when the phone does not know its speed', () => {
    expect(paused([null, 120, null, -2, 5, null])).toEqual([false, true, true, true, false, false]);
  });
});
