// STOMP-over-WebSocket client with reconnect, heartbeat and typed event dispatch.
import { API_BASE_URL, session } from './api.js';

let client = null;
const handlers = new Set();
const statusHandlers = new Set();

export const onEvent = fn => { handlers.add(fn); return () => handlers.delete(fn); };
export const onStatus = fn => { statusHandlers.add(fn); return () => statusHandlers.delete(fn); };
const setStatus = (status, info) => statusHandlers.forEach(fn => fn(status, info));

export function connect() {
  if (client?.active) return;
  const Client = window.StompJs?.Client;
  if (!Client) { setStatus('offline'); return; }
  const base = new URL(API_BASE_URL || location.origin);
  let everConnected = false;
  client = new Client({
    brokerURL: `${base.protocol === 'https:' ? 'wss:' : 'ws:'}//${base.host}/ws`,
    connectHeaders: { Authorization: `Bearer ${session.token || ''}` },
    reconnectDelay: 3000,
    heartbeatIncoming: 15000,
    heartbeatOutgoing: 15000,
    onConnect: () => {
      client.subscribe('/user/queue/events', frame => {
        let event;
        try { event = JSON.parse(frame.body); } catch { return; }
        handlers.forEach(fn => { try { fn(event); } catch (e) { console.error(e); } });
      });
      setStatus('online', { reconnected: everConnected });
      everConnected = true;
    },
    onWebSocketClose: () => setStatus(client?.active ? 'connecting' : 'offline'),
    onStompError: () => setStatus('connecting'),
  });
  client.activate();
  window.addEventListener('online', () => { if (client && !client.connected) client.activate(); });
}

export function publish(destination, body) {
  if (!client?.connected) return false;
  client.publish({ destination, body: JSON.stringify(body) });
  return true;
}

export function disconnect() {
  const old = client;
  client = null;
  void old?.deactivate();
}
