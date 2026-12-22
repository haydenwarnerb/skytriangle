import { StyleSheet, Text, View } from 'react-native';

import { compassPoint, GeoPosition } from '../core/geo';
import { locateTraffic } from '../core/scene';
import { formatAltitude, formatDistance, formatSpeed } from '../format';
import { useFrame } from '../hooks/useFrame';
import { colors } from '../theme';
import { Aircraft } from '../traffic/types';

interface Props {
  aircraft: Aircraft;
  observer: GeoPosition;
}

/** Details of the plane you tapped, refreshed once a second. */
export function PlaneCard({ aircraft, observer }: Props) {
  const now = useFrame(1);
  const [sighting] = locateTraffic([aircraft], observer, Infinity, now);
  if (!sighting) return null;

  const up = Math.round(sighting.elevation);
  const facts = [
    ['Distance', formatDistance(sighting.distance)],
    ['Altitude', formatAltitude(sighting.altitude)],
    ['Speed', formatSpeed(aircraft.groundSpeed)],
    ['Look', `${compassPoint(sighting.bearing)}, ${Math.abs(up)}° ${up < 0 ? 'down' : 'up'}`],
  ];

  return (
    <View style={styles.card}>
      <Text style={styles.title}>
        {aircraft.name}
        {aircraft.type && <Text style={styles.type}>{`  ${aircraft.type}`}</Text>}
      </Text>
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
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  type: { color: colors.textMuted, fontWeight: '500' },
  facts: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 },
  fact: { width: '50%' },
  label: { color: colors.textMuted, fontSize: 13 },
  value: { color: colors.text, fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
