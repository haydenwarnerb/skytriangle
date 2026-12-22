/** Expected magnetic field for a place, from the World Magnetic Model. Works offline. */

import geomagnetism from 'geomagnetism';

import { GeoPosition } from './geo';

export interface ExpectedField {
  /** Degrees that magnetic north lies clockwise of true north. */
  declination: number;
  /** Degrees the field points below the horizon. */
  dip: number;
  /** Strength in microteslas. */
  strength: number;
}

export function expectedField({ latitude, longitude }: GeoPosition, date = new Date()): ExpectedField {
  const field = geomagnetism.model(date, { allowOutOfBoundsModel: true }).point([latitude, longitude]);
  return { declination: field.decl, dip: field.incl, strength: field.f / 1000 };
}

/** True when nearby metal, magnets or electronics are probably bending the compass. */
export function isCompassDisturbed(expected: ExpectedField, strength: number, dip: number): boolean {
  const strengthError = Math.abs(strength - expected.strength) / expected.strength;
  return strengthError > 0.25 || Math.abs(dip - expected.dip) > 12;
}
