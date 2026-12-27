#version 300 es
// The great moment (engine/grand): the living panel (alive.glsl, its figure in the fourth channel) is taken here as one
// picture, then shaken, crossed by the waves of the blow, lit from behind whoever stands there, and broken. What flies
// away is cut in the drawing itself.
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D pic;
uniform vec4 crop, box;     // what the frame shows, and what the picture holds (shares of the panel)
uniform vec2 size, sun;     // of the panel, its short side = 1; where the light comes from (share of the panel)
uniform float view;         // the short side of what is seen, in the same unit
uniform vec3 warm, jolt;    // the colour of the light; how far the camera is thrown, and turned
uniform float u, seed, flash, push, glow, rays, dark, sil, rings, ring, shards, embers, still;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
vec4 at(vec2 uv) { vec2 q = clamp((uv - box.xy) / (box.zw - box.xy), 0.001, 0.999); return textureLod(pic, vec2(q.x, mix(1.0 - q.y, q.y, still)), 0.0); }
vec3 veil(vec3 c, vec3 l) { return 1.0 - (1.0 - min(c, 1.0)) * (1.0 - clamp(l, 0.0, 1.0)); }

// the waves leave the light one after the other; each one pushes the drawing as it goes by
float wave(int i, float r, out float edge) {
  edge = 0.0; float late = i == 0 ? 0.0 : i == 1 ? 0.17 : 0.62, T = u - late;
  if (T <= 0.0 || float(i) >= rings) return 0.0;
  float R = 1.75 * (1.0 - exp(-T * 2.1)) + 0.25 * T, wide = 0.045 + 0.11 * T, k = ring * exp(-T * 2.3) * (i == 0 ? 1.0 : 0.62), x = (r - R) / wide;
  edge = k * exp(-pow((r - R - wide * 0.25) / (wide * 0.42), 2.0));
  return k * -x * exp(-x * x) * 0.085;
}
// one piece: where it is torn from, how it leaves, how it turns
vec4 piece(int i, vec2 p, out float depth) {
  float k = float(i), a = hash(vec2(k, seed)), b = hash(vec2(k + 9.0, seed * 3.0)), c = hash(vec2(k + 21.0, seed * 7.0)), large = i < 3 ? 1.0 : 0.0;
  depth = large > 0.5 ? 0.0 : step(0.62, c);
  float th = 6.2832 * (large > 0.5 ? (k + 0.25 + 0.5 * a) / 3.0 : a), from = mix(0.10 + 0.22 * b, 0.16, large), speed = mix(0.95 + 1.5 * b, 0.72 + 0.3 * b, large);
  vec2 dir = vec2(cos(th), sin(th)); float gone = speed * (1.0 - exp(-1.7 * u)), T = 1.0 - exp(-1.2 * u);
  vec2 mid = dir * (from + gone) + vec2(0.0, 0.10 * u * u); // what is thrown up comes down
  float big = mix(0.020 + 0.034 * c, 0.12 + 0.05 * c, large) * (1.0 + mix(1.6, 1.0, large) * T * (0.4 + b)), spin = (b - 0.5) * mix(9.0, 2.4, large) * T;
  vec2 d = p - mid; if (dot(d, d) > big * big * 1.9) return vec4(0.0);
  float cs = cos(spin), sn = sin(spin); vec2 q = vec2(cs * d.x + sn * d.y, -sn * d.x + cs * d.y); q.x /= mix(1.0, 0.45 + 0.55 * abs(cos(spin * 1.7 + k)), 1.0 - large); // it tumbles
  // a broken stone: straight sides, never two alike, and each one looks at the light its own way
  float n = 5.0 + floor(3.0 * c), far = -1.0, side = 0.0; vec2 face = vec2(0.0); vec2 to = -vec2(cs * dir.x + sn * dir.y, -sn * dir.x + cs * dir.y);
  for (int j = 0; j < 8; j++) { float f = float(j); if (f >= n) break; float g = 6.2832 * (f + 0.55 * hash(vec2(f + k * 5.0, 3.0))) / n; vec2 way = vec2(cos(g), sin(g)); float h = dot(q, way) / (0.58 + 0.36 * hash(vec2(f + k * 7.0, 5.0))); if (h > far) { far = h; face = way; } }
  far = far / big + 0.05 * (noise(q / big * 6.0 + k) - 0.5); float soft = 0.03 + (0.004 + 0.016 * exp(-u * 3.0) * speed) / big, in_ = 1.0 - smoothstep(1.0 - soft, 1.0 + soft * 0.4, far); if (in_ <= 0.0) return vec4(0.0);
  vec2 src = sun + (dir * (from + 0.30 + 0.22 * b) + q * mix(1.5, 1.1, large)) * view / size; vec4 s = at(src);
  float lit = clamp(dot(face, to), 0.0, 1.0), slope = smoothstep(0.42, 0.52, far), chip = smoothstep(0.84, 0.97, far), burn = exp(-u * 1.5), ink = smoothstep(0.04, 0.30, lum(s.rgb));
  // the drawing is on it, dark against the light
  vec3 col = s.rgb * min(1.0, (0.20 + 0.10 * burn + 0.10 * hash(vec2(k, 2.0))) / max(lum(s.rgb), 0.05)) * (0.45 + 0.65 * lum(s.rgb)) * (0.8 + 0.4 * noise(q / big * 4.5 + k * 3.0));
  col *= mix(0.85, 0.45 + 1.1 * lit, slope); col = mix(col, col * 0.45, chip * (1.0 - lit) * 0.8); col += warm * (chip * lit * (0.30 + 0.60 * burn) + 0.12 * slope * lit * burn) * (0.15 + 0.85 * ink);
  return vec4(col, in_ * smoothstep(0.0, 0.035, u));
}

void main() {
  vec2 mid = (crop.xy + crop.zw) * 0.5, uv = mix(crop.xy, crop.zw, v);
  // the camera is thrown: a little closer while it shakes, so that the edge of the drawing is never seen
  float far0 = abs(jolt.x) + abs(jolt.y) + abs(jolt.z) * 0.9; vec2 p0 = (uv - mid) * size / (1.0 + 2.1 * far0); float ca = cos(jolt.z), sa = sin(jolt.z);
  uv = mid + (vec2(ca * p0.x - sa * p0.y, sa * p0.x + ca * p0.y) + jolt.xy * view) / size;
  vec2 d = (uv - sun) * size / view; float r = length(d); vec2 out_ = d / max(r, 1e-4);

  float bend = 0.0, edge = 0.0; for (int i = 0; i < 3; i++) { float e; bend += wave(i, r, e); edge += e; }
  vec2 q = uv - out_ * bend * view / size;

  // the picture, smeared away from the light while the camera is pushed back; the figure hardly
  vec4 s = at(q); float solid = s.a; vec3 c = s.rgb;
  if (push > 0.01) {
    vec3 sum = vec3(0.0); float n = 0.0, m = 0.0, j = hash(uv * 811.0) - 0.5, reach = push * 0.15 * smoothstep(0.02, 0.8, r);
    for (int i = 0; i < 12; i++) { vec4 one = at(q - out_ * reach * r * ((float(i) + j) / 12.0) * view / size); sum += one.rgb; m += one.a; n += 1.0; }
    c = mix(sum / n, s.rgb, 0.55 * solid); solid = max(solid, 0.0);
  }
  // all that is far from the light goes down into the dark, by contrast: the ink stays ink
  float away = smoothstep(0.05, 1.05, r); c = pow(max(c, 0.0), vec3(1.0 + dark * (0.45 + 0.75 * away))) * (1.0 - dark * (0.16 + 0.34 * away));

  // pieces of the drawing thrown behind the figure, and those that pass in front of everyone
  vec4 front = vec4(0.0); vec4 back = vec4(0.0);
  if (shards > 0.01 && u > 0.0) for (int i = 0; i < 24; i++) {
    if (float(i) >= 3.0 + 21.0 * shards) break; if (shards < 0.9 && i < 3) continue;
    float over; vec4 one = piece(i, d, over); if (one.a <= 0.0) continue;
    if (over > 0.5) front = mix(front, vec4(one.rgb, 1.0), one.a); else back = mix(back, vec4(one.rgb, 1.0), one.a);
  }

  // the light: its heart, what it floods, and its rays, cut by whoever stands in front of it
  vec3 hot = mix(warm, vec3(1.0), 0.55);
  float heart = exp(-r * r * 46.0) + 0.46 * exp(-r * r * 9.0), flood = exp(-r * 2.1);
  if (glow > 0.002) {
    float flick = 0.94 + 0.06 * noise(vec2(u * 9.0, seed * 5.0)), lit = glow * flick;
    c = c * (1.0 + 0.95 * lit * flood * (1.0 - 0.7 * solid) * (1.0 - 0.8 * lum(c))); // it lights the drawing first, what is already bright hardly
    c = veil(c, (hot * heart * 0.95 + warm * flood * 0.34) * lit * (1.0 - 0.9 * solid) * (1.0 - 0.45 * lum(c)));
  }
  if (rays > 0.002) {
    float sum = 0.0, all = 0.0, w = 1.0, j = hash(uv * 913.0 + u) * 0.9;
    for (int i = 0; i < 28; i++) { vec2 m = mix(q, sun, (float(i) + j) / 28.0 * 0.97); sum += w * (1.0 - at(m).a); all += w; w *= 0.975; }
    float a = atan(d.y, d.x), beam = 0.22 + 1.15 * noise(vec2(a * 9.0 + 40.0, u * 0.5 + seed)) * noise(vec2(a * 23.0 + 90.0, 9.0 - u * 0.35)) + 0.5 * pow(noise(vec2(a * 5.0 + 20.0, 3.0 + u * 0.2)), 3.0);
    c = veil(c, mix(warm, hot, exp(-r * 2.0)) * pow(sum / all, 1.6) * beam * rays * 0.95 * exp(-r * 1.05) * (1.0 - 0.55 * solid));
  }
  // stones stand against the light too: it hardly eats them
  if (back.a > 0.0) c = mix(c, back.rgb / max(back.a, 1e-3) + warm * glow * flood * 0.10, back.a * (1.0 - solid) * 0.96);
  // whoever stands there is a shape against it, with the light on the edge that looks at it
  if (sil > 0.002 && solid > 0.001) {
    float k = solid * sil * (0.45 + 0.55 * exp(-r * 0.8)); c = mix(c, c * (0.10 + 0.22 * lum(c)), k * 0.92);
    float lip = 0.0; for (int i = 1; i <= 5; i++) lip += 1.0 - at(q - out_ * float(i) * 0.0055 * view / size).a;
    c = veil(c, hot * solid * pow(lip / 5.0, 1.3) * sil * 1.1 * exp(-r * 0.75));
  }
  // the edge of a wave catches the light
  c = veil(c, hot * edge * (0.42 + 0.3 * lum(c)) * (1.0 - 0.7 * solid));
  if (front.a > 0.0) c = mix(c, front.rgb / max(front.a, 1e-3), front.a);

  // sparks: drawn in before the word, thrown out after it, then they drift
  if (embers > 0.004) {
    float D = u < 0.0 ? -0.34 * u : 1.15 * (1.0 - exp(-1.5 * u)) + 0.05 * u, a = atan(d.y, d.x) / 6.2832 + 0.5; vec3 sum = vec3(0.0);
    for (int k = 0; k < 3; k++) {
      float N = 26.0 + 17.0 * float(k), M = 5.5 + 2.5 * float(k), fast = 1.0 - 0.24 * float(k); vec2 g = vec2(a * N, (r - D * fast) * M + 60.0 + 7.0 * float(k)), i = floor(g), f = fract(g) - 0.5;
      float h = hash(vec2(mod(i.x, N), i.y) + 13.0 * float(k) + seed); if (h < 0.80) continue;
      vec2 w = vec2(hash(i + 3.1), hash(i + 7.7)) * 0.5 - 0.25, e = f - w; float px = e.x / N * 6.2832 * r, py = e.y / M, run = 1.0 + 5.0 * smoothstep(-0.02, 0.05, u) * exp(-u * 3.2);
      float dot_ = exp(-(px * px + py * py / (run * run)) / (0.0000085 * (1.0 + 2.6 * hash(i + 1.9)))); sum += mix(warm, hot, h) * dot_ * (0.55 + 0.45 * sin(u * (9.0 + 14.0 * h) + h * 60.0)) * (k == 0 ? 0.9 : 1.0 - 0.9 * solid); // few of them pass in front of who stands there
    }
    c = veil(c, sum * embers * smoothstep(0.03, 0.14, r) * 1.2);
  }
  // for an instant everything is light; the lines stay readable under it
  if (flash > 0.002) { float f = flash * (1.0 - 0.35 * solid); c = veil(c * (1.0 + 1.2 * f), mix(warm, vec3(0.90, 0.95, 1.0), 0.75) * f * (0.14 + 1.15 * exp(-r * 1.9))); }
  // no flat burnt white: the top is rolled off, its colour kept
  float top = max(c.r, max(c.g, c.b)); if (top > 0.78) c *= (0.78 + 0.19 * (1.0 - exp(-(top - 0.78) / 0.19))) / top;
  o = vec4(clamp(c, 0.0, 1.0), 1.0);
}
