import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { colors } from '../theme';

interface Props {
  name: string;
  distance: string;
  rotation: number;
  color: string;
}

const SIZE = 34;

/** Solid arrow at the edge of the screen showing which way to turn to find a plane. */
export const EdgeArrow = memo(function EdgeArrow({ name, distance, rotation, color }: Props) {
  return (
    <View style={styles.anchor} pointerEvents="none">
      <Svg
        width={SIZE}
        height={SIZE}
        viewBox="0 0 34 34"
        style={[styles.arrow, { transform: [{ rotate: `${rotation}deg` }] }]}
      >
        <Path
          d="M17 4 L28 28 L17 22 L6 28 Z"
          fill={color}
          stroke={colors.halo}
          strokeWidth={2.5}
          strokeLinejoin="round"
        />
      </Svg>
      <View style={styles.label}>
        <Text style={styles.text} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.text} numberOfLines={1}>
          {distance}
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  anchor: { width: 0, height: 0 },
  arrow: { position: 'absolute', left: -SIZE / 2, top: -SIZE / 2 },
  label: { position: 'absolute', top: SIZE / 2, left: -40, width: 80, alignItems: 'center' },
  text: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    textShadowColor: 'rgba(0, 0, 0, 0.9)',
    textShadowRadius: 4,
  },
});
