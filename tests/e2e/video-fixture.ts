import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec } from 'mediabunny';

/** twelve seconds of moving noise with two seconds of silence then a beat, as base64 */
export async function soundVideo(): Promise<string> {
  const c = document.createElement('canvas'); c.width = 320; c.height = 180;
  const g = c.getContext('2d')!, target = new BufferTarget(), out = new Output({ format: new Mp4OutputFormat(), target });
  const v = new CanvasSource(c, { codec: (await getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8', 'av1'], { width: 320, height: 180 }))!, bitrate: 1_500_000 });
  const a = new AudioBufferSource({ codec: (await getFirstEncodableAudioCodec(['aac', 'opus']))!, bitrate: 96_000 });
  out.addVideoTrack(v, { frameRate: 10 }); out.addAudioTrack(a);
  await out.start();
  const sr = 48000, buf = new AudioBuffer({ length: sr * 12, sampleRate: sr, numberOfChannels: 2 });
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = sr * 2; i < d.length; i++) d[i] = 0.4 * Math.sin(i * 0.03) * Math.exp(-((i % (sr / 2)) / sr) * 5); }
  const sound = a.add(buf).then(() => a.close());
  for (let i = 0; i < 120; i++) { for (let k = 0; k < 400; k++) { g.fillStyle = `hsl(${(k * 47 + i * 31) % 360} 80% 50%)`; g.fillRect((k * 53 + i * 17) % 320, (k * 29 + i * 11) % 180, 24, 24); } await v.add(i / 10, 0.1); }
  v.close(); await sound; await out.finalize();
  let s = ''; const u = new Uint8Array(target.buffer!); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
  return btoa(s);
}
