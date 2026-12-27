#version 300 es
// A panel that comes alive (engine/alive). Three layers cut in the drawing: the scenery, the figure, and what floats
// (hair, cape). Pixels are moved, lit and shaded; nothing is drawn that the artist did not draw.
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D back, under, loose, map, glow, gobo, stuff, fly;
uniform vec2 size;   // of the panel, its short side = 1
uniform float t, reach, wind, sway, rays, bloom, eye, lit, front, burst, rise, dust, seed, thrown;
uniform vec2 cam, sun;
uniform vec4 crop;   // the part of the panel the frame shows
uniform vec3 warm, eyeTint, shade;
uniform vec4 eyes[4];
// what this drawing holds besides (engine/aliveMatter)
uniform float flow, sparkK, line, blink, talk, punch, passing, lampK, lampAt; // flow: 1 fire, 2 smoke, 3 water
uniform vec3 sparkTint, lamp, fist; // fist: middle, reach
uniform vec4 spark, mouth, lids;    // spark: middle, way; mouth: middle, half size
uniform vec2 way;
// a great moment (engine/grand): the figure comes forward, the blast blows what floats away from the light, and the figure is given in the fourth channel
uniform float near, blow, mask;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
// the edges of the panel stay where they are drawn
float rim(vec2 uv) { vec2 m = smoothstep(vec2(0.0), vec2(0.075), min(uv, 1.0 - uv)); return m.x * m.y; }
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

// where the figure comes from: it breathes, leans a little on its feet, and what is near moves more than what is far
vec2 body(vec2 uv) {
  vec2 r = uv * size - vec2(size.x * 0.5, size.y * 1.12);
  float a = sway * (0.0052 * sin(t * 0.93 + seed) + 0.0021 * sin(t * 2.17 + seed * 2.0)), high = clamp(1.0 - uv.y, 0.0, 1.0);
  vec2 off = a * vec2(-r.y, r.x) + vec2(0.0, -0.0042 * sway * sin(t * 1.42 + seed)) * (0.35 + 0.65 * high);
  float r1 = rim(uv); off *= r1; vec2 move = cam * r1, q = uv - off / size;
  for (int i = 0; i < 3; i++) q = uv - (off + move * (texture(map, q).r - 0.42)) / size;
  return q;
}
// the drawn lid comes down: the skin above the eye is pulled over it, with the line of its lashes
vec2 lidded(vec2 q) {
  if (blink > 0.001) for (int i = 0; i < 4; i++) {
    if (eyes[i].z <= 0.0 || lids[i] < 0.5) continue;
    vec2 d = (q - eyes[i].xy) * size / vec2(eyes[i].z / 0.6, eyes[i].w / 0.75 * 0.5); // back to the box the eye was found in
    float side = smoothstep(1.25, 0.6, abs(d.x) * 2.0); if (side <= 0.0 || d.y < -1.9 || d.y > 1.0) continue;
    // the lid follows the ball of the eye: lower in its middle
    float edge = -0.85 + blink * side * (1.45 - 1.5 * d.x * d.x);
    if (d.y < edge) d.y = -1.9 + (d.y + 1.9) * 1.05 / (edge + 1.9);
    else continue;
    q.y = eyes[i].y + d.y * (eyes[i].w / 0.75 * 0.5) / size.y;
  }
  return q;
}
// the voice reads the balloon: the line between the lips opens, the chin goes down with it
vec2 speaks(vec2 q) {
  if (talk <= 0.001) return q;
  vec2 d = (q - mouth.xy) * size / mouth.zw; float wide = smoothstep(1.02, 0.2, abs(d.x)); if (wide <= 0.0) return q;
  float open = talk * wide * 0.62, y = d.y;
  if (y > 0.0 && y < 5.0) y = y < open ? y * 0.12 : y - open * 0.88 * (1.0 - smoothstep(1.6, 5.0, y));
  else if (y <= 0.0 && y > -1.6) y += open * 0.16 * smoothstep(-1.6, 0.0, y);
  q.y = mouth.y + y * mouth.w / size.y; return q;
}
// the fist comes at the screen: it grows from its middle, the arm holds on to the shoulder
vec2 thrust(vec2 q, float k) {
  if (abs(k) < 0.001) return q;
  vec2 d = (q - fist.xy) * size; float r = length(d) / fist.z; if (r > 2.6) return q;
  float grow = 1.0 + 0.8 * k * (1.0 - smoothstep(0.55, 2.6, r));
  return fist.xy + d / grow / size;
}
// flames rise and lick, water ripples: the drawing itself is pushed, its lines stay sharp
vec2 flows(vec2 q) {
  float m = texture(stuff, q).r; if (m < 0.004) return q;
  vec2 p = q * size;
  if (flow < 1.5) { vec2 a = p * 5.0 + vec2(0.0, t * 1.9), b = p * 11.0 + vec2(3.0, t * 3.7); return q + m * vec2((noise(a) - 0.5) * 0.030 + (noise(b) - 0.5) * 0.013, (noise(a + 7.0) - 0.42) * 0.052 + (noise(b + 5.0) - 0.5) * 0.017) / size; }
  if (flow > 2.5) return q + m * vec2(sin(p.y * 46.0 + t * 1.7 + 2.5 * noise(p * 6.0)) * 0.0052 + (noise(p * vec2(4.0, 13.0) + t * 0.55) - 0.5) * 0.016, (noise(p * vec2(5.0, 11.0) - t * 0.5) - 0.5) * 0.010) / size;
  return q;
}
// what is behind: each other character on its own plane, what burns, what drifts, what crackles
vec3 scenery(vec2 uv) {
  float r1 = rim(uv); vec2 q = uv;
  for (int i = 0; i < 2; i++) q = uv - cam * r1 * 0.62 * (texture(stuff, q).b - 0.42) / size;
  q = flows(q); vec4 s = texture(stuff, q);
  // smoke and clouds drift: two pictures of the same drawing pass the hand to each other, neither goes far
  if (flow > 1.5 && flow < 2.5 && s.r > 0.004) {
    float a = fract(t * 0.16), b = fract(a + 0.5); vec2 go = s.r * (vec2(0.045, -0.026) + 0.03 * (vec2(noise(q * size * 3.0), noise(q * size * 3.0 + 9.0)) - 0.5)) / size;
    return mix(texture(back, q - go * (a - 0.5)).rgb, texture(back, q - go * (b - 0.5)).rgb, abs(1.0 - 2.0 * a));
  }
  if (s.g > 0.01) q += s.g * 0.0065 * (vec2(noise(q * size * 21.0 + floor(t * 15.0) * 3.1), noise(q * size * 21.0 + floor(t * 15.0) * 5.3 + 40.0)) - 0.5) / size;
  return texture(back, q).rgb;
}
// lightning: never the same strength twice, with silences
float crack() { float a = noise(vec2(t * 11.0 + seed, 1.0)), b = noise(vec2(t * 2.3 + seed, 8.0)); return smoothstep(0.35, 0.9, a) * smoothstep(0.25, 0.7, b); }
// hair and cloth: a wave that leaves the root and grows as it goes to the tip, each lock a little late on the other
vec2 floats(vec2 uv) {
  float gust = 0.72 + 0.5 * noise(vec2(t * 0.55 + seed, 3.7));
  vec2 q = uv;
  for (int i = 0; i < 3; i++) {
    vec4 m = texture(map, q);
    // the whole lock swings: next to nothing at the root, all of it at the tip
    float s = m.g, f = s * sqrt(s), ph = 6.2832 * (t * 0.37 - s * 0.34) + 1.3 * noise(q * size * 1.2 + seed);
    vec2 n = m.ba * 2.0 - 1.0;
    q = uv - (n * (sin(ph) + 0.22 * f * sin(ph * 2.13 + 1.3)) + vec2(n.y, -n.x) * 0.25 * cos(ph * 0.6)) * wind * reach * f * gust * rim(uv) / size;
    if (blow > 0.0) { vec2 a = (uv - sun) * size; q -= (a / max(length(a), 1e-3) * 1.15 + n * 0.5 * sin(t * 31.0 - s * 9.0)) * blow * reach * f * rim(uv) / size; }
  }
  return q;
}
float solid(vec2 uv) { return max(texture(under, uv).a, texture(loose, uv).a); }

void main() {
  vec2 uv = mix(crop.xy, crop.zw, v), qb = body(uv);
  if (near != 0.0) { vec2 foot = vec2(0.5, 1.06); qb = foot + (qb - foot) / (1.0 + near); }
  vec2 far = (uv - 0.5) * 0.976 + 0.5 + cam * 0.55 / size;
  // nobody cut out: a face still blinks and speaks on the scenery itself
  vec2 qf = speaks(lidded(qb)), qs = speaks(lidded(far));
  if (punch != 0.0) { qf = thrust(qf, punch); if (texture(under, fist.xy).a < 0.5) qs = thrust(qs, punch); }
  vec3 c = scenery(qs);
  // a ship, a shot: it goes through the panel, in front of the scenery and behind the figure, a little blurred along its way
  if (abs(way.x) + abs(way.y) > 0.0) { vec4 f = vec4(0.0); for (int i = 0; i < 5; i++) { vec4 one = texture(fly, uv - way * (passing + (float(i) - 2.0) * 0.0035) + cam * 0.2 / size); f += vec4(one.rgb * one.a, one.a); } if (f.a > 0.001) c = mix(c, f.rgb / f.a, f.a / 5.0); }
  vec4 u = texture(under, qf), h = texture(loose, floats(qf));
  // it flies: smeared towards the eye, only while it moves
  c = mix(c, u.rgb, u.a); c = mix(c, h.rgb, h.a);
  float fig = max(u.a, h.a), z = texture(map, qb).r, inkless = lum(c);

  // a light that comes up on the figure, with the shadow of someone in it: it follows the volume of the face
  if (lit > 0.001) {
    vec2 e = vec2(0.012) / size;
    vec2 g = vec2(texture(map, qb + vec2(e.x, 0)).r - texture(map, qb - vec2(e.x, 0)).r, texture(map, qb + vec2(0, e.y)).r - texture(map, qb - vec2(0, e.y)).r);
    float ndl = clamp(dot(normalize(vec3(-g * 3.0, 0.32)), normalize(vec3(0.55, 0.45, 0.7))), 0.0, 1.0);
    vec2 s = ((uv * size - shade.xy) + (z - 0.5) * vec2(0.10, 0.16)) / shade.z + 0.5;
    float in_ = step(0.0, s.x) * step(s.x, 1.0) * step(0.0, s.y), who = thrown * in_ * texture(gobo, vec2(s.x, min(s.y, 1.0))).r;
    float come = smoothstep(front - 0.1, front + 0.26, uv.y), near = mix(0.16, 1.0, fig) * smoothstep(0.12, 0.62, z);
    float ink = smoothstep(0.03, 0.2, texture(glow, qb).a), L = lit * come * near * ink * (1.0 - who) * mix(0.35, 1.25, ndl); // the blacks of the artist are shadow: they stay black
    c *= mix(vec3(1.0), vec3(0.36, 0.34, 0.4), lit * come * near * who * 0.96);
    // strong light: the colours go pale, the ink itself is veiled
    c = c * (1.0 + 0.5 * L) + warm * L * 0.09; c = mix(c, vec3(1.0, 0.93, 0.85) * (0.6 + 0.45 * lum(c)), clamp(L * 0.36, 0.0, 0.5));
  }
  // what crackles lights itself, then the faces around it
  if (sparkK > 0.001) {
    vec2 q = far; float s = texture(stuff, q).g * (1.0 - fig), f = crack(), along = dot((uv - spark.xy) * size, spark.zw);
    // a shot, a beam: the light runs along it; a bolt, a glow: it crackles everywhere
    float run = line > 0.5 ? pow(0.5 + 0.5 * sin(along * 9.0 - t * 21.0), 6.0) : 0.35 + 0.95 * noise(uv * size * 13.0 - vec2(0.0, t * 7.0));
    float on = s * sparkK * (0.18 + 0.72 * f) * run; c = 1.0 - (1.0 - min(c, 1.0)) * (1.0 - clamp(mix(sparkTint, vec3(1.0), 0.45) * on, 0.0, 1.0)); c *= mix(vec3(1.0), sparkTint, s * sparkK * 0.42 * (1.0 - f)); // between two bursts it takes its own colour: darker, a white would be grey paper
    float d = length((uv - spark.xy) * size), hit = sparkK * f * exp(-d * 1.5) * (fig > 0.5 ? 0.85 : 0.4) * smoothstep(0.04, 0.4, inkless);
    c = c * (1.0 + 0.38 * hit) + sparkTint * hit * 0.12;
  }
  // the fire behind breathes on them
  if (flow > 0.5 && flow < 1.5) { float m = texture(stuff, far).r * (1.0 - fig), f = noise(vec2(t * 5.3, seed)) - 0.5; c *= 1.0 + m * 0.34 * (noise(uv * size * 6.0 + vec2(0.0, t * 2.6)) - 0.45) + fig * 0.16 * f * smoothstep(0.05, 0.4, inkless); }
  // light behind the figure: its rays are cut by the outline, and shimmer slowly
  if (rays > 0.001) {
    float sum = 0.0, w = 1.0, all = 0.0, j = hash(uv * 913.0) * 0.8;
    for (int i = 0; i < 26; i++) {
      vec2 q = mix(uv, sun, (float(i) + j) / 26.0 * 0.94);
      float out_ = 1.0 - step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
      sum += w * max(out_, (1.0 - solid(q)) * smoothstep(0.5, 0.95, lum(texture(back, q).rgb))); all += w; w *= 0.965;
    }
    vec2 d = (uv - sun) * size; float a = atan(d.y, d.x), beam = 0.35 + 0.95 * noise(vec2(a * 11.0, t * 0.32 + seed)) * noise(vec2(a * 27.0, 9.0 - t * 0.21));
    vec3 r = warm * (sum / all) * beam * rays * exp(-length(d) * 0.55);
    c = 1.0 - (1.0 - min(c, 1.0)) * (1.0 - clamp(r, 0.0, 1.0));
  }
  // what shines in the drawing spreads a little, and never quite the same
  vec3 gl = texture(glow, mix(far, qb, fig)).rgb;
  c += gl * bloom * (0.82 + 0.18 * sin(t * 3.1 + seed) * sin(t * 1.27)) * (1.0 - 0.5 * min(c, 1.0));
  // the eyes light up
  if (eye > 0.001) for (int i = 0; i < 4; i++) {
    if (eyes[i].z <= 0.0) continue;
    vec2 d = (qb - eyes[i].xy) * size / eyes[i].zw; float r = length(d), flick = 0.93 + 0.07 * sin(t * 23.0 + float(i));
    // the light comes out of the white of the eye, floods the face, and leaves the lines of the pen
    float pen = smoothstep(0.1, 0.42, inkless), core = exp(-r * r * 0.95) * pen, halo = exp(-r * 0.9), veil = 0.34 * exp(-r * 0.2), streak = 0.22 * exp(-abs(d.y) * 3.4) * exp(-abs(d.x) * 0.32), k = eye * flick;
    // the white of the eye turns to light: gold, almost white where it is strongest
    c = mix(min(c, 1.0), eyeTint + (1.0 - eyeTint) * core * core * 0.35, min(1.0, 1.25 * core) * k);
    // around it the same light, deeper: adding a plain yellow on skin would turn it green
    vec3 e = eyeTint * vec3(1.0, 0.7, 0.42) * ((halo * 1.05 + veil * 1.2) * (0.34 + 0.66 * pen) + streak) * (1.0 - 0.8 * core);
    c = 1.0 - (1.0 - c) * (1.0 - clamp(e * k, 0.0, 1.0));
  }
  // the light of the place: a red lamp that turns, a neon light that fails; the blacks of the artist stay black
  if (lampK > 0.001) {
    float volume = 0.45 + 0.75 * smoothstep(0.1, 0.75, z), ink = smoothstep(0.02, 0.3, inkless);
    if (lampAt >= 0.0) { float a = (uv.x - 0.5) * 2.6 - 3.1416 + mod(lampAt, 6.2832), beam = exp(-a * a * 1.15) + exp(-(a - 6.2832) * (a - 6.2832) * 1.15) + exp(-(a + 6.2832) * (a + 6.2832) * 1.15); vec3 dim = c * mix(vec3(1.0), vec3(0.60, 0.44, 0.47), lampK * 0.85); c = dim + lamp * lampK * beam * volume * ink * (0.22 + 0.95 * lum(c)); }
    else { c *= mix(vec3(0.27, 0.30, 0.38), mix(vec3(1.0), lamp, 0.35) * 1.06, lampK); }
  }
  // dust in the light, out of focus
  if (dust > 0.001) for (int k = 0; k < 2; k++) {
    float f = 7.0 + 6.0 * float(k); vec2 p = uv * size * f + vec2(t * 0.10 * (1.0 + float(k)), t * -0.16) + seed * 3.0, i = floor(p), g = fract(p) - 0.5;
    float r = hash(i + float(k) * 17.0); vec2 at = vec2(hash(i + 3.1), hash(i + 7.7)) * 0.6 - 0.3;
    c += warm * dust * step(0.72, r) * smoothstep(0.075 + 0.05 * r, 0.0, length(g - at)) * (0.35 + 0.65 * sin(t * 1.7 + r * 40.0) * sin(t * 1.7 + r * 40.0));
  }
  // what burns goes to white, never to a flat yellow
  vec3 past = max(c - 1.0, 0.0); c = min(c, 1.0) + dot(past, vec3(0.3333)) * 0.55;
  // out of the dark, the brightest first; and into the light
  if (rise < 1.0) c = max(c - (1.0 - rise) * 0.55, 0.0) * smoothstep(0.0, 1.0, rise * 1.15);
  if (burst > 0.0) { float b = clamp(burst * 1.25 - 0.25 * length((uv - sun) * size) * (1.0 - burst), 0.0, 1.0); c = mix(c * (1.0 + 2.6 * b), vec3(1.0, 0.99, 0.95), smoothstep(0.08, 0.92, b)); }
  o = vec4(clamp(c, 0.0, 1.0), mask > 0.5 ? fig : 1.0);
}
