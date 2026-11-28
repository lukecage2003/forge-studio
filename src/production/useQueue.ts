import { useSyncExternalStore } from 'react';
import { useStore } from '../store';
import { queue } from './orchestrator';

let version = 0;
queue.subscribe(() => { version++; });
export const useQueue = () => useSyncExternalStore((f) => queue.subscribe(f), () => version);

/** number of unfinished tasks of the open project, for the top bar badge */
export function useActiveTasks() {
  useQueue();
  const pid = useStore((s) => s.project.id);
  return queue.active(pid).length;
}

