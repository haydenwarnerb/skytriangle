import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { colors } from '../theme';

interface Props {
  name: string;
  /** Up to two lines. */
  detail: string;
  size: number;
  color: string;
  labelled: boolean;
  selected: boolean;
}

/** Triangle drawn so the plane sits at its visual centre, with an optional label below. */
export const PlaneTriangle = memo(function PlaneTriangle(props: Props) {
  const { name, detail, size, color, labelled, selected } = props;
  const height = size * 0.866;
  const pad = 6;
  const outline = `M ${size / 2 + pad} ${pad} L ${size + pad} ${height + pad} L ${pad} ${height + pad} Z`;

  return (
    <View style={styles.anchor} pointerEvents="none">
      <Svg
        width={size + pad * 2}
        height={height + pad * 2}
        style={{ position: 'absolute', left: -size / 2 - pad, top: (-height * 2) / 3 - pad }}
      >
        <Path d={outline} fill="none" stroke={colors.halo} strokeWidth={7} strokeLinejoin="round" />
        <Path
          d={outline}
          fill={selected ? `${color}33` : 'none'}
          stroke={color}
          strokeWidth={selected ? 4 : 2.5}
          strokeLinejoin="round"
        />
      </Svg>
      {labelled && (
        <View style={[styles.label, { top: height / 3 + pad }]}>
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
  label: { position: 'absolute', left: -LABEL_WIDTH / 2, width: LABEL_WIDTH, alignItems: 'center' },
  name: { ...shadow, color: colors.text, fontSize: 15, fontWeight: '700' },
  detail: { ...shadow, color: colors.text, fontSize: 13, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
