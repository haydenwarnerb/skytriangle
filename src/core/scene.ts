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
  /** Width of the triangle. */
  size: number;
}

export interface EdgeArrow {
  sighting: Sighting;
  x: number;
  y: number;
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

const MAX_MARKERS = 40;
const MAX_ARROWS = 3;
/** Arrows closer together than this would cover each other, so only the nearest plane gets one. */
const ARROW_SPACING = 68;

/** Where every plane within `range` nautical miles is right now, nearest first. */
export function locateTraffic(
  traffic: Aircraft[],
  observer: GeoPosition,
  range: number,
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
    .filter((sighting) => sighting.distance <= range)
    .sort((a, b) => a.distance - b.distance);
}

export function buildScene(
  sightings: ReturnType<typeof locateTraffic>,
  pose: CameraPose,
  viewport: Viewport,
  arrowInsets: Insets,
  selectedId: string | null,
): Scene {
  const markers: Marker[] = [];
  const outOfView: EdgeArrow[] = [];

  for (const { direction, ...sighting } of sightings) {
    const point = project(direction, pose, viewport);
    const inView =
      point.inFront &&
      point.x >= 0 &&
      point.x <= viewport.width &&
      point.y >= 0 &&
      point.y <= viewport.height;

    if (inView) {
      markers.push({ sighting, x: point.x, y: point.y, size: triangleSize(sighting.distance) });
    } else {
      outOfView.push({ sighting, ...edgePoint(point.turn, viewport, arrowInsets) });
    }
  }

  // The plane you tapped keeps its arrow even when others are closer.
  const selected = outOfView.filter((arrow) => arrow.sighting.aircraft.id === selectedId);
  const others = outOfView.filter((arrow) => arrow.sighting.aircraft.id !== selectedId);
  return {
    markers: markers.slice(0, MAX_MARKERS),
    arrows: spreadOut([...selected, ...others]).slice(0, MAX_ARROWS),
  };
}

/** Nearer planes look bigger, so their triangles are too. Rounded so they redraw rarely. */
function triangleSize(distance: number): number {
  const size = 40 + 90 / Math.max(distance, 1);
  return Math.round(size / 4) * 4;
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
