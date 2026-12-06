import { useCallback, useState } from 'react';

/**
 * A drill session: a queue of characters. A miss puts the character back a
 * few cards later (at most twice), so the learner meets it again before the
 * session ends. Only the first attempt at each character is scored.
 */
export function useSession(initial: string[]) {
  const [queue, setQueue] = useState(initial);
  const [pos, setPos] = useState(0);
  const [first, setFirst] = useState<Record<string, boolean>>({});
  const [requeued, setRequeued] = useState<Record<string, number>>({});

  const current = queue[pos];
  const isFirstTry = current !== undefined && !(current in first);

  /** Record an answer for the current card. Returns whether it will come back. */
  const answer = useCallback(
    (correct: boolean): boolean => {
      if (current === undefined) return false;
      setFirst((f) => (current in f ? f : { ...f, [current]: correct }));
      if (correct || (requeued[current] ?? 0) >= 2) return false;
      setRequeued((r) => ({ ...r, [current]: (r[current] ?? 0) + 1 }));
      setQueue((q) => {
        const at = Math.min(pos + 4, q.length);
        return [...q.slice(0, at), current, ...q.slice(at)];
      });
      return true;
    },
    [current, pos, requeued],
  );

  const next = useCallback(() => setPos((p) => p + 1), []);

  const total = Object.keys(first).length;
  const right = Object.values(first).filter(Boolean).length;
  const missed = Object.entries(first)
    .filter(([, ok]) => !ok)
    .map(([c]) => c);

  return { current, isFirstTry, pos, length: queue.length, done: pos >= queue.length, answer, next, total, right, missed };
}
