import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

import { GeoPosition } from '../core/geo';
import { isTooFast } from '../core/ground';

export interface ObserverState {
  /** The phone's own position, or null until the first GPS fix. */
  position: GeoPosition | null;
  /** True while the phone moves too fast to be on the ground. */
  tooFast: boolean;
}

export function useObserver(): ObserverState {
  const [observer, setObserver] = useState<ObserverState>({ position: null, tooFast: false });

  useEffect(() => {
    let stopped = false;
    let subscription: Location.LocationSubscription | undefined;

    Location.watchPositionAsync(
      { accuracy: Location.Accuracy.Highest, distanceInterval: 5, timeInterval: 2000 },
      ({ coords }) =>
        setObserver((previous) => ({
          position: {
            latitude: coords.latitude,
            longitude: coords.longitude,
            // Some fixes have no height. Keep the last good one.
            altitude: coords.altitude ?? previous.position?.altitude ?? 0,
          },
          tooFast: isTooFast(previous.tooFast, coords.speed),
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
