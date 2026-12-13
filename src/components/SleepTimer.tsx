import { useEffect, useRef, useState } from 'react';
import { remainingMs, SLEEP_OPTIONS } from '../services/sleepTimer';

export function SleepTimer({ isPlaying, onPause }: { isPlaying: boolean; onPause: () => void }) {
  const [minutes, setMinutes] = useState(0);
  const latest = useRef({ isPlaying, onPause });

  useEffect(() => {
    latest.current = { isPlaying, onPause };
  }, [isPlaying, onPause]);

  useEffect(() => {
    if (!minutes) return;
    const deadline = Date.now() + minutes * 60_000;
    const id = window.setInterval(() => {
      if (remainingMs(deadline, Date.now()) > 0) return;
      if (latest.current.isPlaying) latest.current.onPause();
      setMinutes(0);
    }, 1000);
    return () => window.clearInterval(id);
  }, [minutes]);

  return (
    <select
      aria-label="Timer para dormir"
      title="Timer para dormir"
      value={minutes}
      onChange={(event) => setMinutes(Number(event.target.value))}
      className="rounded-md bg-neutral-900 px-1 py-1 text-xs text-neutral-300"
    >
      <option value={0}>Timer</option>
      {SLEEP_OPTIONS.map((option) => (
        <option key={option} value={option}>{option} min</option>
      ))}
    </select>
  );
}
