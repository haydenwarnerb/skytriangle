import { demoTraffic } from '../src/traffic/demo';
import { fetchTraffic, parseTraffic } from '../src/traffic/feed';

const RECEIVED = 1_800_000_000_000;

/** Trimmed from real adsb.lol responses. */
const airborne = {
  hex: 'a03f1e',
  flight: 'DAL2564 ',
  r: 'N115DN',
  t: 'A321',
  alt_baro: 4000,
  alt_geom: 3825,
  gs: 266.5,
  track: 33.21,
  baro_rate: 0,
  lat: 40.673854,
  lon: -73.962021,
  seen_pos: 0.058,
};
const parked = { hex: 'a81a87', alt_baro: 'ground', gs: 0, lat: 40.776, lon: -73.882, seen_pos: 1.8 };

const observer = { latitude: 40.6412, longitude: -73.7781, altitude: 10 };
const reply = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 503, json: async () => body });

test('reads an airborne plane and skips one on the ground', () => {
  const [plane, ...rest] = parseTraffic({ ac: [airborne, parked] }, RECEIVED);
  expect(rest).toHaveLength(0);
  expect(plane).toMatchObject({ id: 'a03f1e', name: 'DAL2564', type: 'A321', track: 33.21 });
  expect(plane.position.altitude).toBeCloseTo(3825 * 0.3048);
  expect(plane.positionTime).toBe(RECEIVED - 58);
});

test('corrects pressure altitude using planes that report both heights', () => {
  const pressureOnly = { ...airborne, hex: 'b', alt_geom: undefined, alt_baro: 6000 };
  const [, plane] = parseTraffic({ ac: [airborne, pressureOnly] }, RECEIVED);
  expect(plane.position.altitude).toBeCloseTo((6000 - 175) * 0.3048);
});

test('skips planes with no position or altitude, and falls back to other names', () => {
  const ac = [
    { hex: 'c' },
    { hex: 'd', lat: 1, lon: 2 },
    { ...airborne, flight: '   ' },
    { hex: 'ab12cd', lat: 1, lon: 2, alt_baro: 100 },
  ];
  expect(parseTraffic({ ac }, RECEIVED).map((plane) => plane.name)).toEqual(['N115DN', 'AB12CD']);
});

test('rejects a response in the wrong shape', () => {
  expect(() => parseTraffic({ error: 'busy' }, RECEIVED)).toThrow('unexpected response');
});

test('uses the second feed when the first is down, and sends only a rough location', async () => {
  const fetchMock = jest
    .fn()
    .mockResolvedValueOnce(reply({}, false))
    .mockResolvedValueOnce(reply({ ac: [airborne] }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;

  const report = await fetchTraffic(observer, 25, new AbortController().signal);
  expect(report.source).toBe('adsb.fi');
  expect(report.aircraft).toHaveLength(1);
  expect(fetchMock.mock.calls[0][0]).toBe('https://api.adsb.lol/v2/lat/40.64/lon/-73.78/dist/25');
});

test('reports an error when every feed is down', async () => {
  globalThis.fetch = jest.fn().mockResolvedValue(reply({}, false)) as unknown as typeof fetch;
  await expect(fetchTraffic(observer, 25, new AbortController().signal)).rejects.toThrow('503');
});

test('demo planes fly in the direction they say they do', () => {
  const [before] = demoTraffic(observer, 25, RECEIVED);
  const [after] = demoTraffic(observer, 25, RECEIVED + 1000);
  const north = after.position.latitude - before.position.latitude;
  const east =
    (after.position.longitude - before.position.longitude) *
    Math.cos((observer.latitude * Math.PI) / 180);
  const track = ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
  expect(Math.abs(track - before.track)).toBeLessThan(2);
});

test('demo planes respect the chosen range, like the live feed', () => {
  expect(demoTraffic(observer, 5, RECEIVED).map((aircraft) => aircraft.name)).toEqual(['DEMO 1', 'DEMO 2']);
  expect(demoTraffic(observer, 25, RECEIVED)).toHaveLength(6);
});
