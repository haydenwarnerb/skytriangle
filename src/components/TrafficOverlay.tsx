import { RefObject, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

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

interface Props {
  traffic: Aircraft[];
  fix: Fix;
  orientation: RefObject<Quat | null>;
  declination: number;
  alignment: Alignment;
  viewport: Viewport;
  arrowInsets: Insets;
  selectedId: string | null;
}

const FPS = 30;

/** Redraws every triangle and arrow about 30 times a second, on top of the camera. */
export function TrafficOverlay(props: Props) {
  const { traffic, fix, orientation, declination, alignment, viewport, selectedId } = props;
  const now = useFrame(FPS);
  const labels = useRef<Set<string>>(new Set());

  let scene: Scene = { markers: [], arrows: [] };
  if (orientation.current) {
    const pose = {
      orientation: turnClockwise(orientation.current, declination + alignment.heading),
      pitchOffset: alignment.pitch,
    };
    const sightings = locateTraffic(traffic, positionAt(fix, now), now);
    scene = buildScene(sightings, pose, viewport, props.arrowInsets, selectedId);
  }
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
