/** Downloads live ADS-B traffic from free community feeds. */

import { GeoPosition, METERS_PER_FOOT } from '../core/geo';
import { Aircraft } from './types';

interface FeedSource {
  name: string;
  url: (latitude: string, longitude: string, range: number) => string;
}

/** Tried in order until one answers. Both use the same response format. */
const SOURCES: FeedSource[] = [
  {
    name: 'adsb.lol',
    url: (lat, lon, range) => `https://api.adsb.lol/v2/lat/${lat}/lon/${lon}/dist/${range}`,
  },
  {
    name: 'adsb.fi',
    url: (lat, lon, range) => `https://opendata.adsb.fi/api/v3/lat/${lat}/lon/${lon}/dist/${range}`,
  },
];

const TIMEOUT_MS = 8000;

/** The fields this app reads. Feeds leave out any value a plane isn't sending. */
interface FeedAircraft {
  hex?: string;
  flight?: string;
  r?: string;
  t?: string;
  lat?: number;
  lon?: number;
  alt_geom?: number;
  alt_baro?: number | 'ground';
  gs?: number;
  track?: number;
  geom_rate?: number;
  baro_rate?: number;
  /** Seconds between the last position report and the response. */
  seen_pos?: number;
}

export interface TrafficReport {
  aircraft: Aircraft[];
  source: string;
}

/** Planes within `range` nautical miles. The feed picks them. */
export async function fetchTraffic(
  observer: GeoPosition,
  range: number,
  signal: AbortSignal,
): Promise<TrafficReport> {
  // Two decimals is about 1 km: enough to find nearby planes without sending an exact location.
  const latitude = observer.latitude.toFixed(2);
  const longitude = observer.longitude.toFixed(2);

  let lastError: unknown = new Error('No traffic source is set up');
  for (const source of SOURCES) {
    try {
      const body = await getJson(source.url(latitude, longitude, range), signal);
      return { aircraft: parseTraffic(body, Date.now()), source: source.name };
    } catch (error) {
      if (signal.aborted) throw error;
      lastError = error;
    }
  }
  throw lastError;
}

async function getJson(url: string, signal: AbortSignal): Promise<unknown> {
  const request = new AbortController();
  const cancel = () => request.abort();
  const timer = setTimeout(cancel, TIMEOUT_MS);
  signal.addEventListener('abort', cancel);
  try {
    const response = await fetch(url, { signal: request.signal });
    if (!response.ok) throw new Error(`Traffic feed answered ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}

/** Converts a feed response into airborne aircraft. `receivedAt` is the phone's clock in ms. */
export function parseTraffic(body: unknown, receivedAt: number): Aircraft[] {
  const list = (body as { ac?: unknown } | null)?.ac;
  if (!Array.isArray(list)) throw new Error('Traffic feed sent an unexpected response');

  const flying = (list as FeedAircraft[]).filter(
    (item) => item.hex && isNumber(item.lat) && isNumber(item.lon) && item.alt_baro !== 'ground',
  );
  const correction = pressureCorrection(flying);

  return flying.flatMap((item) => {
    const altitudeFeet = isNumber(item.alt_geom)
      ? item.alt_geom
      : isNumber(item.alt_baro)
        ? item.alt_baro + correction
        : null;
    if (altitudeFeet === null) return [];
    return {
      id: item.hex!,
      name: item.flight?.trim() || item.r || item.hex!.toUpperCase(),
      type: item.t ?? null,
      position: {
        latitude: item.lat!,
        longitude: item.lon!,
        altitude: altitudeFeet * METERS_PER_FOOT,
      },
      positionTime: receivedAt - (item.seen_pos ?? 0) * 1000,
      groundSpeed: item.track === undefined ? 0 : (item.gs ?? 0),
      track: item.track ?? 0,
      verticalRate: item.geom_rate ?? item.baro_rate ?? 0,
    };
  });
}

/**
 * Pressure altitude can be hundreds of feet away from true height. Planes that send
 * both let us estimate today's difference and apply it to planes that send only pressure.
 */
function pressureCorrection(aircraft: FeedAircraft[]): number {
  const differences = aircraft
    .filter((item) => isNumber(item.alt_geom) && isNumber(item.alt_baro))
    .map((item) => item.alt_geom! - (item.alt_baro as number))
    .sort((a, b) => a - b);
  return differences.length ? differences[Math.floor(differences.length / 2)] : 0;
}

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
