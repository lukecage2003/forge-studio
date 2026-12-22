/**
 * Faster or slower speech at the same pitch: Signalsmith Stretch (MIT, WebAssembly, shipped
 * with Forge), run offline over a whole take. Always the finest setting: the result is the
 * same on every machine, a slow one only waits longer.
 */

/** the speeds offered: past ± 30 % a voice starts to sound processed */
export const MIN_SPEED = 0.8, MAX_SPEED = 1.3;

/** silence rendered before the voice: the engine settles there, then it is cut off */
const LEAD = 0.5;

type Node = AudioNode & {
  addBuffers(b: Float32Array[]): Promise<number>;
  schedule(o: { output: number; active: boolean; input: number; rate: number }): Promise<unknown>;
  configure(o: { blockMs: number; intervalMs?: number }): Promise<unknown>;
};

/** the take `rate` times faster (1.1 = 10 % shorter), same pitch, same sample rate; its length is exactly duration / rate */
export async function stretchVoice(buf: AudioBuffer, rate: number): Promise<Float32Array> {
  if (!(rate >= MIN_SPEED - 1e-6 && rate <= MAX_SPEED + 1e-6)) throw new Error(`Vitesse impossible : ${rate}`);
  const { default: create } = await import('signalsmith-stretch');
  const sr = buf.sampleRate, lead = Math.round(LEAD * sr), len = Math.round(buf.length / rate);
  // a voice is one signal: two channels are averaged first (stretched apart, they would drift)
  const mono = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) { const x = buf.getChannelData(c); for (let i = 0; i < mono.length; i++) mono[i] += x[i] / buf.numberOfChannels; }
  const ctx = new OfflineAudioContext(1, lead + len, sr);
  const node = (await create(ctx, { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] })) as unknown as Node;
  await node.addBuffers([mono]);
  await node.schedule({ output: LEAD, active: true, input: 0, rate });
  node.connect(ctx.destination);
  const out = (await ctx.startRendering()).getChannelData(0).slice(lead);
  // the same loudness as the take: only the length may change
  const rms = (x: Float32Array) => { let e = 0; for (let i = 0; i < x.length; i++) e += x[i] * x[i]; return Math.sqrt(e / Math.max(1, x.length)); };
  const a = rms(mono), b = rms(out);
  if (a > 1e-4 && b < a * 0.5) throw new Error('La voix étirée est presque muette : rien n’a été changé.');
  const g = b > 1e-6 ? Math.min(2, a / b) : 1;
  let peak = 0;
  for (let i = 0; i < out.length; i++) { out[i] *= g; peak = Math.max(peak, Math.abs(out[i])); }
  if (peak > 0.99) for (let i = 0; i < out.length; i++) out[i] *= 0.99 / peak;
  return out;
}
