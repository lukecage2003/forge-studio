/** sound samples (one array a channel, −1…1) → a 16-bit WAV file */
export function wavOf(channels: Float32Array[], sr: number): Blob {
  const c = channels.length, n = channels[0]?.length ?? 0, buf = new ArrayBuffer(44 + n * c * 2), v = new DataView(buf);
  const s = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  s(0, 'RIFF'); v.setUint32(4, 36 + n * c * 2, true); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, c, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * c * 2, true); v.setUint16(32, c * 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * c * 2, true);
  const out = new Int16Array(buf, 44);
  for (let k = 0; k < c; k++) { const x = channels[k]; for (let i = 0; i < n; i++) out[i * c + k] = Math.max(-1, Math.min(1, x[i])) * 0x7fff; }
  return new Blob([buf], { type: 'audio/wav' });
}
