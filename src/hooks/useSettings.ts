import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

export interface Settings {
  /** Show planes within this many nautical miles. */
  range: number;
  /** Camera angle of view along the long side of the picture, in degrees. */
  fieldOfView: number;
  /** Show pretend planes instead of live traffic. */
  demo: boolean;
}

export const RANGE_OPTIONS = [5, 10, 25, 50];
export const FIELD_OF_VIEW = { min: 50, max: 90 };

const STORAGE_KEY = 'settings';
/** 69 degrees is typical of a phone's main camera at 1x. */
const DEFAULTS: Settings = { range: 25, fieldOfView: 69, demo: false };

export function useSettings() {
  const [settings, setSettings] = useState(DEFAULTS);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        // Demo mode always starts off, so pretend planes are never mistaken for real ones.
        if (saved) setSettings({ ...DEFAULTS, ...JSON.parse(saved), demo: false });
      })
      .catch(() => {}); // Unreadable settings: keep the defaults.
  }, []);

  const change = useCallback((update: Partial<Settings>) => {
    setSettings((current) => {
      const next = { ...current, ...update };
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  return { settings, change };
}
