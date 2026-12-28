import { METERS_PER_NM, moveAlong, toEastNorthUp } from '../src/core/geo';
import { Glide } from '../src/core/glide';
import { chooseLabels } from '../src/core/labels';
import { predictPosition } from '../src/core/predict';
import { focalLength, project } from '../src/core/projection';
import { buildScene, locateTraffic } from '../src/core/scene';
import { Fix } from '../src/core/travel';
import { DEG, fromAxisAngle, length, multiply, subtract, Vec3 } from '../src/core/vector';
import { Aircraft } from '../src/traffic/types';

const NOW = 1_800_000_000_000;
const observer = { latitude: 40, longitude: -75, altitude: 100 };
const viewport = { width: 400, height: 800, fieldOfView: 70 };
const insets = { top: 100, right: 40, bottom: 120, left: 40 };

/** Camera toward `heading`, tilted up by `pitch`, relative to true north. */
const pose = (heading: number, pitch: number, pitchOffset = 0) => ({
  orientation: multiply(
    fromAxisAngle({ x: 0, y: 0, z: 1 }, -heading * DEG),
    fromAxisAngle({ x: 1, y: 0, z: 0 }, (90 + pitch) * DEG),
  ),
  pitchOffset,
});

const toward = (bearing: number, elevation: number): Vec3 => ({
  x: Math.sin(bearing * DEG) * Math.cos(elevation * DEG),
  y: Math.cos(bearing * DEG) * Math.cos(elevation * DEG),
  z: Math.sin(elevation * DEG),
});

const plane = (id: string, bearing: number, nm: number, extra: Partial<Aircraft> = {}): Aircraft => ({
  id,
  name: id,
  type: 'C172',
  position: { ...moveAlong(observer, bearing, nm * METERS_PER_NM), altitude: 1000 },
  positionTime: NOW,
  groundSpeed: 0,
  track: 0,
  verticalRate: 0,
  ...extra,
});

describe('project', () => {
  test('puts a plane the camera points at in the middle of the screen', () => {
    const point = project(toward(120, 25), pose(120, 25), viewport);
    expect(point.inFront).toBe(true);
    expect(point.x).toBeCloseTo(200);
    expect(point.y).toBeCloseTo(400);
  });

  test('puts the edge of the field of view at the edge of the screen', () => {
    expect(project(toward(0, 35), pose(0, 0), viewport).y).toBeCloseTo(0);
    expect(focalLength(viewport)).toBeCloseTo(400 / Math.tan(35 * DEG));
  });

  test('right is right and up is up', () => {
    const point = project(toward(100, 10), pose(90, 0), viewport);
    expect(point.x).toBeGreaterThan(200);
    expect(point.y).toBeLessThan(400);
  });

  test('knows when a plane is behind the camera', () => {
    expect(project(toward(180, 5), pose(0, 0), viewport).inFront).toBe(false);
  });

  test('a positive pitch correction raises markers', () => {
    const point = project(toward(0, 0), pose(0, 0, 5), viewport);
    expect(point.y).toBeCloseTo(400 - focalLength(viewport) * Math.tan(5 * DEG));
  });
});

describe('predictPosition', () => {
  test('moves a plane along its track and climb between reports', () => {
    const aircraft = plane('A', 0, 5, { groundSpeed: 360, track: 90, verticalRate: 600 });
    const moved = predictPosition(aircraft, NOW + 10_000);
    const shift = toEastNorthUp(aircraft.position, moved);
    expect(shift.x).toBeCloseTo(METERS_PER_NM, -1); // 360 knots is 1 nm every 10 s
    expect(shift.y).toBeCloseTo(0, -1);
    expect(moved.altitude - aircraft.position.altitude).toBeCloseTo(30.48, 1);
  });
});

describe('locateTraffic', () => {
  test('sorts by distance and drops stale planes', () => {
    const traffic = [
      plane('second', 0, 9),
      plane('first', 0, 3),
      plane('stale', 0, 2, { positionTime: NOW - 60_000 }),
    ];
    const names = locateTraffic(traffic, observer, NOW).map((s) => s.aircraft.name);
    expect(names).toEqual(['first', 'second']);
  });
});

describe('buildScene', () => {
  const sightings = locateTraffic(
    [plane('ahead', 0, 5), plane('right', 90, 6), plane('left', 270, 7), plane('behind', 170, 8)],
    observer,
    NOW,
  );

  test('draws triangles in view and arrows toward the rest', () => {
    const { markers, arrows } = buildScene(sightings, pose(0, 0), viewport, insets, null);
    expect(markers.map((m) => m.sighting.aircraft.id)).toEqual(['ahead']);
    // 'behind' is reached by turning right as well, so the nearer plane has that arrow.
    expect(arrows.map((a) => a.sighting.aircraft.id)).toEqual(['right', 'left']);
    expect(arrows[0].x).toBeCloseTo(360);
    expect(arrows[1].x).toBeCloseTo(40);
    expect(arrows[0].rotation).toBeGreaterThan(45);
    expect(arrows[0].rotation).toBeLessThan(135);
  });

  test('keeps arrows inside the insets whichever way the phone points', () => {
    for (let heading = 0; heading < 360; heading += 15) {
      for (const pitch of [-60, 0, 45, 89]) {
        const { arrows } = buildScene(sightings, pose(heading, pitch), viewport, insets, null);
        for (const { x, y } of arrows) {
          expect(x).toBeGreaterThanOrEqual(39.99);
          expect(x).toBeLessThanOrEqual(360.01);
          expect(y).toBeGreaterThanOrEqual(99.99);
          expect(y).toBeLessThanOrEqual(680.01);
        }
      }
    }
  });

  test('shows one arrow per direction, and the selected plane wins', () => {
    const many = locateTraffic(
      [1, 2, 3, 4, 5].map((n) => plane(`p${n}`, 180, n)),
      observer,
      NOW,
    );
    const arrowIds = (selectedId: string | null) =>
      buildScene(many, pose(0, 0), viewport, insets, selectedId).arrows.map(
        (arrow) => arrow.sighting.aircraft.id,
      );
    expect(arrowIds(null)).toEqual(['p1']);
    expect(arrowIds('p5')).toEqual(['p5']);
  });
});

describe('from one frame to the next', () => {
  const traffic = locateTraffic([plane('A', 0, 5)], observer, NOW);
  const frame = (heading: number, previous?: ReturnType<typeof buildScene>, ease?: number) =>
    buildScene(traffic, pose(heading, 8), viewport, insets, null, previous, ease);

  test('a plane drifting around the edge of the screen does not flicker', () => {
    // The screen edge is at about 19.3 degrees.
    const inside = frame(19);
    expect(inside.markers).toHaveLength(1);
    expect(frame(20).markers).toHaveLength(0);
    expect(frame(20, inside).markers).toHaveLength(1);
    expect(frame(24, inside).markers).toHaveLength(0);
  });

  test('an arrow swings across when the plane passes right behind, instead of blinking', () => {
    const before = frame(160).arrows[0];
    const after = frame(200).arrows[0];
    expect(Math.abs(before.x - after.x)).toBeGreaterThan(100);

    let scene = frame(160);
    let biggestStep = 0;
    for (let i = 0; i < 90; i++) {
      const next = frame(200, scene, 0.1);
      biggestStep = Math.max(biggestStep, Math.hypot(next.arrows[0].x - scene.arrows[0].x, next.arrows[0].y - scene.arrows[0].y));
      scene = next;
    }
    expect(biggestStep).toBeLessThan(80);
    expect(scene.arrows[0].x).toBeCloseTo(after.x, 0);
  });
});

describe('Glide', () => {
  const fix: Fix = { position: observer, speed: 0, course: 0, accuracy: 5, time: NOW };
  const at = (bearing: number) => locateTraffic([plane('A', bearing, 5)], observer, NOW);

  test('eases a plane to a corrected position without falling behind', () => {
    const glide = new Glide();
    const from = at(0);
    const to = at(3);
    const start = glide.apply(from, fix, 0)[0].direction;
    expect(start).toEqual(from[0].direction);

    const first = glide.apply(to, fix, 16)[0].direction;
    expect(length(subtract(first, start))).toBeLessThan(length(subtract(to[0].direction, start)) * 0.05);
    let shown = first;
    for (let now = 32; now <= 4000; now += 16) [{ direction: shown }] = glide.apply(to, fix, now);
    expect(length(subtract(shown, to[0].direction))).toBeLessThan(5);
  });

  test('goes straight there after a break', () => {
    const glide = new Glide();
    glide.apply(at(0), fix, 0);
    const moved = at(3);
    expect(glide.apply(moved, fix, 5000)[0].direction).toEqual(moved[0].direction);
  });
});

describe('chooseLabels', () => {
  const marker = (id: string, x: number, distance: number, y = 300) => ({
    sighting: { aircraft: plane(id, 0, distance), distance, bearing: 0, elevation: 0, altitude: 0 },
    x,
    y,
  });
  const markers = [marker('near', 100, 3), marker('close-by', 120, 4), marker('apart', 300, 9)];
  const scene = { markers, arrows: [] };

  test('labels the nearest of two overlapping planes', () => {
    expect([...chooseLabels(scene, new Set(), null)].sort()).toEqual(['apart', 'near']);
  });

  test('keeps an existing label when two planes farther out overlap', () => {
    const crowded = { markers: [...markers, marker('beside', 320, 10)], arrows: [] };
    expect(chooseLabels(crowded, new Set(), null).has('apart')).toBe(true);
    expect([...chooseLabels(crowded, new Set(['beside']), null)].sort()).toEqual(['beside', 'near']);
  });

  test('always labels the selected plane', () => {
    expect(chooseLabels(scene, new Set(['near']), 'close-by').has('close-by')).toBe(true);
  });

  test('never puts a label under a nearer triangle or an edge arrow', () => {
    const below = { markers: [marker('front', 100, 3, 340), marker('back', 100, 8)], arrows: [] };
    expect([...chooseLabels(below, new Set(), null)]).toEqual(['front']);

    const arrow = { ...marker('off-screen', 40, 5, 310), turn: Math.PI, rotation: 270 };
    const atEdge = { markers: [marker('front', 300, 3), marker('edge', 70, 8)], arrows: [arrow] };
    expect([...chooseLabels(atEdge, new Set(), null)]).toEqual(['front']);
  });

  test('labels the nearest plane even beside an edge arrow', () => {
    const arrow = { ...marker('off-screen', 40, 5, 310), turn: Math.PI, rotation: 270 };
    const nearEdge = { markers: [marker('nearest', 70, 2)], arrows: [arrow] };
    expect([...chooseLabels(nearEdge, new Set(), null)]).toEqual(['nearest']);
  });
});

test('distance includes height', () => {
  expect(length(toEastNorthUp(observer, { ...observer, altitude: 1100 }))).toBeCloseTo(1000, 3);
});
