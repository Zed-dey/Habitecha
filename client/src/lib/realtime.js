import { getToken, clientId } from './api.js';

let ws;
let retry = 0;
let stopped = true;
let handler = () => {};
let pingTimer;

export function connect(onMessage) {
  handler = onMessage;
  stopped = false;
  open();
}

function open() {
  if (stopped || !getToken()) return;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}/ws?token=${encodeURIComponent(getToken())}`);
  ws.onopen = () => {
    retry = 0;
    clearInterval(pingTimer);
    pingTimer = setInterval(() => ws?.readyState === 1 && ws.send('ping'), 25000);
  };
  ws.onmessage = (e) => {
    try {
      const msg = JSON.parse(e.data);
      // Ignore echoes of this tab's own writes; other devices and members still refresh.
      if (msg.type === 'changed' && msg.origin === clientId) return;
      handler(msg);
    } catch {}
  };
  ws.onclose = (e) => {
    clearInterval(pingTimer);
    if (stopped || e.code === 4001) return;
    setTimeout(open, Math.min(15000, 800 * 2 ** retry++));
  };
}

export function disconnect() {
  stopped = true;
  clearInterval(pingTimer);
  ws?.close();
}
