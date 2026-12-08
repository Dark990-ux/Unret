'use client';

import { useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { ensureFreshSession, getAccessToken } from './api';

let socket: Socket | null = null;
let socketToken: string | null = null;
/** Every subscribed handler, so they survive the connection being replaced (e.g. after a token refresh or a new login). */
const handlers = new Map<string, Set<(p: any) => void>>();

function getSocket(): Socket | null {
  const token = getAccessToken();
  if (!token) return null;
  if (socket && socketToken === token) return socket;
  socket?.disconnect();
  socketToken = token;
  // auth as a function: automatic reconnects always use the current token.
  socket = io('/realtime', { auth: (cb) => cb({ token: getAccessToken() }), transports: ['polling', 'websocket'], path: '/socket.io' });
  watch(socket);
  handlers.forEach((set, event) => set.forEach((fn) => socket!.on(event, fn)));
  return socket;
}

/**
 * Keeps the live connection (new messages, notifications) alive while the site stays open:
 * - the server refuses a connection made with an expired access key and does not retry: renew the key and reconnect;
 * - after any reconnection, screens get a "resync" event to load what arrived meanwhile.
 */
let delay = 1000;
let renewing = false;
function watch(s: Socket) {
  let connectedBefore = false;
  s.on('connect', () => {
    delay = 1000;
    if (connectedBefore) dispatch('resync');
    connectedBefore = true;
  });
  s.on('disconnect', (reason) => { if (reason === 'io server disconnect') reconnect(s); });
  s.on('connect_error', () => { if (!s.active) reconnect(s); });
}
async function reconnect(s: Socket) {
  if (renewing) return;
  renewing = true;
  const ok = await ensureFreshSession().finally(() => { renewing = false; });
  if (!ok || s !== socket) return;
  setTimeout(() => { if (s === socket && !s.connected) s.connect(); }, delay);
  delay = Math.min(delay * 2, 30_000);
}
function dispatch(event: string, payload: unknown = {}) {
  handlers.get(event)?.forEach((fn) => fn(payload));
}

/**
 * After the network comes back, or the tab comes back after a while (computer asleep), the old connection may look
 * open while nothing goes through it any more. Start a fresh one (with a valid key); screens then load what they missed.
 */
function freshConnection() {
  if (!socket) return;
  const s = socket;
  ensureFreshSession().then((ok) => {
    if (!ok || s !== socket) return;
    if (s.connected) s.disconnect();
    s.connect();
  }).catch(() => undefined);
}
if (typeof document !== 'undefined') {
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    if (!socket) return;
    if (!socket.connected || Date.now() - hiddenAt > 30_000) freshConnection();
  });
  window.addEventListener('online', freshConnection);
}

// The session is resumed after the page has loaded: connect then (and drop the connection on sign-out).
if (typeof window !== 'undefined') {
  window.addEventListener('unret:session', () => {
    if (getAccessToken()) getSocket();
    else { socket?.disconnect(); socket = null; socketToken = null; }
  });
}

/** Subscribe to a realtime event ("message", "notification", "typing", "read", and "resync" after a reconnection). */
export function useRealtime<T = any>(event: string, handler: (payload: T) => void, enabled = true) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!enabled) return;
    const fn = (p: T) => ref.current(p);
    if (!handlers.has(event)) handlers.set(event, new Set());
    handlers.get(event)!.add(fn);
    getSocket()?.on(event, fn);
    return () => {
      handlers.get(event)?.delete(fn);
      socket?.off(event, fn);
    };
  }, [event, enabled]);
}

/** Send an event to the server (e.g. "typing"). Does nothing while offline. */
export function emitRealtime(event: string, payload: unknown) {
  getSocket()?.emit(event, payload);
}
