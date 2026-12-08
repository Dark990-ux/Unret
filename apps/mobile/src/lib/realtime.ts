import { useEffect, useRef } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';
import { io, Socket } from 'socket.io-client';
import { API_ORIGIN, ensureFreshSession, getAccessToken } from './api';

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
  socket = io(`${API_ORIGIN}/realtime`, { auth: (cb) => cb({ token: getAccessToken() }), transports: ['websocket'] });
  watch(socket);
  handlers.forEach((set, event) => set.forEach((fn) => socket!.on(event, fn)));
  return socket;
}

/**
 * Keeps the live connection (new messages, notifications) working while the app stays signed in:
 * - the server refuses a connection made with an expired access key and does not retry: renew the key and reconnect;
 * - after any reconnection, screens get a "resync" event to load what arrived meanwhile.
 * While the app is closed or in the background, push notifications take over.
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
 * Back from the background (or the network came back): the old connection may look open while nothing goes through
 * it any more (phone asleep, switched from Wi-Fi to mobile data). Start a fresh one with a valid key; screens then
 * load what arrived meanwhile.
 */
export function freshConnection() {
  if (!socket) return;
  const s = socket;
  ensureFreshSession().then((ok) => {
    if (!ok || s !== socket) return;
    if (s.connected) s.disconnect();
    s.connect();
  }).catch(() => undefined);
}
let backgroundAt = 0;
AppState.addEventListener('change', (state) => {
  if (state !== 'active') { backgroundAt = backgroundAt || Date.now(); return; }
  const away = backgroundAt ? Date.now() - backgroundAt : 0;
  backgroundAt = 0;
  if (socket && (!socket.connected || away > 30_000)) freshConnection();
});
// The phone's network came back (or changed, e.g. Wi-Fi → mobile data).
let wasOnline = true;
NetInfo.addEventListener((n) => {
  const online = n.isConnected !== false && n.isInternetReachable !== false;
  if (online && !wasOnline) freshConnection();
  wasOnline = online;
});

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

// In-app signals between screens (e.g. a conversation was read → refresh the Messages badge).
const local = new Map<string, Set<() => void>>();
export function signal(name: string) {
  local.get(name)?.forEach((fn) => fn());
}
export function useSignal(name: string, fn: () => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const f = () => ref.current();
    if (!local.has(name)) local.set(name, new Set());
    local.get(name)!.add(f);
    return () => { local.get(name)!.delete(f); };
  }, [name]);
}

// The browser preview has no server connection; it replays events through this hook.
if (typeof window !== 'undefined' && (window as any).__UNRET_PREVIEW__) {
  (window as any).__unretDispatch = (event: string, payload: unknown) => handlers.get(event)?.forEach((fn) => fn(payload));
}
