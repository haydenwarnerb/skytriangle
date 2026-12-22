import { useEffect, useState } from 'react';

/** Re-renders the calling component about `fps` times a second and returns the current time in ms. */
export function useFrame(fps: number): number {
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    // Slightly under the target gap, so a 60 Hz screen lands on every second refresh.
    const gap = 1000 / fps - 4;
    let last = 0;
    let request = requestAnimationFrame(function tick(time) {
      if (time - last >= gap) {
        last = time;
        setNow(Date.now());
      }
      request = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(request);
  }, [fps]);

  return now;
}
