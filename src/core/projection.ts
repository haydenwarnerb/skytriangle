/** Maps a direction in the sky to a point on the camera picture. */

import { conjugate, DEG, Quat, rotate, Vec3 } from './vector';

export interface Viewport {
  width: number;
  height: number;
  /** Camera's angle of view along the long side of its full picture, in degrees. */
  fieldOfView: number;
}

export interface CameraPose {
  /** Phone axes to east/north/up axes, relative to true north. */
  orientation: Quat;
  /** Manual up/down correction in degrees. Positive moves markers up the screen. */
  pitchOffset: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
  /** False when the direction is behind the camera, where x and y have no meaning. */
  inFront: boolean;
  /** Which way to turn to find it, in radians: 0 = right, PI / 2 = up. */
  turn: number;
}

/** Both platforms preview a 4:3 picture, enlarged until it covers the screen. */
const PICTURE_ASPECT = 4 / 3;

/** Distance from the eye to the screen, in screen points, that matches the camera's view. */
export function focalLength({ width, height, fieldOfView }: Viewport): number {
  const pictureHeight = Math.max(height, width * PICTURE_ASPECT);
  return pictureHeight / 2 / Math.tan((fieldOfView / 2) * DEG);
}

export function project(direction: Vec3, pose: CameraPose, viewport: Viewport): ScreenPoint {
  const phone = rotate(conjugate(pose.orientation), direction);
  const sin = Math.sin(pose.pitchOffset * DEG);
  const cos = Math.cos(pose.pitchOffset * DEG);
  const right = phone.x;
  const up = phone.y * cos - phone.z * sin;
  const forward = -(phone.y * sin + phone.z * cos);

  const inFront = forward > 1e-6 * Math.hypot(right, up);
  const perspective = inFront ? focalLength(viewport) / forward : 0;
  return {
    x: viewport.width / 2 + right * perspective,
    y: viewport.height / 2 - up * perspective,
    inFront,
    turn: Math.atan2(up, right),
  };
}
