import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { colors, TOUCH_SIZE } from '../theme';

interface Props {
  label: string;
  onPress: () => void;
  /** `panel` sits on the camera, `sheet` sits on the settings sheet. */
  kind?: 'primary' | 'panel' | 'sheet';
  /** Shown instead of the label, which is still read out by screen readers. */
  icon?: ReactNode;
}

export function Button({ label, onPress, kind = 'panel', icon }: Props) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.button,
        icon ? styles.iconOnly : null,
        styles[kind],
        pressed && styles.pressed,
      ]}
    >
      {icon ?? <Text style={[styles.text, kind === 'primary' && styles.primaryText]}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: TOUCH_SIZE,
    minWidth: TOUCH_SIZE,
    paddingHorizontal: 20,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconOnly: { paddingHorizontal: 0 },
  primary: { backgroundColor: colors.signal },
  panel: { backgroundColor: colors.panel },
  sheet: { backgroundColor: colors.raised },
  pressed: { opacity: 0.7 },
  text: { color: colors.text, fontSize: 16, fontWeight: '600' },
  primaryText: { color: colors.background },
});
