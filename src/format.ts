import { compassPoint, METERS_PER_FOOT } from './core/geo';

export const formatDistance = (nauticalMiles: number): string => `${nauticalMiles.toFixed(1)} nm`;

export const formatSpeed = (knots: number): string => `${Math.round(knots)} kt`;

/** Where to look, such as "NE, 14° up". */
export function formatDirection(bearing: number, elevation: number): string {
  const up = Math.round(elevation);
  return `${compassPoint(bearing)}, ${Math.abs(up)}° ${up < 0 ? 'down' : 'up'}`;
}

export function formatAltitude(meters: number): string {
  const feet = Math.round(meters / METERS_PER_FOOT / 100) * 100;
  // Added by hand because number formatting varies between phones.
  return `${String(feet).replace(/\B(?=(\d{3})+$)/g, ',')} ft`;
}
