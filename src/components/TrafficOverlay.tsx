import { RefObject, useRef } from 'react';
import { GestureResponderEvent, Pressable, StyleSheet, View } from 'react-native';

import { GeoPosition } from '../core/geo';
import { chooseLabels } from '../core/labels';
import { turnClockwise } from '../core/orientation';
import { Viewport } from '../core/projection';
import { buildScene, Insets, locateTraffic, Marker, Scene, Sighting } from '../core/scene';
import { Quat } from '../core/vector';
import { formatDistance, formatSpeed } from '../format';
import { useFrame } from '../hooks/useFrame';
import { colors, NEARBY_NM } from '../theme';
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
  observer: GeoPosition;
  orientation: RefObject<Quat | null>;
  declination: number;
  alignment: Alignment;
  viewport: Viewport;
  arrowInsets: Insets;
  range: number;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

const FPS = 30;
const TAP_RADIUS = 60;

/** Redraws every triangle and arrow about 30 times a second, on top of the camera. */
export function TrafficOverlay(props: Props) {
  const { traffic, observer, orientation, declination, alignment, viewport, selectedId } = props;
  const now = useFrame(FPS);
  const labels = useRef<Set<string>>(new Set());

  let scene: Scene = { markers: [], arrows: [] };
  if (orientation.current) {
    const pose = {
      orientation: turnClockwise(orientation.current, declination + alignment.heading),
      pitchOffset: alignment.pitch,
    };
    const sightings = locateTraffic(traffic, observer, props.range, now);
    scene = buildScene(sightings, pose, viewport, props.arrowInsets, selectedId);
  }
  labels.current = chooseLabels(scene, labels.current, selectedId);

  const handleTap = ({ nativeEvent }: GestureResponderEvent) => {
    const nearest = nearestMarker(scene.markers, nativeEvent.pageX, nativeEvent.pageY);
    props.onSelect(nearest?.sighting.aircraft.id ?? null);
  };

  return (
    <Pressable style={StyleSheet.absoluteFill} onPress={handleTap} accessible={false}>
      {/* Farthest first, so nearer planes are drawn on top. */}
      {[...scene.markers].reverse().map(({ sighting, x, y, size }) => {
        const { id, name } = sighting.aircraft;
        return (
          <View key={id} pointerEvents="none" style={[styles.item, moveTo(x, y)]}>
            <PlaneTriangle
              name={name}
              detail={labelDetail(sighting)}
              size={size}
              color={markerColor(sighting)}
              labelled={labels.current.has(id)}
              selected={id === selectedId}
            />
          </View>
        );
      })}
      {scene.arrows.map(({ sighting, x, y, rotation }) => (
        <View key={sighting.aircraft.id} pointerEvents="none" style={[styles.item, moveTo(x, y)]}>
          <EdgeArrow
            name={sighting.aircraft.name}
            distance={formatDistance(sighting.distance)}
            rotation={Math.round(rotation)}
            color={markerColor(sighting)}
          />
        </View>
      ))}
    </Pressable>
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

const markerColor = ({ distance }: Sighting) =>
  distance <= NEARBY_NM ? colors.nearby : colors.signal;

function nearestMarker(markers: Marker[], x: number, y: number): Marker | undefined {
  const gap = (marker: Marker) => Math.hypot(marker.x - x, marker.y - y);
  return markers.filter((marker) => gap(marker) < TAP_RADIUS).sort((a, b) => gap(a) - gap(b))[0];
}

const styles = StyleSheet.create({
  item: { position: 'absolute', left: 0, top: 0 },
});
