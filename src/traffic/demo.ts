/** Pretend planes circling the phone, for trying the app with no traffic or no internet. */

import { GeoPosition, METERS_PER_FOOT, METERS_PER_NM, moveAlong } from '../core/geo';
import { Aircraft } from './types';

const DEMO_PLANES = [
  { name: 'DEMO 1', type: 'C172', radius: 1.5, altitude: 2500, speed: 105, start: 0 },
  { name: 'DEMO 2', type: 'PA28', radius: 3, altitude: 3500, speed: 115, start: 70 },
  { name: 'DEMO 3', type: 'E75L', radius: 6, altitude: 9000, speed: 250, start: 140 },
  { name: 'DEMO 4', type: 'A321', radius: 9, altitude: 15000, speed: 320, start: 205 },
  { name: 'DEMO 5', type: 'B738', radius: 12, altitude: 24000, speed: 420, start: 260 },
  { name: 'DEMO 6', type: 'B77W', radius: 18, altitude: 35000, speed: 480, start: 315 },
];

export function demoTraffic(center: GeoPosition, range: number, now: number): Aircraft[] {
  return DEMO_PLANES.filter((plane) => plane.radius <= range).map((plane) => {
    const degreesPerSecond = ((plane.speed / 3600 / plane.radius) * 180) / Math.PI;
    const bearing = (plane.start + (degreesPerSecond * now) / 1000) % 360;
    const spot = moveAlong(center, bearing, plane.radius * METERS_PER_NM);
    return {
      id: plane.name,
      name: plane.name,
      type: plane.type,
      position: { ...spot, altitude: center.altitude + plane.altitude * METERS_PER_FOOT },
      positionTime: now,
      groundSpeed: plane.speed,
      track: (bearing + 90) % 360,
      verticalRate: 0,
    };
  });
}
