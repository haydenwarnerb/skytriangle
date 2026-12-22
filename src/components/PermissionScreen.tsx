import { Linking, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { colors } from '../theme';
import { Button } from './Button';

interface Props {
  /** True once the phone will no longer show its own permission prompt. */
  blocked: boolean;
  onRequest: () => void;
}

export function PermissionScreen({ blocked, onRequest }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.screen, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
      <View style={styles.message}>
        <Svg width={72} height={64} viewBox="0 0 72 64">
          <Path
            d="M36 5 L67 59 L5 59 Z"
            fill="none"
            stroke={colors.signal}
            strokeWidth={5}
            strokeLinejoin="round"
          />
        </Svg>
        <Text style={styles.title}>Point your phone at the sky to find planes</Text>
        <Text style={styles.body}>
          SkyTriangle uses your camera to show the sky and your location to work out where each plane
          should be. The camera picture never leaves your phone.
        </Text>
        <Text style={styles.body}>
          It’s for spotting planes from the ground. Don’t use it to avoid other aircraft.
        </Text>
        {blocked && (
          <Text style={styles.body}>
            Camera or location access is off. Turn both on in your phone’s settings, then come back.
          </Text>
        )}
      </View>
      {blocked ? (
        <Button kind="primary" label="Open phone settings" onPress={() => Linking.openSettings()} />
      ) : (
        <Button kind="primary" label="Continue" onPress={onRequest} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, paddingHorizontal: 24 },
  message: { flex: 1, justifyContent: 'center', gap: 16 },
  title: { color: colors.text, fontSize: 30, lineHeight: 36, fontWeight: '700', marginTop: 8 },
  body: { color: colors.textMuted, fontSize: 17, lineHeight: 25 },
});
