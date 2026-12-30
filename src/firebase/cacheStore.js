import { onSnapshot } from 'firebase/firestore';

/**
 * Shared ref-counted Firestore listener cache.
 *
 * Prevents duplicate `onSnapshot` reads when:
 * - Multiple components subscribe to the same collection/query at once
 * - Users navigate back and forth between routes (keeps listener alive briefly)
 * - React <StrictMode> mounts/unmounts effects twice in dev
 *
 * Call `clearAllFirestoreCaches()` on logout to immediately tear down listeners
 * and purge cached data for the previous user.
 */
const DEFAULT_TTL_MS = 10 * 60 * 1000; // 10 minutes idle keep-alive

/** @type {Map<string, {
 *   data: any,
 *   hasLoaded: boolean,
 *   error: any,
 *   subscribers: Set<{ onData: Function, onError?: Function }>,
 *   unsubscribe: Function | null,
 *   cleanupTimer: ReturnType<typeof setTimeout> | null,
 * }>} */
const cacheRegistry = new Map();

export function subscribeCachedQuery(
  cacheKey,
  buildQuery,
  transformSnapshot,
  onData,
  onError,
  options = {}
) {
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  let entry = cacheRegistry.get(cacheKey);

  if (!entry) {
    entry = {
      data: [],
      hasLoaded: false,
      error: null,
      subscribers: new Set(),
      unsubscribe: null,
      cleanupTimer: null,
    };
    cacheRegistry.set(cacheKey, entry);
  }

  // Cancel pending idle teardown if a new subscriber arrives in time
  if (entry.cleanupTimer) {
    clearTimeout(entry.cleanupTimer);
    entry.cleanupTimer = null;
  }

  const subscriber = { onData, onError };
  entry.subscribers.add(subscriber);

  // Immediately deliver cached data so route switches feel instant with 0 reads
  if (entry.hasLoaded) {
    onData(entry.data);
  } else if (entry.error && onError) {
    onError(entry.error);
  }

  // Attach Firestore listener only once per cache key
  if (!entry.unsubscribe) {
    try {
      const q = buildQuery();
      entry.unsubscribe = onSnapshot(
        q,
        (snapshot) => {
          const transformed = transformSnapshot(snapshot);
          entry.data = transformed;
          entry.hasLoaded = true;
          entry.error = null;
          entry.subscribers.forEach((sub) => sub.onData(transformed));
        },
        (err) => {
          console.error(`[FirestoreCache] Error on "${cacheKey}":`, err);
          entry.error = err;
          entry.subscribers.forEach((sub) => {
            if (sub.onError) sub.onError(err);
          });
        }
      );
    } catch (err) {
      console.error(`[FirestoreCache] Failed to build query "${cacheKey}":`, err);
      entry.error = err;
      if (onError) onError(err);
    }
  }

  // Return unsubscribe function for this component
  return () => {
    const current = cacheRegistry.get(cacheKey);
    if (!current) return;

    current.subscribers.delete(subscriber);

    if (current.subscribers.size === 0 && !current.cleanupTimer) {
      current.cleanupTimer = setTimeout(() => {
        const target = cacheRegistry.get(cacheKey);
        if (target && target.subscribers.size === 0) {
          if (typeof target.unsubscribe === 'function') {
            target.unsubscribe();
          }
          cacheRegistry.delete(cacheKey);
        }
      }, ttlMs);
    }
  };
}

/**
 * Tear down every cached listener and clear all in-memory data immediately.
 * Should be invoked whenever the authenticated user signs out.
 */
export function clearAllFirestoreCaches() {
  cacheRegistry.forEach((entry) => {
    if (entry.cleanupTimer) {
      clearTimeout(entry.cleanupTimer);
    }
    if (typeof entry.unsubscribe === 'function') {
      entry.unsubscribe();
    }
  });
  cacheRegistry.clear();
}
