import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { api } from './api';
import { isConnectionError, onRetry } from './connection';

/** Fetches on mount and whenever the screen regains focus. */
export function useApi<T>(path: string | null, query?: Record<string, unknown>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const [refreshing, setRefreshing] = useState(false);
  const key = path ? path + JSON.stringify(query ?? {}) : null;

  const [waiting, setWaiting] = useState(false);
  const load = useCallback(async (pull = false) => {
    if (!path) return;
    pull ? setRefreshing(true) : setLoading((l) => l || data === null);
    try { setData(await api<T>(path, { query })); setError(null); setWaiting(false); }
    // No connection: the screen keeps "loading" (showing the offline screen) and loads when it's back.
    catch (e) { setError((e as Error).message); setWaiting(isConnectionError(e)); }
    finally { setLoading(false); setRefreshing(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => (waiting ? onRetry(() => load()) : undefined), [waiting, load]);
  useFocusEffect(useCallback(() => { if (data !== null) load(); /* eslint-disable-next-line */ }, [load]));
  return { data, error, loading: loading || (waiting && data === null), refreshing, reload: load, refresh: () => load(true), setData };
}
