import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { TRIANGLE_SIZE } from '../core/scene';
import { colors } from '../theme';

interface Props {
  name: string;
  /** Up to two lines. */
  detail: string;
  labelled: boolean;
  selected: boolean;
}

const HEIGHT = TRIANGLE_SIZE * 0.866;
const PAD = 6;
const OUTLINE =
  `M ${TRIANGLE_SIZE / 2 + PAD} ${PAD} ` +
  `L ${TRIANGLE_SIZE + PAD} ${HEIGHT + PAD} L ${PAD} ${HEIGHT + PAD} Z`;

/** Triangle drawn so the plane sits at its visual centre, with an optional label below. */
export const PlaneTriangle = memo(function PlaneTriangle({ name, detail, labelled, selected }: Props) {
  return (
    <View style={styles.anchor} pointerEvents="none">
      <Svg width={TRIANGLE_SIZE + PAD * 2} height={HEIGHT + PAD * 2} style={styles.triangle}>
        <Path d={OUTLINE} fill="none" stroke={colors.halo} strokeWidth={7} strokeLinejoin="round" />
        <Path
          d={OUTLINE}
          fill={selected ? `${colors.signal}33` : 'none'}
          stroke={colors.signal}
          strokeWidth={selected ? 4 : 2.5}
          strokeLinejoin="round"
        />
      </Svg>
      {labelled && (
        <View style={styles.label}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          <Text style={styles.detail} numberOfLines={2}>
            {detail}
          </Text>
        </View>
      )}
    </View>
  );
});

const LABEL_WIDTH = 160;

const shadow = { textShadowColor: 'rgba(0, 0, 0, 0.9)', textShadowRadius: 4 };

const styles = StyleSheet.create({
  anchor: { width: 0, height: 0 },
  triangle: {
    position: 'absolute',
    left: -TRIANGLE_SIZE / 2 - PAD,
    top: (-HEIGHT * 2) / 3 - PAD,
  },
  label: {
    position: 'absolute',
    top: HEIGHT / 3 + PAD,
    left: -LABEL_WIDTH / 2,
    width: LABEL_WIDTH,
    alignItems: 'center',
  },
  name: { ...shadow, color: colors.text, fontSize: 15, fontWeight: '700' },
  detail: { ...shadow, color: colors.text, fontSize: 13, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
