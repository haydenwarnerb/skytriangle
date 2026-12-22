/** Turns latitude, longitude and altitude into "where do I look" directions. */

import { DEG, Vec3 } from './vector';

export interface GeoPosition {
  latitude: number;
  longitude: number;
  /** Metres above the WGS84 ellipsoid. */
  altitude: number;
}

export const METERS_PER_FOOT = 0.3048;
export const METERS_PER_NM = 1852;

const EARTH_RADIUS = 6378137;
const ECCENTRICITY_SQ = 6.69437999014e-3;

/** Earth-centred coordinates, in metres. */
function toEcef({ latitude, longitude, altitude }: GeoPosition): Vec3 {
  const lat = latitude * DEG;
  const lon = longitude * DEG;
  const n = EARTH_RADIUS / Math.sqrt(1 - ECCENTRICITY_SQ * Math.sin(lat) ** 2);
  return {
    x: (n + altitude) * Math.cos(lat) * Math.cos(lon),
    y: (n + altitude) * Math.cos(lat) * Math.sin(lon),
    z: (n * (1 - ECCENTRICITY_SQ) + altitude) * Math.sin(lat),
  };
}

/**
 * Position of `target` as seen by `observer`, in metres: x = east, y = north, z = up.
 * Going through earth-centred coordinates accounts for the curve of the Earth,
 * which lowers a plane 50 nm away by about 670 m.
 */
export function toEastNorthUp(observer: GeoPosition, target: GeoPosition): Vec3 {
  const o = toEcef(observer);
  const t = toEcef(target);
  const dx = t.x - o.x;
  const dy = t.y - o.y;
  const dz = t.z - o.z;
  const sinLat = Math.sin(observer.latitude * DEG);
  const cosLat = Math.cos(observer.latitude * DEG);
  const sinLon = Math.sin(observer.longitude * DEG);
  const cosLon = Math.cos(observer.longitude * DEG);
  return {
    x: -sinLon * dx + cosLon * dy,
    y: -sinLat * cosLon * dx - sinLat * sinLon * dy + cosLat * dz,
    z: cosLat * cosLon * dx + cosLat * sinLon * dy + sinLat * dz,
  };
}

/** Compass direction of an east/north/up vector: 0 = true north, 90 = east. */
export function bearingOf(enu: Vec3): number {
  return (Math.atan2(enu.x, enu.y) / DEG + 360) % 360;
}

/** Angle above the horizon, in degrees. */
export function elevationOf(enu: Vec3): number {
  return Math.atan2(enu.z, Math.hypot(enu.x, enu.y)) / DEG;
}

/** Moves a position along a compass track. Accurate for the short hops used here. */
export function moveAlong(from: GeoPosition, trackDeg: number, meters: number): GeoPosition {
  const track = trackDeg * DEG;
  const cosLat = Math.max(Math.cos(from.latitude * DEG), 1e-6);
  return {
    latitude: from.latitude + (meters * Math.cos(track)) / EARTH_RADIUS / DEG,
    longitude: from.longitude + (meters * Math.sin(track)) / (EARTH_RADIUS * cosLat) / DEG,
    altitude: from.altitude,
  };
}

const COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export function compassPoint(bearing: number): string {
  return COMPASS_POINTS[Math.round(bearing / 45) % 8];
}
