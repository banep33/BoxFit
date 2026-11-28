import { useEffect, useState } from 'react';

export type LoadingPhase = 'idle' | 'quiet' | 'skeleton' | 'slow';

const QUIET_MS = 1000;
const SLOW_MS = 10000;

/**
 * Shows nothing for the first second (fast responses should not flash a loader),
 * a skeleton from 1 to 10 s, and an elapsed-time message after that.
 */
export function useLoadingPhase(isLoading: boolean): { phase: LoadingPhase; elapsedSeconds: number } {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    if (!isLoading) {
      setElapsedMs(0);
      return;
    }
    const startedAt = Date.now();
    const timer = window.setInterval(() => setElapsedMs(Date.now() - startedAt), 250);
    return () => window.clearInterval(timer);
  }, [isLoading]);

  if (!isLoading) return { phase: 'idle', elapsedSeconds: 0 };
  const phase: LoadingPhase = elapsedMs < QUIET_MS ? 'quiet' : elapsedMs < SLOW_MS ? 'skeleton' : 'slow';
  return { phase, elapsedSeconds: Math.floor(elapsedMs / 1000) };
}
