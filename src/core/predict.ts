/** Moves each plane forward from its last report to where it should be right now. */

import { Aircraft } from '../traffic/types';
import { GeoPosition, METERS_PER_FOOT, METERS_PER_NM, moveAlong } from './geo';

/** Planes not heard from for this long are dropped, since a straight-line guess stops being useful. */
export const MAX_AGE_SECONDS = 45;

export function secondsSinceReport(aircraft: Aircraft, now: number): number {
  return Math.max(0, (now - aircraft.positionTime) / 1000);
}

export function predictPosition(aircraft: Aircraft, now: number): GeoPosition {
  const seconds = secondsSinceReport(aircraft, now);
  const meters = (aircraft.groundSpeed * METERS_PER_NM * seconds) / 3600;
  const moved = moveAlong(aircraft.position, aircraft.track, meters);
  const climbed = (aircraft.verticalRate * METERS_PER_FOOT * seconds) / 60;
  return { ...moved, altitude: moved.altitude + climbed };
}
