'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from './api';
import { isConnectionError } from './connection';

/** Minimal data-fetching hook with reload. */
export function useApi<T>(path: string | null, query?: Record<string, unknown>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(!!path);
  const key = path ? path + JSON.stringify(query ?? {}) : null;

  const [waiting, setWaiting] = useState(false);
  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      setData(await api<T>(path, { query }));
      setError(null);
      setWaiting(false);
    } catch (e) {
      setError(e as ApiError);
      // No connection: keep "loading" (the page shows the offline screen) and try again when it's back.
      setWaiting(isConnectionError(e));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    load();
  }, [load]);

  // "Try again", or the connection came back: reload what failed (and quietly refresh what's shown).
  useEffect(() => {
    if (!path) return;
    const onRetry = () => { if (waiting || (error && isConnectionError(error))) load(); };
    window.addEventListener('unret:retry', onRetry);
    return () => window.removeEventListener('unret:retry', onRetry);
  }, [path, waiting, error, load]);

  // While waiting for the connection with nothing to show yet, the page keeps its loading state.
  return { data, error, loading: loading || (waiting && data === null), reload: load, setData };
}

/** Wraps an async action with pending/error state. */
export function useAction<A extends unknown[], R>(fn: (...a: A) => Promise<R>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (...a: A): Promise<R | undefined> => {
    setPending(true);
    setError(null);
    try {
      return await fn(...a);
    } catch (e) {
      setError((e as Error).message);
      return undefined;
    } finally {
      setPending(false);
    }
  };
  return { run, pending, error, setError };
}
