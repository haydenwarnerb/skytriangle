import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Sighting } from '../core/scene';
import { formatDirection, formatDistance } from '../format';
import { colors } from '../theme';
import { Sheet } from './Sheet';

interface Props {
  visible: boolean;
  /** Nearest first. */
  planes: Sighting[];
  onSelect: (id: string) => void;
  onClose: () => void;
}

/** Every plane found, by name. Choosing one fills in its triangle and opens its details. */
export function PlaneListSheet({ visible, planes, onSelect, onClose }: Props) {
  return (
    <Sheet title="Planes" visible={visible} onClose={onClose}>
      {planes.length === 0 && <Text style={styles.empty}>No planes found yet.</Text>}
      {planes.map(({ aircraft, distance, bearing, elevation }) => (
        <Pressable
          key={aircraft.id}
          onPress={() => onSelect(aircraft.id)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <View>
            <Text style={styles.name}>{aircraft.name}</Text>
            <Text style={styles.detail}>{aircraft.type ?? 'Unknown type'}</Text>
          </View>
          <View style={styles.right}>
            <Text style={styles.name}>{formatDistance(distance)}</Text>
            <Text style={styles.detail}>{formatDirection(bearing, elevation)}</Text>
          </View>
        </Pressable>
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  empty: { color: colors.textMuted, fontSize: 16, paddingVertical: 12 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  pressed: { opacity: 0.6 },
  right: { alignItems: 'flex-end' },
  name: { color: colors.text, fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  detail: { color: colors.textMuted, fontSize: 14, lineHeight: 20, fontVariant: ['tabular-nums'] },
});
