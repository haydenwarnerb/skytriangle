import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

import { Fix } from '../core/travel';

/** Speed and direction from a reading worse than this, in metres, can't be trusted. */
const ROUGH_METERS = 100;

/** The phone's own position and movement, about once a second. Null until the first GPS reading. */
export function useObserver(): Fix | null {
  const [fix, setFix] = useState<Fix | null>(null);

  useEffect(() => {
    let stopped = false;
    let subscription: Location.LocationSubscription | undefined;

    Location.watchPositionAsync(
      { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 0, timeInterval: 1000 },
      ({ coords, timestamp }) => {
        const accuracy = coords.accuracy ?? Infinity;
        setFix((previous) => ({
          position: {
            latitude: coords.latitude,
            longitude: coords.longitude,
            // Some readings have no height. Keep the last good one.
            altitude: coords.altitude ?? previous?.position.altitude ?? 0,
          },
          speed: accuracy < ROUGH_METERS ? coords.speed : null,
          course: coords.heading,
          accuracy,
          time: timestamp,
        }));
      },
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

  return fix;
}
