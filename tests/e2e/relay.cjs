// A tiny Nostr relay on this computer (the public ones are never called by the tests): what it saw is kept in `seen`.
const http = require('node:http'), crypto = require('node:crypto');
exports.relay = () => new Promise((ok) => {
  const seen = [], live = new Set();
  const server = http.createServer((_q, r) => r.end());
  server.on('upgrade', (req, sock) => {
    const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    const me = { subs: new Map(), send(v) { const d = Buffer.from(JSON.stringify(v)); const h = d.length < 126 ? Buffer.from([0x81, d.length]) : d.length < 65536 ? Buffer.from([0x81, 126, d.length >> 8, d.length & 255]) : (() => { const b = Buffer.alloc(10); b[0] = 0x81; b[1] = 127; b.writeBigUInt64BE(BigInt(d.length), 2); return b; })(); sock.write(Buffer.concat([h, d])); } };
    live.add(me);
    const match = (e, f) => (!f.kinds || f.kinds.includes(e.kind)) && (!f['#x'] || e.tags.some((t) => t[0] === 'x' && f['#x'].includes(t[1])));
    const say = (text) => {
      seen.push(text);
      const m = JSON.parse(text);
      if (m[0] === 'REQ') { me.subs.set(m[1], m.slice(2)); me.send(['EOSE', m[1]]); }
      else if (m[0] === 'CLOSE') me.subs.delete(m[1]);
      else if (m[0] === 'EVENT') { me.send(['OK', m[1].id, true, '']); for (const o of live) for (const [id, fs] of o.subs) if (fs.some((f) => match(m[1], f))) o.send(['EVENT', id, m[1]]); }
    };
    let buf = Buffer.alloc(0), parts = [];
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (buf.length < 2) return;
        let n = buf[1] & 127, at = 2;
        if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); at = 4; } else if (n === 127) { if (buf.length < 10) return; n = Number(buf.readBigUInt64BE(2)); at = 10; }
        if (buf.length < at + 4 + n) return;
        const op = buf[0] & 15, fin = buf[0] & 128, key = buf.subarray(at, at + 4), body = Buffer.from(buf.subarray(at + 4, at + 4 + n));
        for (let i = 0; i < n; i++) body[i] ^= key[i & 3];
        buf = buf.subarray(at + 4 + n);
        if (op === 8) { sock.end(); return; }
        if (op > 2) continue;
        parts.push(body);
        if (fin) { const t = Buffer.concat(parts).toString(); parts = []; try { say(t); } catch { /* not for us */ } }
      }
    });
    const bye = () => live.delete(me); sock.on('close', bye); sock.on('error', bye);
  });
  server.listen(0, '127.0.0.1', () => ok({ port: server.address().port, seen, close: () => server.close() }));
});
