import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Glide } from '../core/glide';
import { chooseLabels } from '../core/labels';
import { turnClockwise } from '../core/orientation';
import { Viewport } from '../core/projection';
import { buildScene, Insets, locateTraffic, Scene, Sighting } from '../core/scene';
import { Fix, positionAt } from '../core/travel';
import { Quat } from '../core/vector';
import { formatDistance, formatSpeed } from '../format';
import { useFrame } from '../hooks/useFrame';
import { Aircraft } from '../traffic/types';
import { EdgeArrow } from './EdgeArrow';
import { PlaneTriangle } from './PlaneTriangle';

/** Manual correction made in align mode, in degrees. */
export interface Alignment {
  heading: number;
  pitch: number;
}

const EMPTY: Scene = { markers: [], arrows: [] };

interface Props {
  traffic: Aircraft[];
  fix: Fix;
  orientationAt: (time: number) => Quat | null;
  declination: number;
  alignment: Alignment;
  viewport: Viewport;
  arrowInsets: Insets;
  selectedId: string | null;
}

const FPS = 60;
/** The camera picture reaches the screen slightly late, so triangles wait about as long. */
const CAMERA_DELAY_MS = 40;
/** How quickly edge arrows swing to a new place. */
const ARROW_SECONDS = 0.15;

/** Redraws every triangle and arrow about 60 times a second, on top of the camera. */
export function TrafficOverlay(props: Props) {
  const { traffic, fix, orientationAt, declination, alignment, viewport, selectedId } = props;
  const now = useFrame(FPS);
  const labels = useRef<Set<string>>(new Set());
  const [glide] = useState(() => new Glide());
  const last = useRef({ scene: EMPTY, now });

  let scene = EMPTY;
  const orientation = orientationAt(now - CAMERA_DELAY_MS);
  if (orientation) {
    const pose = {
      orientation: turnClockwise(orientation, declination + alignment.heading),
      pitchOffset: alignment.pitch,
    };
    const sightings = glide.apply(locateTraffic(traffic, positionAt(fix, now), now), fix, now);
    const ease = 1 - Math.exp(-(now - last.current.now) / 1000 / ARROW_SECONDS);
    scene = buildScene(sightings, pose, viewport, props.arrowInsets, selectedId, last.current.scene, ease);
  }
  last.current = { scene, now };
  labels.current = chooseLabels(scene, labels.current, selectedId);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* Farthest first, so nearer planes are drawn on top. */}
      {[...scene.markers].reverse().map(({ sighting, x, y }) => {
        const { id, name } = sighting.aircraft;
        return (
          <View key={id} style={[styles.item, moveTo(x, y)]}>
            <PlaneTriangle
              name={name}
              detail={labelDetail(sighting)}
              labelled={labels.current.has(id)}
              selected={id === selectedId}
            />
          </View>
        );
      })}
      {scene.arrows.map(({ sighting, x, y, rotation }) => (
        <View key={sighting.aircraft.id} style={[styles.item, moveTo(x, y)]}>
          <EdgeArrow
            name={sighting.aircraft.name}
            distance={formatDistance(sighting.distance)}
            rotation={Math.round(rotation)}
          />
        </View>
      ))}
    </View>
  );
}

const moveTo = (x: number, y: number) => ({
  transform: [{ translateX: x }, { translateY: y }],
});

/** Type and distance on one line, speed below. A speed of zero means the plane isn't sending one. */
function labelDetail({ aircraft, distance }: Sighting): string {
  const summary = [aircraft.type, formatDistance(distance)].filter(Boolean).join('  ');
  return aircraft.groundSpeed > 0 ? `${summary}\n${formatSpeed(aircraft.groundSpeed)}` : summary;
}

const styles = StyleSheet.create({
  item: { position: 'absolute', left: 0, top: 0 },
});
