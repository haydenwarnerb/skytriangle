import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

import { GeoPosition } from '../core/geo';

/** The phone's own position, or null until the first GPS fix. */
export function useObserver(): GeoPosition | null {
  const [observer, setObserver] = useState<GeoPosition | null>(null);

  useEffect(() => {
    let stopped = false;
    let subscription: Location.LocationSubscription | undefined;

    Location.watchPositionAsync(
      { accuracy: Location.Accuracy.Highest, distanceInterval: 5, timeInterval: 2000 },
      ({ coords }) =>
        setObserver((previous) => ({
          latitude: coords.latitude,
          longitude: coords.longitude,
          // Some fixes have no height. Keep the last good one.
          altitude: coords.altitude ?? previous?.altitude ?? 0,
        })),
    )
      .then((started) => {
        if (stopped) started.remove();
        else subscription = started;
      })
      .catch(() => {}); // Location is switched off. The status bar keeps saying it is looking.

    return () => {
      stopped = true;
      subscription?.remove();
    };
  }, []);

  return observer;
}
