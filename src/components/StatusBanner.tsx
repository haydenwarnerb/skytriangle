import { StyleSheet, Text, View } from 'react-native';

import { CompassState } from '../hooks/useOrientation';
import { TrafficState } from '../hooks/useTraffic';
import { colors } from '../theme';

interface Props {
  /** True while the phone moves too fast to be on the ground. */
  paused: boolean;
  located: boolean;
  compass: CompassState;
  traffic: TrafficState;
  planeCount: number;
  range: number;
  demo: boolean;
}

export function StatusBanner(props: Props) {
  return (
    <View style={styles.panel} accessibilityLiveRegion="polite">
      {props.demo && !props.paused && <Text style={styles.demo}>Demo. These planes are not real.</Text>}
      <Text style={styles.status}>{statusText(props)}</Text>
      {props.paused && (
        <Text style={styles.help}>
          SkyTriangle only works from the ground. It starts again when you slow down.
        </Text>
      )}
      {props.compass === 'disturbed' && !props.paused && (
        <Text style={styles.warning}>
          Compass is off. Move away from metal and wave the phone in a figure 8.
        </Text>
      )}
    </View>
  );
}

function statusText({ paused, located, compass, traffic, planeCount, range }: Props): string {
  if (paused) return 'Paused. You’re moving too fast.';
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
  help: { color: colors.text, fontSize: 15, lineHeight: 21 },
  demo: { color: colors.warning, fontSize: 14, fontWeight: '700' },
  warning: { color: colors.warning, fontSize: 14, lineHeight: 19 },
});
