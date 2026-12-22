import { Accelerometer, Gyroscope, Magnetometer } from 'expo-sensors';
import { RefObject, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { ExpectedField, isCompassDisturbed } from '../core/compass';
import { magneticDip, OrientationFilter } from '../core/orientation';
import { length, Quat, scale, Vec3 } from '../core/vector';

export type CompassState = 'searching' | 'good' | 'disturbed';

const SAMPLE_MS = 16;
const COMPASS_CHECK_MS = 1000;

/** At rest, iOS reports gravity as pointing down and Android reports it as pointing up. */
const UP_SIGN = Platform.OS === 'ios' ? -1 : 1;

/**
 * Tracks which way the phone points, relative to magnetic north.
 * The orientation is a ref because it changes about 60 times a second.
 */
export function useOrientation(expected: ExpectedField | null): {
  orientation: RefObject<Quat | null>;
  compass: CompassState;
} {
  const orientation = useRef<Quat | null>(null);
  const magnetic = useRef<Vec3 | null>(null);
  const [compass, setCompass] = useState<CompassState>('searching');

  useEffect(() => {
    const filter = new OrientationFilter();
    let gyro: Vec3 | null = null;
    let lastTimestamp: number | null = null;

    for (const sensor of [Accelerometer, Gyroscope, Magnetometer]) sensor.setUpdateInterval(SAMPLE_MS);

    const subscriptions = [
      Gyroscope.addListener(({ x, y, z }) => {
        gyro = { x, y, z };
      }),
      Magnetometer.addListener(({ x, y, z }) => {
        // iOS sends zeros until the compass has calibrated.
        magnetic.current = x || y || z ? { x, y, z } : null;
      }),
      Accelerometer.addListener(({ x, y, z, timestamp }) => {
        const dt = lastTimestamp === null ? 0 : timestamp - lastTimestamp;
        lastTimestamp = timestamp;
        filter.update({ dt, up: scale({ x, y, z }, UP_SIGN), magnetic: magnetic.current, gyro });
        orientation.current = filter.orientation;
      }),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      const field = magnetic.current;
      const pose = orientation.current;
      if (!field || !pose) setCompass('searching');
      else if (expected && isCompassDisturbed(expected, length(field), magneticDip(pose, field)))
        setCompass('disturbed');
      else setCompass('good');
    }, COMPASS_CHECK_MS);
    return () => clearInterval(timer);
  }, [expected]);

  return { orientation, compass };
}
