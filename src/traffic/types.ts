import { GeoPosition } from '../core/geo';

export interface Aircraft {
  /** ICAO 24-bit address, unique to each airframe. */
  id: string;
  /** Best available name: callsign, then registration, then address. */
  name: string;
  /** ICAO type code such as "A321". */
  type: string | null;
  /** Reported position. */
  position: GeoPosition;
  /** Phone clock time, in ms, when the plane was at `position`. */
  positionTime: number;
  /** Knots over the ground. */
  groundSpeed: number;
  /** Direction of travel in degrees from true north. */
  track: number;
  /** Feet per minute, positive when climbing. */
  verticalRate: number;
}
