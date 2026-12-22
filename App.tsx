import { useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { CameraScreen } from './src/components/CameraScreen';
import { PermissionScreen } from './src/components/PermissionScreen';
import { colors } from './src/theme';

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <View style={styles.app}>
        <Main />
      </View>
    </SafeAreaProvider>
  );
}

function Main() {
  const [camera, requestCamera, recheckCamera] = useCameraPermissions();
  const [location, requestLocation, recheckLocation] = Location.useForegroundPermissions();

  // Notice when permissions were changed in the phone's settings.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      recheckCamera();
      recheckLocation();
    });
    return () => subscription.remove();
  }, [recheckCamera, recheckLocation]);

  if (!camera || !location) return null;
  if (camera.granted && location.granted) return <CameraScreen />;

  const blocked = [camera, location].some(
    (permission) => !permission.granted && !permission.canAskAgain,
  );
  const request = async () => {
    await requestCamera();
    await requestLocation();
  };
  return <PermissionScreen blocked={blocked} onRequest={request} />;
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.background },
});
