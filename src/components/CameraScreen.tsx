import { CameraView } from 'expo-camera';
import { useKeepAwake } from 'expo-keep-awake';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { expectedField } from '../core/compass';
import { locateTraffic, Sighting } from '../core/scene';
import { useObserver } from '../hooks/useObserver';
import { useOrientation } from '../hooks/useOrientation';
import { useSettings } from '../hooks/useSettings';
import { useTraffic } from '../hooks/useTraffic';
import { colors } from '../theme';
import { AlignLayer } from './AlignLayer';
import { Button } from './Button';
import { PlaneCard } from './PlaneCard';
import { PlaneListSheet } from './PlaneListSheet';
import { SettingsSheet } from './SettingsSheet';
import { StatusBanner } from './StatusBanner';
import { Alignment, TrafficOverlay } from './TrafficOverlay';

const NOT_ALIGNED: Alignment = { heading: 0, pitch: 0 };

/** The main screen: live camera with traffic drawn on top. */
export function CameraScreen() {
  useKeepAwake();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const { settings, change } = useSettings();
  const { position, tooFast } = useObserver();
  // Without a position nothing is downloaded or drawn, which is what pausing means.
  const observer = tooFast ? null : position;
  const traffic = useTraffic(observer, settings.range, settings.demo);

  const [alignment, setAlignment] = useState(NOT_ALIGNED);
  const [aligning, setAligning] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showPlanes, setShowPlanes] = useState(false);
  /** Fixed while the list is open, so rows don't move under your finger. */
  const [listedPlanes, setListedPlanes] = useState<Sighting[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // The magnetic field barely changes over 10 km, so only recalculate after a real move.
  const roughLatitude = observer && Math.round(observer.latitude * 10) / 10;
  const roughLongitude = observer && Math.round(observer.longitude * 10) / 10;
  const field = useMemo(
    () =>
      roughLatitude === null || roughLongitude === null
        ? null
        : expectedField({ latitude: roughLatitude, longitude: roughLongitude, altitude: 0 }),
    [roughLatitude, roughLongitude],
  );
  const { orientation, compass } = useOrientation(field);

  const planeCount = useMemo(
    () => (observer ? locateTraffic(traffic.aircraft, observer, Date.now()).length : 0),
    [traffic.aircraft, observer],
  );
  const selected = traffic.aircraft.find((aircraft) => aircraft.id === selectedId);
  const viewport = { width, height, fieldOfView: settings.fieldOfView };

  const openPlanes = () => {
    setListedPlanes(observer ? locateTraffic(traffic.aircraft, observer, Date.now()) : []);
    setShowPlanes(true);
  };
  const choosePlane = (id: string) => {
    setSelectedId(id);
    setShowPlanes(false);
  };

  return (
    <View style={styles.screen}>
      <CameraView style={StyleSheet.absoluteFill} facing="back" />

      {observer && field && (
        <TrafficOverlay
          traffic={traffic.aircraft}
          observer={observer}
          orientation={orientation}
          declination={field.declination}
          alignment={alignment}
          viewport={viewport}
          arrowInsets={{
            top: insets.top + 150,
            right: 44,
            bottom: insets.bottom + (selected ? 315 : 130),
            left: 44,
          }}
          selectedId={selectedId}
        />
      )}
      {aligning && !tooFast && (
        <AlignLayer
          alignment={alignment}
          orientation={orientation}
          viewport={viewport}
          onChange={setAlignment}
        />
      )}

      <View style={[styles.top, { top: insets.top + 12 }]} pointerEvents="box-none">
        <StatusBanner
          paused={tooFast}
          located={position !== null}
          compass={compass}
          traffic={traffic}
          planeCount={planeCount}
          range={settings.range}
          demo={settings.demo}
        />
        <Button label="Settings" icon={<SettingsIcon />} onPress={() => setShowSettings(true)} />
      </View>

      {!tooFast && (
        <View style={[styles.bottom, { bottom: insets.bottom + 16 }]} pointerEvents="box-none">
          {aligning ? (
            <>
              <View style={styles.hint} pointerEvents="none">
                <Text style={styles.hintText}>
                  Find a plane you can see. Drag until its triangle sits on it.
                </Text>
              </View>
              <View style={styles.actions}>
                <Button label="Reset" onPress={() => setAlignment(NOT_ALIGNED)} />
                <Button label="Done" kind="primary" onPress={() => setAligning(false)} />
              </View>
            </>
          ) : (
            <>
              {selected && observer && (
                <PlaneCard
                  aircraft={selected}
                  observer={observer}
                  onClose={() => setSelectedId(null)}
                />
              )}
              <View style={styles.actions}>
                <Button label="Planes" onPress={openPlanes} />
                <Button label="Align" onPress={() => setAligning(true)} />
              </View>
            </>
          )}
        </View>
      )}

      <PlaneListSheet
        visible={showPlanes && !tooFast}
        planes={listedPlanes}
        onSelect={choosePlane}
        onClose={() => setShowPlanes(false)}
      />
      <SettingsSheet
        visible={showSettings}
        settings={settings}
        onChange={change}
        onClose={() => setShowSettings(false)}
      />
    </View>
  );
}

function SettingsIcon() {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24">
      <Path
        d="M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5"
        stroke={colors.text}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  top: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  bottom: { position: 'absolute', left: 16, right: 16, gap: 12 },
  actions: { flexDirection: 'row', justifyContent: 'center', gap: 12 },
  hint: { backgroundColor: colors.panel, borderRadius: 14, padding: 16 },
  hintText: { color: colors.text, fontSize: 16, lineHeight: 22, textAlign: 'center' },
});
