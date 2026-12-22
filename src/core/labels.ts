/** Picks which triangles get a text label so that everything on screen stays readable. */

import { EdgeArrow, Marker, Scene, TRIANGLE_SIZE } from './scene';

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const LABEL_WIDTH = 104;
const LABEL_HEIGHT = 54;

/**
 * The plane you chose and the nearest one are always labelled. After those, a label already
 * on screen keeps its place, so labels don't flicker when two planes are about equally far away.
 */
export function chooseLabels(
  { markers, arrows }: Scene,
  previous: ReadonlySet<string>,
  selectedId: string | null,
): Set<string> {
  const nearestDistance = Math.min(...markers.map((marker) => marker.sighting.distance));
  const rank = ({ sighting }: Marker): number => {
    if (sighting.aircraft.id === selectedId) return 0;
    if (sighting.distance === nearestDistance) return 1;
    return previous.has(sighting.aircraft.id) ? 2 : 3;
  };
  const ordered = [...markers].sort(
    (a, b) => rank(a) - rank(b) || a.sighting.distance - b.sighting.distance,
  );

  const taken = arrows.map(arrowBox);
  const labelled = new Set<string>();
  for (const marker of ordered) {
    const { aircraft, distance } = marker.sighting;
    const alwaysLabelled = rank(marker) <= 1;
    const box = labelBox(marker);
    const nearerTriangles = markers
      .filter((other) => other.sighting.distance < distance)
      .map(triangleBox);
    const blocked = [...taken, ...nearerTriangles].some((other) => overlap(box, other));
    if (blocked && !alwaysLabelled) continue;
    taken.push(box);
    labelled.add(aircraft.id);
  }
  return labelled;
}

/** The label sits just below the triangle, whose centre is a third of the way up. */
function labelBox({ x, y }: Marker): Box {
  const top = y + TRIANGLE_SIZE * 0.29 + 6;
  return {
    left: x - LABEL_WIDTH / 2,
    right: x + LABEL_WIDTH / 2,
    top,
    bottom: top + LABEL_HEIGHT,
  };
}

function triangleBox({ x, y }: Marker): Box {
  return {
    left: x - TRIANGLE_SIZE / 2,
    right: x + TRIANGLE_SIZE / 2,
    top: y - TRIANGLE_SIZE * 0.58,
    bottom: y + TRIANGLE_SIZE * 0.29,
  };
}

function arrowBox({ x, y }: EdgeArrow): Box {
  return { left: x - 28, right: x + 28, top: y - 17, bottom: y + 48 };
}

const overlap = (a: Box, b: Box): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
