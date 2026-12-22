import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { GeoPosition } from '../core/geo';
import { demoTraffic } from '../traffic/demo';
import { fetchTraffic, TrafficReport } from '../traffic/feed';

export interface TrafficState extends TrafficReport {
  /** True when the latest update failed. Older planes stay on screen until they go stale. */
  offline: boolean;
  /** False until the first update arrives. */
  loaded: boolean;
}

const POLL_MS = 4000;
const MAX_RETRY_MS = 30000;
const EMPTY: TrafficState = { aircraft: [], source: '', offline: false, loaded: false };

/** Keeps a list of nearby planes up to date while the app is on screen. */
export function useTraffic(observer: GeoPosition | null, range: number, demo: boolean): TrafficState {
  const [traffic, setTraffic] = useState(EMPTY);
  const latestObserver = useRef(observer);
  latestObserver.current = observer;
  const hasObserver = observer !== null;

  useEffect(() => {
    setTraffic(EMPTY);
    if (!hasObserver) return;

    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;

    async function update() {
      if (AppState.currentState !== 'background') {
        try {
          const position = latestObserver.current!;
          const report = demo
            ? { aircraft: demoTraffic(position, range, Date.now()), source: 'demo' }
            : await fetchTraffic(position, range, abort.signal);
          if (abort.signal.aborted) return;
          failures = 0;
          setTraffic({ ...report, offline: false, loaded: true });
        } catch {
          if (abort.signal.aborted) return;
          failures += 1;
          setTraffic((current) => ({ ...current, offline: true }));
        }
      }
      // Wait longer after each failure so a struggling feed isn't hammered.
      timer = setTimeout(update, Math.min(POLL_MS * 2 ** failures, MAX_RETRY_MS));
    }

    update();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [hasObserver, range, demo]);

  return traffic;
}
