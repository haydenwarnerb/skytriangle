import { useRef } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';

import { elevationOf } from '../core/geo';
import { focalLength, Viewport } from '../core/projection';
import { DEG, Quat, rotate } from '../core/vector';
import { Alignment } from './TrafficOverlay';

interface Props {
  alignment: Alignment;
  orientationAt: (time: number) => Quat | null;
  viewport: Viewport;
  onChange: (alignment: Alignment) => void;
}

const CAMERA_DIRECTION = { x: 0, y: 0, z: -1 };

/** Covers the screen in align mode. Dragging slides every triangle along with your finger. */
export function AlignLayer(props: Props) {
  const latest = useRef(props);
  latest.current = props;
  const start = useRef(props.alignment);

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        start.current = latest.current.alignment;
      },
      onPanResponderMove: (_, { dx, dy }) => {
        const { orientationAt, viewport, onChange } = latest.current;
        const orientation = orientationAt(Date.now());
        const degreesPerPoint = 1 / focalLength(viewport) / DEG;
        const look = orientation && rotate(orientation, CAMERA_DIRECTION);
        // Looking up, the same turn covers less of the screen, so a drag needs a bigger turn.
        const narrowing = look ? Math.max(Math.cos(elevationOf(look) * DEG), 0.3) : 1;
        onChange({
          heading: start.current.heading - (dx * degreesPerPoint) / narrowing,
          pitch: start.current.pitch - dy * degreesPerPoint,
        });
      },
    }),
  ).current;

  return <View style={StyleSheet.absoluteFill} {...responder.panHandlers} />;
}
