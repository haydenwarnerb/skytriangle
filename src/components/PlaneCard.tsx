import { StyleSheet, Text, View } from 'react-native';

import { GeoPosition } from '../core/geo';
import { locateTraffic } from '../core/scene';
import { formatAltitude, formatDirection, formatDistance, formatSpeed } from '../format';
import { useFrame } from '../hooks/useFrame';
import { colors } from '../theme';
import { Aircraft } from '../traffic/types';
import { Button } from './Button';

interface Props {
  aircraft: Aircraft;
  observer: GeoPosition;
  onClose: () => void;
}

/** Details of the plane you chose, refreshed once a second. */
export function PlaneCard({ aircraft, observer, onClose }: Props) {
  const now = useFrame(1);
  const [sighting] = locateTraffic([aircraft], observer, now);
  if (!sighting) return null;

  const facts = [
    ['Distance', formatDistance(sighting.distance)],
    ['Altitude', formatAltitude(sighting.altitude)],
    ['Speed', formatSpeed(aircraft.groundSpeed)],
    ['Look', formatDirection(sighting.bearing, sighting.elevation)],
  ];

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title}>
          {aircraft.name}
          {aircraft.type && <Text style={styles.type}>{`  ${aircraft.type}`}</Text>}
        </Text>
        <Button
          kind="sheet"
          label="Close details"
          icon={<Text style={styles.close}>×</Text>}
          onPress={onClose}
        />
      </View>
      <View style={styles.facts}>
        {facts.map(([label, value]) => (
          <View key={label} style={styles.fact}>
            <Text style={styles.label}>{label}</Text>
            <Text style={styles.value}>{value}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.panel, borderRadius: 14, padding: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { color: colors.text, fontSize: 26, lineHeight: 30 },
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  type: { color: colors.textMuted, fontWeight: '500' },
  facts: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 },
  fact: { width: '50%' },
  label: { color: colors.textMuted, fontSize: 13 },
  value: { color: colors.text, fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
