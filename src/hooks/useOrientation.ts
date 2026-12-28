import { Accelerometer, DeviceMotion, Gyroscope, Magnetometer } from 'expo-sensors';
import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { ExpectedField, isCompassDisturbed } from '../core/compass';
import { magneticDip, MotionMode, OrientationFilter } from '../core/orientation';
import { Fix } from '../core/travel';
import { DEG, length, Quat, scale, Vec3 } from '../core/vector';

export type CompassState = 'searching' | 'good' | 'disturbed';

const SAMPLE_MS = 16;
const STATUS_CHECK_MS = 1000;

/** At rest, iOS reports gravity as pointing down and Android reports it as pointing up. */
const UP_SIGN = Platform.OS === 'ios' ? -1 : 1;

/**
 * Tracks which way the phone points, relative to magnetic north.
 * The orientation is a ref because it changes about 60 times a second.
 *
 * `northOffset` is what the screen adds to that heading: the declination plus any alignment.
 */
export function useOrientation(
  expected: ExpectedField | null,
  fix: Fix | null,
  northOffset: number,
): {
  orientation: RefObject<Quat | null>;
  compass: CompassState;
  mode: MotionMode;
  /** Call when the heading has been lined up by hand, or when that has been undone. */
  setAligned: (aligned: boolean) => void;
} {
  const [filter] = useState(() => new OrientationFilter());
  const orientation = useRef<Quat | null>(null);
  const magnetic = useRef<Vec3 | null>(null);
  const [compass, setCompass] = useState<CompassState>('searching');
  const [mode, setMode] = useState<MotionMode>('onFoot');

  useEffect(() => {
    let gyro: Vec3 | null = null;
    let lastTimestamp: number | null = null;
    const toPhoneClock = sensorClock();

    const subscriptions = [
      watchGyroscope((rate) => {
        gyro = rate;
      }),
      Magnetometer.addListener(({ x, y, z }) => {
        // iOS sends zeros until the compass has calibrated.
        magnetic.current = x || y || z ? { x, y, z } : null;
      }),
      Accelerometer.addListener(({ x, y, z, timestamp }) => {
        const dt = lastTimestamp === null ? 0 : timestamp - lastTimestamp;
        lastTimestamp = timestamp;
        filter.update({
          time: toPhoneClock(timestamp),
          dt,
          up: scale({ x, y, z }, UP_SIGN),
          magnetic: magnetic.current,
          gyro,
        });
        orientation.current = filter.orientation;
      }),
    ];
    for (const sensor of [Accelerometer, Magnetometer]) sensor.setUpdateInterval(SAMPLE_MS);
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, [filter]);

  const latestOffset = useRef(northOffset);
  latestOffset.current = northOffset;
  useEffect(() => {
    if (fix) filter.applyFix(fix, latestOffset.current);
  }, [filter, fix]);

  useEffect(() => {
    const timer = setInterval(() => {
      setMode(filter.mode);
      const field = magnetic.current;
      const pose = orientation.current;
      if (!field || !pose) setCompass('searching');
      else if (expected && isCompassDisturbed(expected, length(field), magneticDip(pose, field)))
        setCompass('disturbed');
      else setCompass('good');
    }, STATUS_CHECK_MS);
    return () => clearInterval(timer);
  }, [filter, expected]);

  const setAligned = useCallback((aligned: boolean) => filter.setAligned(aligned), [filter]);
  return { orientation, compass, mode, setAligned };
}

/**
 * Rotation rate in radians per second. Android's gyroscope readings already have their
 * drift removed. On iOS only the combined motion sensor does that.
 */
function watchGyroscope(onRate: (rate: Vec3) => void): { remove: () => void } {
  if (Platform.OS !== 'ios') {
    Gyroscope.setUpdateInterval(SAMPLE_MS);
    return Gyroscope.addListener(({ x, y, z }) => onRate({ x, y, z }));
  }
  DeviceMotion.setUpdateInterval(SAMPLE_MS);
  return DeviceMotion.addListener(({ rotationRate }) => {
    // Expo reports degrees, and on iOS alpha turns around z and gamma around x.
    if (rotationRate)
      onRate(scale({ x: rotationRate.gamma, y: rotationRate.beta, z: rotationRate.alpha }, DEG));
  });
}

/**
 * Sensors count seconds since the phone started, but GPS uses the phone's clock. Readings can
 * arrive late but never early, so the shortest delay seen gives the difference between them.
 */
function sensorClock(): (timestamp: number) => number {
  let offset: number | null = null;
  return (timestamp) => {
    const latest = Date.now() - timestamp * 1000;
    // A big jump means the phone slept and the two clocks moved apart.
    if (offset === null || latest < offset || latest > offset + 1000) offset = latest;
    return timestamp * 1000 + offset;
  };
}
