import { Linking, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FIELD_OF_VIEW, RANGE_OPTIONS, Settings } from '../hooks/useSettings';
import { colors, TOUCH_SIZE } from '../theme';
import { Button } from './Button';

interface Props {
  visible: boolean;
  settings: Settings;
  onChange: (update: Partial<Settings>) => void;
  onClose: () => void;
}

export function SettingsSheet({ visible, settings, onChange, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const setFieldOfView = (degrees: number) =>
    onChange({ fieldOfView: Math.min(FIELD_OF_VIEW.max, Math.max(FIELD_OF_VIEW.min, degrees)) });

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close settings" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.header}>
          <Text style={styles.title}>Settings</Text>
          <Button kind="sheet" label="Done" onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.group}>
            <Text style={styles.heading}>Show planes within</Text>
            <View style={styles.options}>
              {RANGE_OPTIONS.map((range) => {
                const selected = range === settings.range;
                return (
                  <Pressable
                    key={range}
                    onPress={() => onChange({ range })}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    style={[styles.option, selected && styles.optionSelected]}
                  >
                    <Text style={[styles.optionText, selected && styles.optionTextSelected]}>
                      {range} nm
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.group}>
            <View style={styles.row}>
              <Text style={styles.heading}>Camera view angle</Text>
              <View style={styles.stepper}>
                <Button
                  kind="sheet"
                  label="Narrower view angle"
                  icon={<Text style={styles.step}>−</Text>}
                  onPress={() => setFieldOfView(settings.fieldOfView - 1)}
                />
                <Text style={styles.stepValue}>{settings.fieldOfView}°</Text>
                <Button
                  kind="sheet"
                  label="Wider view angle"
                  icon={<Text style={styles.step}>+</Text>}
                  onPress={() => setFieldOfView(settings.fieldOfView + 1)}
                />
              </View>
            </View>
            <Text style={styles.help}>
              Change this if triangles match planes in the middle of the screen but not near the
              edges.
            </Text>
          </View>

          <View style={styles.group}>
            <View style={styles.row}>
              <Text style={styles.heading}>Demo planes</Text>
              <Switch
                value={settings.demo}
                onValueChange={(demo) => onChange({ demo })}
                trackColor={{ true: colors.nearby }}
                accessibilityLabel="Demo planes"
              />
            </View>
            <Text style={styles.help}>
              Swaps live traffic for six pretend planes circling you. Works without internet.
            </Text>
          </View>

          <View style={styles.group}>
            <Text style={styles.heading}>About the data</Text>
            <Text style={styles.help}>
              Live positions come from volunteers at{' '}
              <Text style={styles.link} onPress={() => Linking.openURL('https://adsb.lol')}>
                adsb.lol
              </Text>{' '}
              (ODbL license), with{' '}
              <Text style={styles.link} onPress={() => Linking.openURL('https://adsb.fi')}>
                adsb.fi
              </Text>{' '}
              as a backup. They receive your location rounded to about 1 km.
            </Text>
            <Text style={styles.help}>
              Not every plane appears, and positions can be late or wrong. Don’t use this app to
              avoid other aircraft.
            </Text>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  sheet: {
    maxHeight: '85%',
    backgroundColor: colors.panelSolid,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: colors.text, fontSize: 22, fontWeight: '700' },
  content: { paddingTop: 12, paddingBottom: 12, gap: 28 },
  group: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heading: { color: colors.text, fontSize: 17, fontWeight: '600' },
  help: { color: colors.textMuted, fontSize: 15, lineHeight: 21 },
  link: { color: colors.signal, textDecorationLine: 'underline' },
  options: { flexDirection: 'row', gap: 8 },
  option: {
    flex: 1,
    minHeight: TOUCH_SIZE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionSelected: { backgroundColor: colors.signal, borderColor: colors.signal },
  optionText: { color: colors.text, fontSize: 16, fontWeight: '600' },
  optionTextSelected: { color: colors.background },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  step: { color: colors.text, fontSize: 24, fontWeight: '500' },
  stepValue: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '600',
    minWidth: 44,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
});
