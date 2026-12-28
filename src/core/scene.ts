/**
 * Decides what to draw for one frame: a triangle for each plane in view and
 * an edge arrow toward the nearest planes that are out of view.
 */

import { Aircraft } from '../traffic/types';
import { bearingOf, elevationOf, GeoPosition, METERS_PER_NM, toEastNorthUp } from './geo';
import { MAX_AGE_SECONDS, predictPosition, secondsSinceReport } from './predict';
import { CameraPose, project, Viewport } from './projection';
import { length } from './vector';

export interface Sighting {
  aircraft: Aircraft;
  /** Straight-line distance in nautical miles. */
  distance: number;
  /** Direction to look, in degrees from true north. */
  bearing: number;
  /** Angle above the horizon, in degrees. */
  elevation: number;
  /** Predicted altitude in metres. */
  altitude: number;
}

export interface Marker {
  sighting: Sighting;
  x: number;
  y: number;
}

export interface EdgeArrow {
  sighting: Sighting;
  x: number;
  y: number;
  /** Which way to turn to find the plane, in radians: 0 = right, PI / 2 = up. */
  turn: number;
  /** Direction the arrow points, in degrees clockwise from the top of the screen. */
  rotation: number;
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Scene {
  markers: Marker[];
  arrows: EdgeArrow[];
}

/** Width of every triangle. It is the same however far away the plane is. */
export const TRIANGLE_SIZE = 56;

const MAX_MARKERS = 40;
const MAX_ARROWS = 3;
/** Arrows closer together than this would cover each other, so only the nearest plane gets one. */
const ARROW_SPACING = 68;
/** A triangle stays until its plane is this far off the screen, so it doesn't flicker at the edge. */
const EDGE_MARGIN = 24;

const EMPTY: Scene = { markers: [], arrows: [] };

/** Where every plane is right now, nearest first. */
export function locateTraffic(
  traffic: Aircraft[],
  observer: GeoPosition,
  now: number,
): (Sighting & { direction: ReturnType<typeof toEastNorthUp> })[] {
  return traffic
    .filter((aircraft) => secondsSinceReport(aircraft, now) <= MAX_AGE_SECONDS)
    .map((aircraft) => {
      const position = predictPosition(aircraft, now);
      const direction = toEastNorthUp(observer, position);
      return {
        aircraft,
        direction,
        distance: length(direction) / METERS_PER_NM,
        bearing: bearingOf(direction),
        elevation: elevationOf(direction),
        altitude: position.altitude,
      };
    })
    .sort((a, b) => a.distance - b.distance);
}

/**
 * `previous` is the last frame. `ease` is how far arrows swing toward their new place, from 0 to 1.
 * Turning past a plane right behind you moves its arrow from one side to the other, and without
 * easing it would blink across.
 */
export function buildScene(
  sightings: ReturnType<typeof locateTraffic>,
  pose: CameraPose,
  viewport: Viewport,
  arrowInsets: Insets,
  selectedId: string | null,
  previous: Scene = EMPTY,
  ease = 1,
): Scene {
  const wasInView = new Set(previous.markers.map(({ sighting }) => sighting.aircraft.id));
  const lastTurn = new Map(previous.arrows.map(({ sighting, turn }) => [sighting.aircraft.id, turn]));
  const markers: Marker[] = [];
  const outOfView: EdgeArrow[] = [];

  for (const { direction, ...sighting } of sightings) {
    const point = project(direction, pose, viewport);
    const { id } = sighting.aircraft;
    const margin = wasInView.has(id) ? EDGE_MARGIN : 0;
    const inView =
      point.inFront &&
      point.x >= -margin &&
      point.x <= viewport.width + margin &&
      point.y >= -margin &&
      point.y <= viewport.height + margin;

    if (inView) {
      markers.push({ sighting, x: point.x, y: point.y });
    } else {
      const turn = swing(lastTurn.get(id) ?? point.turn, point.turn, ease);
      outOfView.push({ sighting, turn, ...edgePoint(turn, viewport, arrowInsets) });
    }
  }

  // The plane you chose keeps its arrow even when others are closer.
  const selected = outOfView.filter((arrow) => arrow.sighting.aircraft.id === selectedId);
  const others = outOfView.filter((arrow) => arrow.sighting.aircraft.id !== selectedId);
  return {
    markers: markers.slice(0, MAX_MARKERS),
    arrows: spreadOut([...selected, ...others]).slice(0, MAX_ARROWS),
  };
}

/** Part of the way from one angle to another, the short way around. */
function swing(from: number, to: number, share: number): number {
  const difference = to - from;
  return from + Math.atan2(Math.sin(difference), Math.cos(difference)) * share;
}

function spreadOut(arrows: EdgeArrow[]): EdgeArrow[] {
  const kept: EdgeArrow[] = [];
  for (const arrow of arrows) {
    if (kept.every((other) => Math.hypot(other.x - arrow.x, other.y - arrow.y) >= ARROW_SPACING)) {
      kept.push(arrow);
    }
  }
  return kept;
}

/** Point on the inset screen border in the direction you need to turn. */
function edgePoint(turn: number, viewport: Viewport, insets: Insets) {
  const left = insets.left;
  const right = viewport.width - insets.right;
  const top = insets.top;
  const bottom = viewport.height - insets.bottom;
  const centerX = (left + right) / 2;
  const centerY = (top + bottom) / 2;
  const dx = Math.cos(turn);
  const dy = -Math.sin(turn);
  const reach = Math.min(
    (right - left) / 2 / Math.max(Math.abs(dx), 1e-6),
    (bottom - top) / 2 / Math.max(Math.abs(dy), 1e-6),
  );
  return {
    x: centerX + dx * reach,
    y: centerY + dy * reach,
    rotation: 90 - (turn * 180) / Math.PI,
  };
}
