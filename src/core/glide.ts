/**
 * Keeps triangles from jumping when a new report arrives.
 *
 * Between reports each plane is moved along a straight line. The next report puts it somewhere
 * slightly different, as does the phone's next GPS reading. Instead of jumping there, it starts
 * from where it was drawn and closes the gap over about a second.
 */

import { Aircraft } from '../traffic/types';
import { Fix } from './travel';
import { add, scale, subtract, Vec3 } from './vector';

const GLIDE_SECONDS = 0.7;
/** After a longer break than this, such as switching apps, planes go straight to their place. */
const MAX_BREAK_MS = 1000;

interface Track {
  aircraft: Aircraft;
  fix: Fix;
  shown: Vec3;
  /** What is left of the gap. */
  gap: Vec3;
}

const NO_GAP: Vec3 = { x: 0, y: 0, z: 0 };

export class Glide {
  private tracks = new Map<string, Track>();
  private lastTime = -Infinity;

  /** Returns the same planes with `direction` eased. Call once for every frame. */
  apply<T extends { aircraft: Aircraft; direction: Vec3 }>(planes: T[], fix: Fix, now: number): T[] {
    const elapsed = now - this.lastTime;
    const share = elapsed < MAX_BREAK_MS ? Math.exp(-elapsed / 1000 / GLIDE_SECONDS) : 0;
    this.lastTime = now;

    const tracks = new Map<string, Track>();
    const eased = planes.map((plane) => {
      const { aircraft, direction } = plane;
      const before = this.tracks.get(aircraft.id);
      const moved = before && (before.aircraft !== aircraft || before.fix !== fix);
      const gap = !before ? NO_GAP : scale(moved ? subtract(before.shown, direction) : before.gap, share);
      const shown = add(direction, gap);
      tracks.set(aircraft.id, { aircraft, fix, shown, gap });
      return { ...plane, direction: shown };
    });
    this.tracks = tracks;
    return eased;
  }
}
