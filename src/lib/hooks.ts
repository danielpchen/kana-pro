import { useCallback, useState, useSyncExternalStore } from 'react';
import { canSpeak, onVoicesChanged } from './audio';
import { snapshot, subscribe } from './srs';
import { load, save } from './storage';

/** Re-render when spaced-repetition progress changes. */
export const useProgress = () => useSyncExternalStore(subscribe, snapshot);

/** Whether a Japanese text-to-speech voice is available (voices load async). */
export const useCanSpeak = () => useSyncExternalStore(onVoicesChanged, canSpeak);

/** State persisted to localStorage under `key`. */
export function usePersistent<T extends object>(key: string, initial: T): [T, (patch: Partial<T>) => void] {
  const [value, setValue] = useState<T>(() => load(key, initial));
  const update = useCallback(
    (patch: Partial<T>) =>
      setValue((v) => {
        const nv = { ...v, ...patch };
        save(key, nv);
        return nv;
      }),
    [key],
  );
  return [value, update];
}
