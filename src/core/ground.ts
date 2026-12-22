/** SkyTriangle is for watching from the ground, so it pauses when the phone moves like an aircraft. */

import { METERS_PER_NM } from './geo';

const PAUSE_KNOTS = 50;
/** Well below flying speed, so slowing down to land doesn't start it again. */
const RESUME_KNOTS = 20;

/** `speed` is in metres per second. Phones send null or a negative number when they don't know it. */
export function isTooFast(wasTooFast: boolean, speed: number | null): boolean {
  if (speed === null || speed < 0) return wasTooFast;
  const knots = (speed * 3600) / METERS_PER_NM;
  return knots >= (wasTooFast ? RESUME_KNOTS : PAUSE_KNOTS);
}
