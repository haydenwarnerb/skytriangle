/** How the phone itself is travelling, from GPS. */

import { GeoPosition, moveAlong } from './geo';
import { DEG, Vec3 } from './vector';

/** One GPS reading. */
export interface Fix {
  position: GeoPosition;
  /** Metres per second. Null or negative when the phone doesn't know. */
  speed: number | null;
  /** Direction of travel in degrees from true north. Null or negative when the phone doesn't know. */
  course: number | null;
  /** How far off the position could be, in metres. */
  accuracy: number;
  /** The phone's clock in ms. */
  time: number;
}

/** Below this, in m/s, the phone counts as stopped. GPS direction means nothing at that speed. */
const STOPPED = 0.5;
/** Longest time to keep moving the position forward without a new reading. */
const MAX_COAST_SECONDS = 3;

/** Velocity in m/s: x = east, y = north. Null when the phone doesn't know it. */
export function velocityOf({ speed, course }: Fix): Vec3 | null {
  if (speed === null || speed < 0) return null;
  if (speed < STOPPED) return { x: 0, y: 0, z: 0 };
  if (course === null || course < 0) return null;
  return { x: speed * Math.sin(course * DEG), y: speed * Math.cos(course * DEG), z: 0 };
}

/** Where the phone is at `now`. GPS reports once a second, and a car covers 30 m in that time. */
export function positionAt(fix: Fix, now: number): GeoPosition {
  if (!fix.speed || fix.speed < STOPPED || fix.course === null || fix.course < 0) return fix.position;
  const seconds = Math.min(Math.max((now - fix.time) / 1000, 0), MAX_COAST_SECONDS);
  return moveAlong(fix.position, fix.course, fix.speed * seconds);
}

/** About 6 mph, faster than people walk. */
const START_DRIVING = 2.5;
/** Readings in a row above that, because a single GPS reading can jump. */
const READINGS_TO_START = 3;
/** About 100 mph. Anything faster isn't a car. */
const FASTEST_CAR = 45;
const STANDING = 1;
/** After this long without driving, the car is probably parked or its passenger has got out. */
const PARKED_AFTER_MS = 120_000;
/** The same while the compass still looks bent, which means still being in the car, perhaps in a jam. */
const STUCK_AFTER_MS = 900_000;

/** Decides whether the phone is in a car. Red lights and slow traffic still count as driving. */
export class DriveDetector {
  driving = false;
  /** When the phone was last standing still, allowing for GPS running a second late. */
  lastStill = 0;
  private fastReadings = 0;
  private lastFast = 0;

  /** `compassWorks` is whether the compass could safely take over again. */
  update({ speed, time }: Fix, compassWorks: boolean): boolean {
    if (speed === null || speed < 0) return this.driving;

    if (speed < STANDING) this.lastStill = time - 1000;
    if (speed > START_DRIVING) this.lastFast = time;
    this.fastReadings = speed > START_DRIVING ? this.fastReadings + 1 : 0;

    if (speed > FASTEST_CAR) this.driving = false;
    else if (this.fastReadings >= READINGS_TO_START) this.driving = true;
    else if (time - this.lastFast > (compassWorks ? PARKED_AFTER_MS : STUCK_AFTER_MS))
      this.driving = false;
    return this.driving;
  }
}
