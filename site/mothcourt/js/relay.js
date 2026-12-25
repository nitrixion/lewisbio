// Backup route: when two devices can't reach each other directly, messages go through a public MQTT message server.
// This is a very small MQTT 3.1.1 client: connect, subscribe, publish and ping, all at "at most once" delivery.
const SERVERS = window.MC_RELAY || ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
const ROOT = 'lewisb-mothcourt/5/', enc = new TextEncoder(), dec = new TextDecoder(), MAX = 16000;
const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
function packet(head, body) { const len = []; let n = body.length; do { let b = n & 127; n >>= 7; if (n) b |= 128; len.push(b); } while (n); const p = new Uint8Array(1 + len.length + body.length); p[0] = head; p.set(len, 1); p.set(body, 1 + len.length); return p; }

function mqtt(url, topics, onMessage) { // resolves once subscribed
  return new Promise((ok, no) => {
    let ws, buf = new Uint8Array(0), ping, live = false; const fail = e => { clearTimeout(t); clearInterval(ping); try { ws?.close(); } catch {} no(e); }, t = setTimeout(() => fail(new Error('relay-timeout')), 9000);
    const api = { get open() { return ws.readyState === 1; }, onclose: null,
      publish(topic, data) { if (ws.readyState !== 1) return; const text = enc.encode(JSON.stringify(data)); if (text.length > MAX) return; const h = str(topic), b = new Uint8Array(h.length + text.length); b.set(h); b.set(text, h.length); ws.send(packet(0x30, b)); },
      get backlog() { return ws.bufferedAmount; }, close() { clearInterval(ping); api.onclose = null; try { ws.send(packet(0xE0, [])); ws.close(); } catch {} } };
    try { ws = new WebSocket(url, 'mqtt'); } catch (e) { return fail(e); } ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(packet(0x10, [...str('MQTT'), 4, 2, 0, 60, ...str('mc' + Math.random().toString(36).slice(2, 14))]));
    ws.onerror = () => { if (!live) fail(new Error('relay-down')); }; ws.onclose = () => { clearInterval(ping); if (!live) fail(new Error('relay-down')); else api.onclose?.(); };
    ws.onmessage = e => {
      const a = new Uint8Array(e.data), j = new Uint8Array(buf.length + a.length); j.set(buf); j.set(a, buf.length); buf = j;
      for (;;) {
        let n = 0, k = 0, i = 1; do { if (i >= buf.length) return; n |= (buf[i] & 127) << k; k += 7; } while (buf[i++] & 128 && i < 5); if (buf.length < i + n) return;
        const type = buf[0] >> 4, body = buf.subarray(i, i + n); buf = buf.slice(i + n);
        if (type === 2) { if (body[1]) return fail(new Error('relay-refused')); ws.send(packet(0x82, [0, 1, ...topics.flatMap(s => [...str(s), 0])])); }
        else if (type === 9) { live = true; clearTimeout(t); ping = setInterval(() => { if (ws.readyState === 1) ws.send(packet(0xC0, [])); }, 25000); ok(api); }
        else if (type === 3) { const l = body[0] << 8 | body[1], topic = dec.decode(body.subarray(2, 2 + l)); if (body.length > MAX) continue; let d; try { d = JSON.parse(dec.decode(body.subarray(2 + l))); } catch { continue; } if (d && typeof d === 'object') onMessage(topic, d); }
      }
    };
  });
}

// Host side: listens on every server. Each phone that arrives this way becomes a connection like any other.
export function relayHost(code, { onOpen, onData }) {
  const base = ROOT + code, lines = SERVERS.map(() => null), phones = new Map(); let shut = false;
  SERVERS.forEach((url, i) => { const dial = wait => setTimeout(() => { if (!shut) mqtt(url, [base + '/up/+'], (topic, d) => heard(i, topic, d)).then(l => { if (shut) return l.close(); lines[i] = l; l.onclose = () => { lines[i] = null; dial(3000); }; }, () => dial(20000)); }, wait); dial(0); });
  function heard(i, topic, d) {
    const id = topic.slice(base.length + 4); if (!/^[a-z0-9]{8,20}$/.test(id)) return; const key = i + id; let c = phones.get(key);
    if (d.t === '_syn') { if (!c) { if (phones.size > 24) return; c = { relay: i, open: true, send: x => lines[i]?.publish(base + '/to/' + id, x), close() { if (c.open) c.send({ t: '_end' }); c.open = false; phones.delete(key); } }; phones.set(key, c); onOpen(c); } c.send({ t: '_ack' }); }
    else if (c) onData(c, d);
  }
  return { all(d, skippable) { const used = new Set([...phones.values()].map(c => c.relay)); for (const i of used) { const l = lines[i]; if (l && !(skippable && l.backlog > 12000)) l.publish(base + '/all', d); } }, close() { shut = true; for (const l of lines) l?.close(); } };
}

// Phone side: the first server on which the host answers wins
export function relayJoin(code, wait = 9000) {
  const base = ROOT + code, id = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => (b % 36).toString(36)).join(''), up = base + '/up/' + id, tries = []; let won = null, off = false;
  const p = new Promise((ok, no) => {
    let left = SERVERS.length, reached = false; const stop = setTimeout(() => finish(), wait), finish = () => { if (won || off) return; off = true; clearTimeout(stop); tries.forEach(l => l.close()); no(new Error(reached ? 'relay-no-host' : 'relay-down')); };
    for (const url of SERVERS) { const c = { relay: true, open: false, on: null, gone: null, send(d) { c.line.publish(up, d); }, sendFast(d) { if (c.line.backlog < 6000) c.line.publish(up, d); }, close() { c.open = false; clearInterval(c.ask); c.line?.close(); } };
      mqtt(url, [base + '/to/' + id, base + '/all'], (topic, d) => {
        if (d.t === '_ack') { if (!won && !off) { won = c; c.open = true; clearTimeout(stop); clearInterval(c.ask); tries.forEach(x => { if (x !== c) x.close(); }); ok(c); } } else if (won === c && c.open) d.t === '_end' ? c.gone?.() : c.on?.(d);
      }).then(l => { reached = true; c.line = l; if (won || off) return l.close(); tries.push(c); l.onclose = () => { if (won === c && c.open) { c.open = false; c.gone?.(); } }; const syn = () => l.publish(up, { t: '_syn' }); syn(); c.ask = setInterval(syn, 1200); }, () => { if (--left === 0) finish(); }); }
  });
  return { done: p, cancel() { off = true; if (!won) tries.forEach(l => l.close()); else won.close(); } };
}
