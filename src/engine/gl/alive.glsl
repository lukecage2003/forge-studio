#version 300 es
// A panel that comes alive (engine/alive). Three layers cut in the drawing: the scenery, the figure, and what floats
// (hair, cape). Pixels are moved, lit and shaded; nothing is drawn that the artist did not draw.
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D back, under, loose, map, glow, gobo;
uniform vec2 size;   // of the panel, its short side = 1
uniform float t, reach, wind, sway, rays, bloom, eye, lit, front, burst, rise, dust, seed, thrown;
uniform vec2 cam, sun;
uniform vec4 crop;   // the part of the panel the frame shows
uniform vec3 warm, eyeTint, shade;
uniform vec4 eyes[4];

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
// hair and cloth: a wave that leaves the root and grows as it goes to the tip, each lock a little late on the other
vec2 floats(vec2 uv) {
  float gust = 0.72 + 0.5 * noise(vec2(t * 0.55 + seed, 3.7));
  vec2 q = uv;
  for (int i = 0; i < 3; i++) {
    vec4 m = texture(map, q);
    // the whole lock swings: next to nothing at the root, all of it at the tip
    float s = m.g, f = s * sqrt(s) , ph = 6.2832 * (t * 0.37 - s * 0.42) + 1.9 * noise(q * size * 1.5 + seed);
    vec2 n = m.ba * 2.0 - 1.0;
    q = uv - (n * (sin(ph) + 0.22 * f * sin(ph * 2.13 + 1.3)) + vec2(n.y, -n.x) * 0.25 * cos(ph * 0.6)) * wind * reach * f * gust * rim(uv) / size;
  }
  return q;
}
float solid(vec2 uv) { return max(texture(under, uv).a, texture(loose, uv).a); }

void main() {
  vec2 uv = mix(crop.xy, crop.zw, v), qb = body(uv);
  vec2 far = (uv - 0.5) * 0.976 + 0.5 + cam * 0.55 / size;
  vec3 c = texture(back, far).rgb;
  vec4 u = texture(under, qb), h = texture(loose, floats(qb));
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
  o = vec4(clamp(c, 0.0, 1.0), 1.0);
}
