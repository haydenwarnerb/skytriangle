import { StyleSheet, Text, View } from 'react-native';

import { MotionMode } from '../core/orientation';
import { CompassState } from '../hooks/useOrientation';
import { TrafficState } from '../hooks/useTraffic';
import { colors } from '../theme';

interface Props {
  located: boolean;
  /** True when the phone only shares a rough location. */
  approximate: boolean;
  mode: MotionMode;
  compass: CompassState;
  traffic: TrafficState;
  planeCount: number;
  range: number;
  demo: boolean;
}

export function StatusBanner(props: Props) {
  return (
    <View style={styles.panel} accessibilityLiveRegion="polite">
      {props.demo && <Text style={styles.demo}>Demo. These planes are not real.</Text>}
      <Text style={styles.status}>{statusText(props)}</Text>
      {props.approximate && (
        <Text style={styles.warning}>
          Your location is only approximate. Turn on Precise Location in your phone’s settings.
        </Text>
      )}
      {props.mode !== 'onFoot' && (
        <Text style={styles.note}>Car mode. For passengers, not the driver.</Text>
      )}
      {props.mode === 'settling' && (
        <Text style={styles.warning}>
          Finding direction. It locks on as the car turns or changes speed, or tap Align.
        </Text>
      )}
      {props.mode === 'onFoot' && props.compass === 'disturbed' && (
        <Text style={styles.warning}>
          Compass is off. Move away from metal and wave the phone in a figure 8.
        </Text>
      )}
    </View>
  );
}

function statusText({ located, compass, traffic, planeCount, range }: Props): string {
  if (!located) return 'Finding your location…';
  if (compass === 'searching') return 'Finding north. Wave the phone in a figure 8.';
  if (!traffic.loaded) return traffic.offline ? 'Can’t reach live traffic. Retrying…' : 'Loading planes…';
  if (traffic.offline) return 'Connection lost. Showing last known planes.';
  if (planeCount === 0) return `No planes within ${range} nm`;
  return `${planeCount} ${planeCount === 1 ? 'plane' : 'planes'} within ${range} nm`;
}

const styles = StyleSheet.create({
  panel: {
    flexShrink: 1,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: colors.panel,
    gap: 4,
  },
  status: { color: colors.text, fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] },
  note: { color: colors.textMuted, fontSize: 14, lineHeight: 19 },
  demo: { color: colors.warning, fontSize: 14, fontWeight: '700' },
  warning: { color: colors.warning, fontSize: 14, lineHeight: 19 },
});
